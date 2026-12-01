import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { databaseConnection, postgresSql, serialQueue, type SqlRow, type SqlValue, type StorageBackend } from '../src/lib/storage';
import { getDb, getSnapshot, initializeDatabase, installTestBackend, saveSnapshot, transaction } from '../src/lib/database';
import { advanceSession, getSession, home, leaderboard, startSession, statistics, submitAnswer } from '../src/lib/service';
import { MODES } from '../src/lib/types';

test('Vercel requires DATABASE_URL and never falls back to a temporary SQLite file', () => {
  assert.throws(() => databaseConnection({ VERCEL: '1' }), /DATABASE_URL/);
  assert.throws(() => databaseConnection({ VERCEL: '1', DATABASE_URL: 'postgresql://postgres:[YOUR-PASSWORD]@example.com:6543/postgres' }), /password placeholder/);
  assert.equal(databaseConnection({ DATABASE_URL: 'postgresql://postgres.example:example-password@pooler.example.com:6543/postgres', VERCEL: '1' }).kind, 'postgres');
  assert.equal(databaseConnection({ TRADEORBIT_DB: ':memory:' }).kind, 'sqlite');
});

test('PostgreSQL statements bind values and use the private schema without changing literals', () => {
  assert.equal(postgresSql("SELECT '?' AS literal FROM settings WHERE key=?"), "SELECT '?' AS literal FROM tradeorbit.settings WHERE key=$1");
  assert.equal(postgresSql('INSERT OR IGNORE INTO local_users (id) VALUES (?)'), 'INSERT INTO tradeorbit.local_users (id) VALUES ($1) ON CONFLICT DO NOTHING');
});

test('PostgreSQL bootstraps and persists complete flights, rankings, duplicate protection, and snapshots', async () => {
  const pg = new PGlite();
  type Executor = { query(sql: string, args?: SqlValue[]): Promise<{ rows: SqlRow[]; affectedRows?: number }>; exec(sql: string): Promise<unknown> };
  const scoped = (executor: Executor): StorageBackend => ({
    dialect: 'postgres',
    async query(sql, args = []) { const r = await executor.query(postgresSql(sql), args); return { rows: r.rows, changes: r.affectedRows ?? 0 }; },
    async exec(sql) { await executor.exec(postgresSql(sql)); },
    async transaction(fn) { return pg.transaction(tx => fn(scoped(tx))); },
    async close() { await pg.close(); },
  });
  const raw = scoped(pg), queue = serialQueue();
  const backend: StorageBackend = { ...raw, query: (sql, args) => queue(() => raw.query(sql, args)), exec: sql => queue(() => raw.exec(sql)), transaction: fn => queue(() => raw.transaction(fn)) };
  await installTestBackend(backend);
  try {
    const user = randomUUID();
    const landing = await home(user, 'redraft');
    assert.equal(landing.source.count, 120);
    const initialSnapshot = await getSnapshot();
    await initializeDatabase(backend);
    assert.equal((await getSnapshot()).id, initialSnapshot.id);
    for (const mode of MODES) {
      const [first, resumed] = await Promise.all([startSession(user, mode, false), startSession(user, mode, false)]);
      assert.equal(first.id, resumed.id);
      assert.equal(first.deadline, resumed.deadline);
      assert.ok(first.deadline > 2 ** 31, 'millisecond timestamps fit PostgreSQL BIGINT');
      const q = first.challenge.questions[0];
      const player = first.players.find(p => !q.targetIds.includes(p.id))!;
      const [a, b] = await Promise.all([submitAnswer(first.id, user, 0, { playerIds: [player.id] }), submitAnswer(first.id, user, 0, { playerIds: [player.id] })]);
      assert.deepEqual(a.answers, b.answers);
      assert.ok(a.answers[0].evaluation.score > 0);
      await advanceSession(first.id, user, 0);
      for (let index = 1; index < 7; index++) {
        await submitAnswer(first.id, user, index, index === 1 ? { choice: 'accept' } : { timeout: true });
        await advanceSession(first.id, user, index);
      }
      const complete = await getSession(first.id, user);
      assert.equal(complete.status, 'complete');
      assert.equal(complete.answers.length, 7);
      assert.equal((await statistics(user, mode)).games, 1);
      assert.equal((await leaderboard(user, mode, 'daily')).filter(e => e.isYou).length, 1);
      assert.equal((await startSession(user, mode, false)).id, first.id);
      assert.doesNotThrow(() => JSON.stringify(complete));
    }
    // A second completed daily result exercises the statistics ON CONFLICT update.
    const second = await startSession(user, 'redraft', true);
    await getDb().prepare('UPDATE daily_challenges SET date=? WHERE id=?').run('2001-01-01', second.challenge.id);
    const modified = { ...second.challenge, date: '2001-01-01', practice: false };
    await getDb().prepare('UPDATE daily_challenges SET practice=0, data_json=? WHERE id=?').run(JSON.stringify(modified), second.challenge.id);
    await getDb().prepare('UPDATE game_sessions SET practice=0 WHERE id=?').run(second.id);
    for (let index = 0; index < 7; index++) { await submitAnswer(second.id, user, index, { timeout: true }); await advanceSession(second.id, user, index); }
    assert.equal((await statistics(user, 'redraft')).games, 2);
    const stats = await getDb().prepare('SELECT games, best_score FROM player_statistics WHERE user_id=? AND mode=?').get(user, 'redraft');
    assert.equal(stats?.games, 2);
    const imported = await transaction(async () => saveSnapshot(initialSnapshot.players, 'Permitted test source', true));
    assert.equal((await getSnapshot()).id, imported.id);
    assert.equal((await getSnapshot(initialSnapshot.id)).source, initialSnapshot.source);
    await assert.rejects(() => transaction(async () => { await getDb().prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)').run('rollback-test', 'true'); throw new Error('rollback'); }), /rollback/);
    assert.equal(await getDb().prepare('SELECT value_json FROM settings WHERE key=?').get('rollback-test'), undefined);
    const publicTables = await pg.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='game_sessions'");
    assert.equal(publicTables.rows.length, 0);
  } finally { await getDb().close(); }
});
