// OpenPlay persistence — additive tables only (CREATE TABLE IF NOT EXISTS), own small pool.
// Without DATABASE_URL everything stays in memory, matching the main store's behaviour.
import pg from 'pg';

export interface RoundRow {
  id: string;
  userId: string;
  game: string;
  status: 'active' | 'settled' | 'refunded';
  createdAt: number;
  updatedAt: number;
  data: unknown;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS openplay_requests (key TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at BIGINT NOT NULL, response JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS openplay_rounds (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, game TEXT NOT NULL, status TEXT NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, data JSONB NOT NULL);
CREATE INDEX IF NOT EXISTS openplay_rounds_active ON openplay_rounds (status) WHERE status = 'active';
CREATE TABLE IF NOT EXISTS openplay_crash_rounds (id TEXT PRIMARY KEY, crash_point INT NOT NULL, server_seed TEXT NOT NULL, seed_hash TEXT NOT NULL, ended_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS openplay_shared_rounds (id TEXT PRIMARY KEY, game TEXT NOT NULL, result JSONB NOT NULL, server_seed TEXT NOT NULL, seed_hash TEXT NOT NULL, ended_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS openplay_shared_rounds_game ON openplay_shared_rounds (game, ended_at DESC);
`;

export class OpenPlayDb {
  private pool: pg.Pool | null = null;
  private queue: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    const url = process.env.DATABASE_URL;
    if (!url) return;
    const conn = url.replace(/([?&])(sslmode|channel_binding)=[^&]*&?/g, '$1').replace(/[?&]$/, '');
    this.pool = new pg.Pool({ connectionString: conn, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true }, max: 3 });
    await this.pool.query(SCHEMA);
  }

  get enabled() { return !!this.pool; }

  /** Serialised write-through so rows land in order; errors are logged, never thrown into game code. */
  private write(sql: string, params: unknown[]): Promise<void> {
    if (!this.pool) return Promise.resolve();
    const pool = this.pool;
    this.queue = this.queue.then(() => pool.query(sql, params).then(() => undefined)).catch(err => console.error('[OpenPlay DB]', err.message));
    return this.queue;
  }

  saveRequest(key: string, userId: string, response: unknown) {
    return this.write('INSERT INTO openplay_requests (key, user_id, created_at, response) VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO NOTHING', [key, userId, Date.now(), JSON.stringify(response)]);
  }

  /** Idempotency keys from the last `ms`, so a restart can't turn a retried request into a second bet. */
  async loadRecentRequests(ms: number): Promise<{ key: string; at: number; response: unknown }[]> {
    if (!this.pool) return [];
    const r = await this.pool.query('SELECT key, created_at, response FROM openplay_requests WHERE created_at > $1', [Date.now() - ms]);
    return r.rows.map(x => ({ key: x.key, at: Number(x.created_at), response: x.response }));
  }

  saveRound(row: RoundRow) {
    return this.write(
      `INSERT INTO openplay_rounds (id, user_id, game, status, created_at, updated_at, data) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at, data = EXCLUDED.data`,
      [row.id, row.userId, row.game, row.status, row.createdAt, row.updatedAt, JSON.stringify(row.data)]
    );
  }

  async loadActiveRounds(): Promise<RoundRow[]> {
    if (!this.pool) return [];
    const r = await this.pool.query("SELECT id, user_id, game, status, created_at, updated_at, data FROM openplay_rounds WHERE status = 'active'");
    return r.rows.map(x => ({ id: x.id, userId: x.user_id, game: x.game, status: x.status, createdAt: Number(x.created_at), updatedAt: Number(x.updated_at), data: x.data }));
  }

  /** Shared rounds (crash games, Comet Draw): the result plus the seed that was committed by hash beforehand. */
  saveSharedRound(game: string, id: string, result: unknown, serverSeed: string, seedHash: string) {
    return this.write("INSERT INTO openplay_shared_rounds (id, game, result, server_seed, seed_hash, ended_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING", [id, game, JSON.stringify(result), serverSeed, seedHash, Date.now()]);
  }

  flush() { return this.queue; }
}
