import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import postgres from 'postgres';

export type SqlValue = string | number | null;
export type SqlRow = Record<string, unknown>;
export interface QueryResult { rows: SqlRow[]; changes: number }
export interface StorageBackend {
  dialect: 'sqlite' | 'postgres';
  query(sql: string, args?: SqlValue[]): Promise<QueryResult>;
  exec(sql: string): Promise<void>;
  transaction<T>(callback: (backend: StorageBackend) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export class DatabaseConfigurationError extends Error {}

const tables = new Set(['players', 'valuation_snapshots', 'daily_challenges', 'questions', 'local_users', 'game_sessions', 'user_answers', 'player_statistics', 'community_votes', 'leaderboard_entries', 'settings', 'custom_scenarios']);

// All application SQL is authored by us; values always remain bound parameters.
// Keep hosted tables in a private schema, outside Supabase's public Data API.
export function postgresSql(sql: string): string {
  let index = 0;
  let result = sql.replace(/('(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/)|\?|\b[a-z_]+\b/gi, (token, quoted) => {
    if (quoted) return token;
    if (token === '?') return '$' + ++index;
    return tables.has(token.toLowerCase()) ? 'tradeorbit.' + token : token;
  });
  if (/^\s*INSERT OR IGNORE\b/i.test(result)) result = result.replace(/INSERT OR IGNORE/i, 'INSERT') + ' ON CONFLICT DO NOTHING';
  result = result.replace(/MAX\(best_score,\s*excluded\.best_score\)/gi, 'GREATEST(tradeorbit.player_statistics.best_score, excluded.best_score)');
  return result;
}

export function databaseConnection(env: Record<string, string | undefined> = process.env) {
  const url = env.DATABASE_URL?.trim();
  if (url) {
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new DatabaseConfigurationError('DATABASE_URL must be a valid PostgreSQL connection string.'); }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname || !parsed.password || /\[YOUR[^\]]*\]/i.test(url)) throw new DatabaseConfigurationError('Replace the password placeholder in the Supabase DATABASE_URL connection string.');
    return { kind: 'postgres' as const, url };
  }
  if (env.VERCEL) throw new DatabaseConfigurationError('This deployment needs a database connection. Add DATABASE_URL in the Vercel project settings and redeploy.');
  return { kind: 'sqlite' as const, path: env.TRADEORBIT_DB ?? join(process.cwd(), 'data', 'tradeorbit.sqlite') };
}

export function serialQueue() {
  let tail: Promise<void> = Promise.resolve();
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try { return await fn(); } finally { release(); }
  };
}

export async function createBackend(): Promise<StorageBackend> {
  const connection = databaseConnection();
  if (connection.kind === 'postgres') {
    const pool = postgres(connection.url, {
      prepare: false, // Required by Supabase's transaction pooler.
      ssl: 'require', max: 2, connect_timeout: 10, idle_timeout: 20,
      max_lifetime: 60 * 5,
      types: { int8: { to: 20, from: [20], serialize: String, parse: Number } },
      onnotice: () => {},
    });
    type PgExecutor = Pick<typeof pool, 'unsafe'>;
    const scoped = (client: PgExecutor): StorageBackend => ({
      dialect: 'postgres',
      async query(sql, args = []) {
        const rows = await client.unsafe(postgresSql(sql), args);
        return { rows: Array.from(rows) as SqlRow[], changes: rows.count ?? 0 };
      },
      async exec(sql) { await client.unsafe(postgresSql(sql)).simple(); },
      async transaction(fn) {
        for (let attempt = 0; ; attempt++) {
          try {
            return await pool.begin('isolation level serializable', async tx => fn(scoped(tx))) as Awaited<ReturnType<typeof fn>>;
          } catch (error) {
            const code = (error as { code?: string }).code;
            if (attempt >= 3 || !['40001', '40P01', '23505'].includes(code ?? '')) throw error;
            await new Promise(resolve => setTimeout(resolve, 30 * 2 ** attempt));
          }
        }
      },
      async close() { await pool.end({ timeout: 5 }); },
    });
    return scoped(pool);
  }
  // Imported only when local storage is selected; Vercel never opens a file.
  const { DatabaseSync } = await import('node:sqlite');
  if (connection.path !== ':memory:') mkdirSync(dirname(connection.path), { recursive: true });
  const db = new DatabaseSync(connection.path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  const queue = serialQueue();
  const direct: StorageBackend = {
    dialect: 'sqlite',
    async query(sql, args = []) {
      const statement = db.prepare(sql);
      if (statement.columns().length) return { rows: statement.all(...args), changes: 0 };
      const result = statement.run(...args);
      return { rows: [], changes: Number(result.changes) };
    },
    async exec(sql) { db.exec(sql); },
    async transaction(fn) { return fn(direct); },
    async close() { db.close(); },
  };
  return {
    dialect: 'sqlite',
    query: (sql, args) => queue(() => direct.query(sql, args)),
    exec: sql => queue(() => direct.exec(sql)),
    transaction: fn => queue(async () => {
      db.exec('BEGIN IMMEDIATE');
      try { const result = await fn(direct); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    }),
    close: () => queue(() => direct.close()),
  };
}

export class ApplicationDatabase {
  private current = new AsyncLocalStorage<StorageBackend>();
  private ready?: Promise<StorageBackend>;
  constructor(private factory: () => Promise<StorageBackend>, private initialize: (backend: StorageBackend) => Promise<void>) {}
  private connection() {
    const scoped = this.current.getStore();
    if (scoped) return Promise.resolve(scoped);
    this.ready ??= this.factory().then(async backend => {
      try { await this.initialize(backend); return backend; }
      catch (error) { await backend.close(); throw error; }
    }).catch(error => { this.ready = undefined; throw error; });
    return this.ready;
  }
  prepare(sql: string) {
    const query = async (args: SqlValue[]) => (await this.connection()).query(sql, args);
    return {
      get: async (...args: SqlValue[]) => (await query(args)).rows[0],
      all: async (...args: SqlValue[]) => (await query(args)).rows,
      run: async (...args: SqlValue[]) => ({ changes: (await query(args)).changes }),
    };
  }
  async exec(sql: string) { await (await this.connection()).exec(sql); }
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.current.getStore()) return fn();
    const backend = await this.connection();
    return backend.transaction(tx => this.current.run(tx, fn));
  }
  async close() { if (this.ready) await (await this.ready).close(); this.ready = undefined; }
}
