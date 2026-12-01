import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { advanceSession, dailyChallenge, getSession, home, leaderboard, startSession, statistics, submitAnswer } from '@/lib/service';
import { getDb, getSnapshot, readSetting, saveSnapshot, transaction, writeSetting } from '@/lib/database';
import { fetchSleeperMetadata, mergeSleeperMetadata, parseImport, PermittedFeedProvider } from '@/lib/providers';
import { DEFAULT_SETTINGS, MODES, type Mode, type Question, type Settings } from '@/lib/types';
import { valueFor } from '@/lib/game-config';
import { DatabaseConfigurationError } from '@/lib/storage';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
type Context = {
    params: Promise<{
        path: string[];
    }>;
};
function modeOf(value: unknown): Mode { if (!MODES.includes(value as Mode))
    throw new Error('Choose a supported fantasy format.'); return value as Mode; }
async function handler(request: NextRequest, context: Context) {
    const path = (await context.params).path.join('/');
    const existing = request.cookies.get('tradeorbit-pilot')?.value;
    const user = existing && /^[a-f0-9-]{36}$/.test(existing) ? existing : randomUUID();
    let response: NextResponse;
    try {
        if (request.method === 'POST') {
            const origin = request.headers.get('origin');
            if (origin && new URL(origin).host !== request.headers.get('host'))
                return NextResponse.json({ error: 'This request must come from TradeOrbit.' }, { status: 403 });
            if (!request.headers.get('content-type')?.includes('application/json'))
                throw new Error('Send JSON request data.');
        }
        if (path.startsWith('admin')) {
            if (process.env.NODE_ENV !== 'development' || !['localhost', '127.0.0.1', '[::1]'].includes(request.nextUrl.hostname))
                return NextResponse.json({ error: 'Admin tools are available only in local development.' }, { status: 403 });
        }
        const query = request.nextUrl.searchParams;
        const raw = request.method === 'POST' ? await request.text() : '{}';
        if (raw.length > 5100000)
            throw new Error('Request is too large.');
        const body = JSON.parse(raw);
        if (!body || typeof body !== 'object' || Array.isArray(body))
            throw new Error('Invalid request.');
        let result: unknown;
        if (request.method === 'GET') {
            if (path === 'home')
                result = (await home(user, modeOf(query.get('mode') ?? 'redraft')));
            else if (path.startsWith('session/'))
                result = (await getSession(path.split('/')[1], user));
            else if (path === 'stats')
                result = (await statistics(user, modeOf(query.get('mode') ?? 'redraft')));
            else if (path === 'leaderboard')
                result = (await leaderboard(user, modeOf(query.get('mode') ?? 'redraft'), query.get('period') ?? 'daily'));
            else if (path === 'admin')
                result = { snapshot: (await getSnapshot()), settings: (await readSetting('scoring', DEFAULT_SETTINGS)), results: (await getDb().prepare('SELECT s.id, s.score, s.distance, s.completed_at, s.practice, c.mode, c.date FROM game_sessions s JOIN daily_challenges c ON c.id=s.challenge_id WHERE s.completed_at IS NOT NULL ORDER BY s.completed_at DESC LIMIT 100').all()), scenarios: (await getDb().prepare('SELECT * FROM custom_scenarios ORDER BY created_at DESC').all()), snapshots: (await getDb().prepare('SELECT id, source, imported_at, as_of, demo FROM valuation_snapshots ORDER BY imported_at DESC LIMIT 30').all()) };
            else if (path === 'admin/export')
                result = (await getSnapshot()).players;
            else if (path.startsWith('admin/result/')) {
                const row = (await getDb().prepare('SELECT s.id, s.score, s.distance, s.completed_at, c.data_json FROM game_sessions s JOIN daily_challenges c ON c.id=s.challenge_id WHERE s.id=? AND s.completed_at IS NOT NULL').get(path.split('/')[2])) as {
                    id: string;
                    score: number;
                    distance: number;
                    completed_at: string;
                    data_json: string;
                } | undefined;
                if (!row)
                    throw new Error('Completed flight not found.');
                const challenge = JSON.parse(row.data_json);
                result = { ...row, data_json: undefined, challenge, players: (await getSnapshot(challenge.snapshotId)).players, answers: (await getDb().prepare('SELECT question_index, input_json, evaluation_json, answered_at FROM user_answers WHERE session_id=? ORDER BY question_index').all(row.id)).map(a => ({ index: a.question_index, input: JSON.parse(String(a.input_json)), evaluation: JSON.parse(String(a.evaluation_json)), answeredAt: a.answered_at })) };
            }
            else
                return NextResponse.json({ error: 'Route not found.' }, { status: 404 });
        }
        else {
            if (path === 'session')
                result = (await startSession(user, modeOf(body.mode), body.practice === true, typeof body.scenarioId === 'string' ? body.scenarioId : undefined));
            else if (/^session\/[^/]+\/answer$/.test(path))
                result = (await submitAnswer(path.split('/')[1], user, Number(body.index), body.answer ?? {}));
            else if (/^session\/[^/]+\/advance$/.test(path))
                result = (await advanceSession(path.split('/')[1], user, Number(body.index)));
            else if (path === 'admin/import') {
                const source = String(body.source ?? '');
                const players = parseImport(String(body.text ?? ''), body.format === 'csv' ? 'csv' : 'json', source);
                result = (await transaction(async () => (await saveSnapshot(players, source, body.demo === true))));
            }
            else if (path === 'admin/refresh') {
                const provider = new PermittedFeedProvider();
                const data = await provider.refresh();
                result = (await transaction(async () => (await saveSnapshot(data.players, data.source, data.demo))));
            }
            else if (path === 'admin/metadata') {
                const cached = (await readSetting<{
                    at: number;
                    data: Record<string, Record<string, unknown>>;
                } | null>('sleeperMetadata', null));
                const data = cached && Date.now() - cached.at < 86400000 ? cached.data : await fetchSleeperMetadata();
                if (!cached || Date.now() - cached.at >= 86400000)
                    (await writeSetting('sleeperMetadata', { at: Date.now(), data }));
                const snapshot = (await getSnapshot());
                result = (await transaction(async () => (await saveSnapshot(mergeSleeperMetadata(snapshot, data), snapshot.source, snapshot.demo))));
            }
            else if (path === 'admin/generate')
                result = (await transaction(async () => (await dailyChallenge(modeOf(body.mode)))));
            else if (path === 'admin/settings') {
                const s: Settings = { errorDecay: Number(body.errorDecay), packageFactor: Number(body.packageFactor), distanceMultiplier: Number(body.distanceMultiplier), clearTradeThreshold: Number(body.clearTradeThreshold) };
                if (!Object.values(s).every(Number.isFinite) || s.errorDecay < 1 || s.errorDecay > 10 || s.packageFactor < 0.6 || s.packageFactor > 1 || s.distanceMultiplier < 1 || s.distanceMultiplier > 100 || s.clearTradeThreshold < 0.1 || s.clearTradeThreshold > 0.25)
                    throw new Error('Use decay 1–10, package factor 0.6–1, distance 1–100, and decision threshold 0.10–0.25.');
                (await writeSetting('scoring', s));
                result = s;
            }
            else if (path === 'admin/scenario') {
                const mode = modeOf(body.mode), snapshot = (await getSnapshot());
                const targets: unknown = body.targetIds, given: unknown = body.givenIds;
                if (!Array.isArray(targets) || !Array.isArray(given) || !targets.length || !given.length || targets.length > 3 || given.length > 3)
                    throw new Error('Choose one to three players on each side.');
                const ids = [...targets, ...given];
                if (new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !snapshot.players.some(p => p.id === id && p.active !== false && valueFor(p, mode) > 0)))
                    throw new Error('Use unique eligible players with values for this format.');
                const id = randomUUID();
                const q: Question = { id, kind: body.consensus ? 'consensus' : 'decision', title: 'What’s your read on this trade?', subtitle: body.consensus ? 'Experimental community question. Calculator scoring is used until five real votes establish a preference.' : 'Consider the calculator’s preferred side. Close trades award partial credit.', targetIds: targets, givenIds: given, optionIds: [], slots: 0, difficulty: 'Deep space' };
                (await getDb().prepare('INSERT INTO custom_scenarios (id, mode, data_json, created_at) VALUES (?, ?, ?, ?)').run(id, mode, JSON.stringify(q), new Date().toISOString()));
                result = { id, question: q };
            }
            else if (path === 'admin/reset') {
                if (body.confirmation !== 'RESET')
                    throw new Error('Type RESET to confirm clearing local game history.');
                (await transaction(async () => { (await getDb().exec('DELETE FROM community_votes; DELETE FROM leaderboard_entries; DELETE FROM player_statistics; DELETE FROM user_answers; DELETE FROM game_sessions; DELETE FROM questions; DELETE FROM daily_challenges; DELETE FROM custom_scenarios;')); }));
                result = { ok: true };
            }
            else
                return NextResponse.json({ error: 'Route not found.' }, { status: 404 });
        }
        response = NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (e) {
        const code = (e as { code?: string }).code;
        const connectionError = ['28P01', '28000', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'CONNECT_TIMEOUT'].includes(code ?? '');
        const message = ['28P01', '28000'].includes(code ?? '') ? 'Database authentication failed. Check the database password in DATABASE_URL and redeploy.'
            : connectionError ? 'Mission control could not connect to the database. Check that the Supabase project is running and DATABASE_URL uses its transaction pooler.'
            : e instanceof Error ? e.message : 'Something went wrong. Try again.';
        response = NextResponse.json({ error: message }, { status: e instanceof DatabaseConfigurationError || connectionError ? 503 : 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (user !== existing)
        response.cookies.set('tradeorbit-pilot', user, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 365 * 5 });
    return response;
}
export const GET = handler;
export const POST = handler;
