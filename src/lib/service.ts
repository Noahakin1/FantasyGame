import { randomUUID } from 'node:crypto';
import { getDb, getSnapshot, readSetting, transaction } from './database';
import { generateChallenge } from './generator';
import { evaluate } from './scoring';
import { nextDaily, nyDate, valueFor } from './game-config';
import { DEFAULT_SETTINGS, type AnswerInput, type Challenge, type Evaluation, type Mode, type Position, type QuestionKind, type SavedAnswer, type SessionView, type Settings, type Statistics } from './types';
interface SessionRow {
    id: string;
    user_id: string;
    challenge_id: string;
    practice: number;
    status: SessionView['status'];
    question_index: number;
    deadline: number;
    score: number;
    distance: number;
    completed_at: string | null;
}
export async function ensureUser(id: string) { (await getDb().prepare('INSERT OR IGNORE INTO local_users (id, name, created_at) VALUES (?, ?, ?)').run(id, 'Pilot ' + id.slice(0, 4).toUpperCase(), new Date().toISOString())); }
export async function loadChallenge(id: string): Promise<Challenge> { const row = (await getDb().prepare('SELECT data_json FROM daily_challenges WHERE id=?').get(id)) as {
    data_json: string;
} | undefined; if (!row)
    throw new Error('Challenge not found.'); return JSON.parse(row.data_json); }
