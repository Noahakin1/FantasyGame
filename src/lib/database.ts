import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { demoPlayers } from './demo-data';
import { DEFAULT_SETTINGS, type Player, type Snapshot } from './types';
let database: DatabaseSync | undefined;
export function getDb(): DatabaseSync {
  if (database) return database;
  const path = process.env.TRADEORBIT_DB ?? join(process.cwd(), 'data', 'tradeorbit.sqlite');
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  database = new DatabaseSync(path);
  database.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, metadata_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS valuation_snapshots (id TEXT PRIMARY KEY, source TEXT NOT NULL, imported_at TEXT NOT NULL, as_of TEXT NOT NULL, demo INTEGER NOT NULL, players_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS daily_challenges (id TEXT PRIMARY KEY, date TEXT NOT NULL, mode TEXT NOT NULL, snapshot_id TEXT NOT NULL REFERENCES valuation_snapshots(id), practice INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS one_daily_per_format ON daily_challenges(date, mode) WHERE practice = 0;
    CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL REFERENCES daily_challenges(id), ordinal INTEGER NOT NULL, kind TEXT NOT NULL, data_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS local_users (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS game_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES local_users(id), challenge_id TEXT NOT NULL REFERENCES daily_challenges(id), practice INTEGER NOT NULL, status TEXT NOT NULL, question_index INTEGER NOT NULL DEFAULT 0, deadline INTEGER NOT NULL, created_at TEXT NOT NULL, completed_at TEXT, score INTEGER NOT NULL DEFAULT 0, distance INTEGER NOT NULL DEFAULT 0);
    CREATE UNIQUE INDEX IF NOT EXISTS one_daily_attempt ON game_sessions(user_id, challenge_id) WHERE practice = 0;
    CREATE TABLE IF NOT EXISTS user_answers (session_id TEXT NOT NULL REFERENCES game_sessions(id), question_index INTEGER NOT NULL, input_json TEXT NOT NULL, evaluation_json TEXT NOT NULL, positions_json TEXT NOT NULL, answered_at TEXT NOT NULL, PRIMARY KEY(session_id, question_index));
    CREATE TABLE IF NOT EXISTS player_statistics (user_id TEXT NOT NULL REFERENCES local_users(id), mode TEXT NOT NULL, games INTEGER NOT NULL DEFAULT 0, total_score INTEGER NOT NULL DEFAULT 0, best_score INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, mode));
    CREATE TABLE IF NOT EXISTS community_votes (question_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES local_users(id), choice TEXT NOT NULL CHECK(choice IN ('accept', 'decline')), created_at TEXT NOT NULL, PRIMARY KEY(question_id, user_id));
    CREATE TABLE IF NOT EXISTS leaderboard_entries (session_id TEXT PRIMARY KEY REFERENCES game_sessions(id), user_id TEXT NOT NULL REFERENCES local_users(id), date TEXT NOT NULL, mode TEXT NOT NULL, score INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS custom_scenarios (id TEXT PRIMARY KEY, mode TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
  if (!database.prepare('SELECT id FROM valuation_snapshots LIMIT 1').get()) saveSnapshot(demoPlayers(), 'TradeOrbit demonstration dataset', true);
  database.prepare('INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)').run('scoring', JSON.stringify(DEFAULT_SETTINGS));
  return database;
}
export function transaction<T>(fn: () => T): T {
  const db = getDb(); db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
}
export function saveSnapshot(players: Player[], source: string, demo: boolean): Snapshot {
  const db = getDb(); const playersJson = JSON.stringify(players);
  const id = createHash('sha256').update(source + playersJson + demo).digest('hex').slice(0, 24);
  const importedAt = new Date().toISOString();
  const asOf = players.map(p => p.lastUpdated).sort()[0];
  db.prepare('INSERT OR IGNORE INTO valuation_snapshots (id, source, imported_at, as_of, demo, players_json) VALUES (?, ?, ?, ?, ?, ?)').run(id, source, importedAt, asOf, demo ? 1 : 0, playersJson);
  const upsert = db.prepare('INSERT INTO players (id, metadata_json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET metadata_json=excluded.metadata_json');
  players.forEach(p => upsert.run(p.id, JSON.stringify(p)));
  db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json').run('activeSnapshot', JSON.stringify(id));
  return getSnapshot(id);
}
export function getSnapshot(id?: string): Snapshot {
  const db = getDb();
  const active = db.prepare('SELECT value_json FROM settings WHERE key=?').get('activeSnapshot') as { value_json: string } | undefined;
  const row = (id || active ? db.prepare('SELECT * FROM valuation_snapshots WHERE id=?').get(id ?? JSON.parse(active!.value_json)) : db.prepare('SELECT * FROM valuation_snapshots ORDER BY imported_at DESC LIMIT 1').get()) as { id: string; source: string; imported_at: string; as_of: string; demo: number; players_json: string } | undefined;
  if (!row) throw new Error('The locked valuation snapshot is unavailable.');
  return { id: row.id, source: row.source, importedAt: row.imported_at, asOf: row.as_of, demo: !!row.demo, players: JSON.parse(row.players_json) };
}
export function readSetting<T>(key: string, fallback: T): T { const row = getDb().prepare('SELECT value_json FROM settings WHERE key=?').get(key) as { value_json: string } | undefined; return row ? JSON.parse(row.value_json) : fallback; }
export function writeSetting(key: string, value: unknown) { getDb().prepare('INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json').run(key, JSON.stringify(value)); }
