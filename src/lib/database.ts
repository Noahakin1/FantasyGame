import { createHash } from 'node:crypto';
import { demoPlayers } from './demo-data';
import { DEFAULT_SETTINGS, type Player, type Snapshot } from './types';
import { ApplicationDatabase, createBackend, type StorageBackend } from './storage';

export const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, metadata_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS valuation_snapshots (id TEXT PRIMARY KEY, source TEXT NOT NULL, imported_at TEXT NOT NULL, as_of TEXT NOT NULL, demo INTEGER NOT NULL, players_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS daily_challenges (id TEXT PRIMARY KEY, date TEXT NOT NULL, mode TEXT NOT NULL, snapshot_id TEXT NOT NULL REFERENCES valuation_snapshots(id), practice INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL)',
  'CREATE UNIQUE INDEX IF NOT EXISTS one_daily_per_format ON daily_challenges(date, mode) WHERE practice = 0',
  'CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL REFERENCES daily_challenges(id), ordinal INTEGER NOT NULL, kind TEXT NOT NULL, data_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS local_users (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS game_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES local_users(id), challenge_id TEXT NOT NULL REFERENCES daily_challenges(id), practice INTEGER NOT NULL, status TEXT NOT NULL, question_index INTEGER NOT NULL DEFAULT 0, deadline BIGINT NOT NULL, created_at TEXT NOT NULL, completed_at TEXT, score INTEGER NOT NULL DEFAULT 0, distance INTEGER NOT NULL DEFAULT 0)',
  'CREATE UNIQUE INDEX IF NOT EXISTS one_daily_attempt ON game_sessions(user_id, challenge_id) WHERE practice = 0',
  'CREATE TABLE IF NOT EXISTS user_answers (session_id TEXT NOT NULL REFERENCES game_sessions(id), question_index INTEGER NOT NULL, input_json TEXT NOT NULL, evaluation_json TEXT NOT NULL, positions_json TEXT NOT NULL, answered_at TEXT NOT NULL, PRIMARY KEY(session_id, question_index))',
  'CREATE TABLE IF NOT EXISTS player_statistics (user_id TEXT NOT NULL REFERENCES local_users(id), mode TEXT NOT NULL, games INTEGER NOT NULL DEFAULT 0, total_score INTEGER NOT NULL DEFAULT 0, best_score INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, mode))',
  "CREATE TABLE IF NOT EXISTS community_votes (question_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES local_users(id), choice TEXT NOT NULL CHECK(choice IN ('accept', 'decline')), created_at TEXT NOT NULL, PRIMARY KEY(question_id, user_id))",
  'CREATE TABLE IF NOT EXISTS leaderboard_entries (session_id TEXT PRIMARY KEY REFERENCES game_sessions(id), user_id TEXT NOT NULL REFERENCES local_users(id), date TEXT NOT NULL, mode TEXT NOT NULL, score INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS custom_scenarios (id TEXT PRIMARY KEY, mode TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)',
].join(';\n') + ';';

function snapshotId(players: Player[], source: string, demo: boolean) {
  return createHash('sha256').update(source + JSON.stringify(players) + demo).digest('hex').slice(0, 24);
}

export async function initializeDatabase(backend: StorageBackend) {
  try {
    const existing = await backend.query('SELECT value_json FROM settings WHERE key=?', ['schemaVersion']);
    if (existing.rows[0]?.value_json === '1') return;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (!['42P01', '3F000'].includes(code ?? '') && !/no such table: settings/i.test((error as Error).message)) throw error;
  }
  await backend.transaction(async db => {
    if (db.dialect === 'postgres') {
      // Serialize schema creation across concurrent Vercel cold starts.
      await db.query('SELECT pg_advisory_xact_lock(842019335)');
      await db.exec('CREATE SCHEMA IF NOT EXISTS tradeorbit; REVOKE ALL ON SCHEMA tradeorbit FROM PUBLIC;');
    }
    await db.exec(SCHEMA);
    const snapshots = await db.query('SELECT id FROM valuation_snapshots LIMIT 1');
    if (!snapshots.rows.length) {
      const players = demoPlayers(), source = 'TradeOrbit demonstration dataset', id = snapshotId(players, source, true);
      await db.query('INSERT OR IGNORE INTO valuation_snapshots (id, source, imported_at, as_of, demo, players_json) VALUES (?, ?, ?, ?, ?, ?)', [id, source, new Date().toISOString(), players[0].lastUpdated, 1, JSON.stringify(players)]);
      await db.query('INSERT OR IGNORE INTO players (id, metadata_json) VALUES ' + players.map(() => '(?, ?)').join(', '), players.flatMap(p => [p.id, JSON.stringify(p)]));
      await db.query('INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)', ['activeSnapshot', JSON.stringify(id)]);
    }
    await db.query('INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)', ['scoring', JSON.stringify(DEFAULT_SETTINGS)]);
    await db.query('INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)', ['schemaVersion', '1']);
  });
}

let database = new ApplicationDatabase(createBackend, initializeDatabase);
export function getDb() { return database; }
export function transaction<T>(fn: () => Promise<T>): Promise<T> { return database.transaction(fn); }

// Inject the real PostgreSQL engine used by integration tests without credentials.
export async function installTestBackend(backend: StorageBackend) {
  if (process.env.NODE_ENV === 'production') throw new Error('Test storage cannot replace production storage.');
  await database.close();
  database = new ApplicationDatabase(async () => backend, initializeDatabase);
}

export async function saveSnapshot(players: Player[], source: string, demo: boolean): Promise<Snapshot> {
  const db = getDb(), id = snapshotId(players, source, demo);
  const asOf = players.map(p => p.lastUpdated).sort()[0];
  await db.prepare('INSERT OR IGNORE INTO valuation_snapshots (id, source, imported_at, as_of, demo, players_json) VALUES (?, ?, ?, ?, ?, ?)').run(id, source, new Date().toISOString(), asOf, +demo, JSON.stringify(players));
  await db.prepare('INSERT INTO players (id, metadata_json) VALUES ' + players.map(() => '(?, ?)').join(', ') + ' ON CONFLICT(id) DO UPDATE SET metadata_json=excluded.metadata_json').run(...players.flatMap(p => [p.id, JSON.stringify(p)]));
  await writeSetting('activeSnapshot', id);
  return getSnapshot(id);
}

export async function getSnapshot(id?: string): Promise<Snapshot> {
  const db = getDb();
  const active = id ?? await readSetting<string | null>('activeSnapshot', null);
  const row = (active ? await db.prepare('SELECT * FROM valuation_snapshots WHERE id=?').get(active) : await db.prepare('SELECT * FROM valuation_snapshots ORDER BY imported_at DESC LIMIT 1').get()) as { id: string; source: string; imported_at: string; as_of: string; demo: number; players_json: string } | undefined;
  if (!row) throw new Error('The locked valuation snapshot is unavailable.');
  return { id: row.id, source: row.source, importedAt: row.imported_at, asOf: row.as_of, demo: !!row.demo, players: JSON.parse(row.players_json) };
}
export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await getDb().prepare('SELECT value_json FROM settings WHERE key=?').get(key) as { value_json: string } | undefined;
  return row ? JSON.parse(row.value_json) : fallback;
}
export async function writeSetting(key: string, value: unknown) {
  await getDb().prepare('INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json').run(key, JSON.stringify(value));
}