export async function storeChallenge(c: Challenge) {
    const db = getDb();
    (await db.prepare('INSERT INTO daily_challenges (id, date, mode, snapshot_id, practice, data_json) VALUES (?, ?, ?, ?, ?, ?)').run(c.id, c.date, c.mode, c.snapshotId, +c.practice, JSON.stringify(c)));
    const statement = db.prepare('INSERT INTO questions (id, challenge_id, ordinal, kind, data_json) VALUES (?, ?, ?, ?, ?)');
    for (const [i, q] of c.questions.entries())
        (await statement.run(q.id, c.id, i, q.kind, JSON.stringify(q)));
}
export async function dailyChallenge(mode: Mode, date = nyDate()): Promise<Challenge> {
    const existing = (await getDb().prepare('SELECT data_json FROM daily_challenges WHERE date=? AND mode=? AND practice=0').get(date, mode)) as {
        data_json: string;
    } | undefined;
    if (existing)
        return JSON.parse(existing.data_json);
    const c = generateChallenge(date, mode, (await getSnapshot()), (await readSetting('scoring', DEFAULT_SETTINGS)));
    (await storeChallenge(c));
    return c;
}
async function rowFor(id: string, user: string): Promise<SessionRow> {
    const row = (await getDb().prepare('SELECT * FROM game_sessions WHERE id=? AND user_id=?').get(id, user)) as unknown as SessionRow | undefined;
    if (!row)
        throw new Error('This flight is unavailable for the current local profile.');
    return row;
}
async function savedAnswers(id: string): Promise<SavedAnswer[]> {
    return ((await getDb().prepare('SELECT * FROM user_answers WHERE session_id=? ORDER BY question_index').all(id)) as unknown as {
        question_index: number;
        input_json: string;
        evaluation_json: string;
        answered_at: string;
    }[]).map(a => ({ index: a.question_index, input: JSON.parse(a.input_json), evaluation: JSON.parse(a.evaluation_json), answeredAt: a.answered_at }));
}
async function finish(row: SessionRow, c: Challenge) {
    const db = getDb();
    const now = new Date().toISOString();
    const changed = (await db.prepare('UPDATE game_sessions SET completed_at=? WHERE id=? AND completed_at IS NULL').run(now, row.id)).changes;
    if (!changed || c.practice)
        return;
    const updated = (await rowFor(row.id, row.user_id));
    (await db.prepare('INSERT OR IGNORE INTO leaderboard_entries (session_id, user_id, date, mode, score) VALUES (?, ?, ?, ?, ?)').run(row.id, row.user_id, c.date, c.mode, updated.score));
    (await db.prepare('INSERT INTO player_statistics (user_id, mode, games, total_score, best_score) VALUES (?, ?, 1, ?, ?) ON CONFLICT(user_id, mode) DO UPDATE SET games=player_statistics.games+1, total_score=player_statistics.total_score+excluded.total_score, best_score=MAX(best_score, excluded.best_score)').run(row.user_id, c.mode, updated.score, updated.score));
}
async function recordAnswer(row: SessionRow, input: AnswerInput) {
    const c = (await loadChallenge(row.challenge_id));
    const snapshot = (await getSnapshot(c.snapshotId));
    const q = c.questions[row.question_index];
    const result = evaluate(q, input, snapshot.players, c.mode, c.settings);
    if ((q.kind === 'decision' || q.kind === 'consensus') && input.choice && !input.timeout) {
        const voteKey = q.id.startsWith('scenario:') ? q.id.split(':').slice(0, 2).join(':') : q.id;
        (await getDb().prepare('INSERT OR IGNORE INTO community_votes (question_id, user_id, choice, created_at) VALUES (?, ?, ?, ?)').run(voteKey, row.user_id, input.choice, new Date().toISOString()));
        const votes = (await getDb().prepare("SELECT COUNT(*) as total, SUM(CASE WHEN choice='accept' THEN 1 ELSE 0 END) as accepts FROM community_votes WHERE question_id=?").get(voteKey)) as {
            total: number;
            accepts: number;
        };
        if (votes.total >= 5)
            result.community = { accept: votes.accepts, decline: votes.total - votes.accepts, total: votes.total };
    }
    const positions = [...new Set([...q.targetIds, ...q.givenIds, ...q.optionIds, ...(input.playerIds ?? [])].map(id => snapshot.players.find(p => p.id === id)?.position).filter(Boolean))];
    (await getDb().prepare('INSERT INTO user_answers (session_id, question_index, input_json, evaluation_json, positions_json, answered_at) VALUES (?, ?, ?, ?, ?, ?)').run(row.id, row.question_index, JSON.stringify(input), JSON.stringify(result), JSON.stringify(positions), new Date().toISOString()));
    (await getDb().prepare("UPDATE game_sessions SET status='reveal', score=score+?, distance=distance+? WHERE id=?").run(result.score, result.distance, row.id));
    if (row.question_index === 6)
        (await finish(row, c));
}
async function view(id: string, user: string): Promise<SessionView> {
    const row = (await rowFor(id, user));
    const c = (await loadChallenge(row.challenge_id));
    const snapshot = (await getSnapshot(c.snapshotId));
    const stats = (await statistics(user, c.mode));
    return { id, challenge: { ...c, questions: c.questions.map(q => ({ ...q, consensus: undefined })) },
        players: snapshot.players.filter(p => p.active !== false && valueFor(p, c.mode) > 0).map(({ id, name, team, position, age, imageUrl, injuryStatus }) => ({ id, name, team, position, age, imageUrl, injuryStatus })),
        status: row.status, index: row.question_index, deadline: row.deadline, serverNow: Date.now(), answers: (await savedAnswers(id)),
        source: { name: snapshot.source, asOf: snapshot.asOf, demo: snapshot.demo }, streak: stats.streak, personalBest: stats.best };
}
export async function startSession(user: string, mode: Mode, practice: boolean, scenarioId?: string): Promise<SessionView> {
    return (await transaction(async () => {
        (await ensureUser(user));
        const c = practice ? generateChallenge(nyDate(), mode, (await getSnapshot()), (await readSetting('scoring', DEFAULT_SETTINGS)), randomUUID()) : (await dailyChallenge(mode));
        if (practice) {
            if (scenarioId) {
                const row = (await getDb().prepare('SELECT data_json FROM custom_scenarios WHERE id=? AND mode=?').get(scenarioId, mode)) as {
                    data_json: string;
                } | undefined;
                if (!row)
                    throw new Error('Scenario not found for this format.');
                c.questions[0] = { ...JSON.parse(row.data_json), id: c.id + ':q0' };
                const available = (await getSnapshot(c.snapshotId)).players;
                if ([...c.questions[0].targetIds, ...c.questions[0].givenIds].some(id => !available.some(p => p.id === id && p.active !== false && valueFor(p, mode) > 0)))
                    throw new Error('This scenario uses players unavailable in the active snapshot. Recreate it with the current player database.');
                if (c.questions[0].kind === 'consensus') {
                    const votes = (await getDb().prepare("SELECT COUNT(*) as total, SUM(CASE WHEN choice='accept' THEN 1 ELSE 0 END) as accepts FROM community_votes WHERE question_id=?").get('scenario:' + scenarioId)) as {
                        total: number;
                        accepts: number;
                    };
                    c.questions[0].id = 'scenario:' + scenarioId + ':' + c.id;
                    if (votes.total >= 5 && votes.accepts !== votes.total / 2)
                        c.questions[0].consensus = { side: votes.accepts > votes.total / 2 ? 'accept' : 'decline', votes: votes.total, accept: votes.accepts };
                }
            }
            (await storeChallenge(c));
        }
        const existing = !practice ? (await getDb().prepare('SELECT id FROM game_sessions WHERE user_id=? AND challenge_id=?').get(user, c.id)) as {
            id: string;
        } | undefined : undefined;
        if (existing) {
            const row = (await rowFor(existing.id, user));
            if (row.status === 'playing' && row.deadline <= Date.now())
                (await recordAnswer(row, { timeout: true }));
            return (await view(existing.id, user));
        }
        const id = randomUUID();
        (await getDb().prepare("INSERT INTO game_sessions (id, user_id, challenge_id, practice, status, deadline, created_at) VALUES (?, ?, ?, ?, 'playing', ?, ?)").run(id, user, c.id, +practice, Date.now() + 30000, new Date().toISOString()));
        return (await view(id, user));
    }));
}
export async function getSession(id: string, user: string) { return (await transaction(async () => { const row = (await rowFor(id, user)); if (row.status === 'playing' && row.deadline <= Date.now())
    (await recordAnswer(row, { timeout: true })); return (await view(id, user)); })); }
export async function submitAnswer(id: string, user: string, index: number, input: AnswerInput) {
    return (await transaction(async () => {
        const row = (await rowFor(id, user));
        if (index < row.question_index || row.status !== 'playing')
            return (await view(id, user));
        if (index !== row.question_index)
            throw new Error('This question is not active.');
        (await recordAnswer(row, row.deadline <= Date.now() ? { timeout: true } : input));
        return (await view(id, user));
    }));
}
export async function advanceSession(id: string, user: string, index: number) {
    return (await transaction(async () => {
        const row = (await rowFor(id, user));
        if (row.status !== 'reveal' || row.question_index !== index)
            return (await view(id, user));
        if (index === 6)
            (await getDb().prepare("UPDATE game_sessions SET status='complete' WHERE id=?").run(id));
        else
            (await getDb().prepare("UPDATE game_sessions SET status='playing', question_index=question_index+1, deadline=? WHERE id=?").run(Date.now() + 30000, id));
        return (await view(id, user));
    }));
}
function dateBefore(date: string) { return new Date(Date.parse(date + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10); }
export async function statistics(user: string, mode: Mode): Promise<Statistics> {
    const db = getDb();
    const rows = (await db.prepare('SELECT s.id, c.date, c.mode, s.score, s.distance, s.practice FROM game_sessions s JOIN daily_challenges c ON c.id=s.challenge_id WHERE s.user_id=? AND c.mode=? AND s.completed_at IS NOT NULL ORDER BY c.date DESC, s.created_at DESC').all(user, mode)) as unknown as {
        id: string;
        date: string;
        mode: Mode;
        score: number;
        distance: number;
        practice: number;
    }[];
    const daily = rows.filter(r => !r.practice);
    const dates = [...new Set(daily.map(r => r.date))].sort().reverse();
    let streak = 0, longestStreak = 0, chain = 0, last = '';
    let cursor = dates.includes(nyDate()) ? nyDate() : dateBefore(nyDate());
    while (dates.includes(cursor)) {
        streak++;
        cursor = dateBefore(cursor);
    }
    dates.forEach(date => { chain = last && dateBefore(last) === date ? chain + 1 : 1; longestStreak = Math.max(longestStreak, chain); last = date; });
    const answers = (await db.prepare('SELECT a.evaluation_json, a.positions_json, q.kind FROM user_answers a JOIN game_sessions s ON s.id=a.session_id JOIN questions q ON q.challenge_id=s.challenge_id AND q.ordinal=a.question_index JOIN daily_challenges c ON c.id=s.challenge_id WHERE s.user_id=? AND c.mode=? AND s.practice=0 AND s.completed_at IS NOT NULL').all(user, mode)) as {
        evaluation_json: string;
        positions_json: string;
        kind: QuestionKind;
    }[];
    const typeMap = new Map<QuestionKind, number[]>(), posMap = new Map<Position, number[]>();
    answers.forEach(a => { const e: Evaluation = JSON.parse(a.evaluation_json); typeMap.set(a.kind, [...typeMap.get(a.kind) ?? [], e.score]); (JSON.parse(a.positions_json) as Position[]).forEach(p => posMap.set(p, [...posMap.get(p) ?? [], e.score])); });
    return { games: daily.length, average: daily.length ? Math.round(daily.reduce((s, r) => s + r.score, 0) / daily.length) : 0, best: Math.max(0, ...daily.map(r => r.score)), streak, longestStreak,
        byType: [...typeMap].map(([kind, scores]) => ({ kind, average: Math.round(scores.reduce((a, b) => a + b) / scores.length), count: scores.length })),
        byPosition: [...posMap].map(([position, scores]) => ({ position, average: Math.round(scores.reduce((a, b) => a + b) / scores.length), count: scores.length })), history: rows.map(r => ({ ...r, practice: !!r.practice })) };
}
export async function home(user: string, mode: Mode) {
    (await ensureUser(user));
    const snapshot = (await getSnapshot());
    const stats = (await statistics(user, mode));
    const date = nyDate();
    const daily = (await getDb().prepare('SELECT s.id, s.status, s.completed_at FROM game_sessions s JOIN daily_challenges c ON c.id=s.challenge_id WHERE s.user_id=? AND c.date=? AND c.mode=? AND s.practice=0').get(user, date, mode)) as {
        id: string;
        status: string;
        completed_at: string | null;
    } | undefined;
    return { date, nextDaily: nextDaily(), serverNow: Date.now(), streak: stats.streak, best: stats.best, daily: daily ?? null, source: { name: snapshot.source, asOf: snapshot.asOf, demo: snapshot.demo, count: snapshot.players.filter(p => valueFor(p, mode) > 0 && p.active !== false).length } };
}
export async function leaderboard(user: string, mode: Mode, period: string) {
    const today = nyDate();
    const day = new Date(today + 'T12:00:00Z').getUTCDay();
    const monday = new Date(Date.parse(today + 'T12:00:00Z') - ((day + 6) % 7) * 86400000).toISOString().slice(0, 10);
    const from = period === 'daily' ? today : period === 'weekly' ? monday : '0000-01-01';
    const rows = (await getDb().prepare('SELECT l.user_id, u.name, SUM(l.score) as score, COUNT(*) as games, MAX(l.score) as best FROM leaderboard_entries l JOIN local_users u ON u.id=l.user_id WHERE l.mode=? AND l.date>=? GROUP BY l.user_id, u.name, u.created_at ORDER BY score DESC, best DESC, u.created_at ASC LIMIT 100').all(mode, from)) as {
        user_id: string;
        name: string;
        score: number;
        games: number;
        best: number;
    }[];
    return rows.map((r, i) => ({ ...r, rank: i + 1, isYou: r.user_id === user }));
}
