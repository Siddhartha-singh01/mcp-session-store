import type { SessionStoreBackend, SessionState } from '@siddharthasingh/mcp-session-store';
import pg from 'pg';

export interface PostgresBackendOptions {
  pool: pg.Pool;
  tableName?: string;
}

export class PostgresSessionBackend implements SessionStoreBackend {
  private pool: pg.Pool;
  private tableName: string;
  private isInitialized = false;

  constructor(options: PostgresBackendOptions) {
    this.pool = options.pool;
    this.tableName = options.tableName || 'mcp_sessions';

    // Validate table name to prevent SQL injection
    if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(this.tableName)) {
      throw new Error(`Invalid table name: "${this.tableName}". Only alphanumeric, underscores, and dots are allowed.`);
    }
  }

  async init() {
    if (this.isInitialized) return;
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${this.tableName} (
        id VARCHAR(255) PRIMARY KEY,
        data JSONB NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE
      )
    `);
    this.isInitialized = true;
  }

  async get(id: string): Promise<SessionState | null> {
    await this.init();
    const result = await this.pool.query(`SELECT data, expires_at FROM ${this.tableName} WHERE id = $1`, [id]);
    if (result.rows.length === 0) return null;
    
    const row = result.rows[0];
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      await this.delete(id);
      return null;
    }
    
    return row.data as SessionState;
  }

  async set(id: string, state: SessionState, ttlSeconds?: number): Promise<void> {
    await this.init();
    const expiresAt = ttlSeconds ? new Date(Date.now() + ttlSeconds * 1000) : null;
    await this.pool.query(
      `INSERT INTO ${this.tableName} (id, data, expires_at) 
       VALUES ($1, $2, $3) 
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, expires_at = EXCLUDED.expires_at`,
      [id, JSON.stringify(state), expiresAt]
    );
  }

  async delete(id: string): Promise<void> {
    await this.init();
    await this.pool.query(`DELETE FROM ${this.tableName} WHERE id = $1`, [id]);
  }

  async expire(id: string, ttlSeconds: number): Promise<void> {
    await this.init();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await this.pool.query(`UPDATE ${this.tableName} SET expires_at = $2 WHERE id = $1`, [id, expiresAt]);
  }

  // MVP Note: Postgres pub/sub (LISTEN/NOTIFY) and advisory locks require persistent connections or specific connection management not suited for a generic pool without more setup. Skipping for MVP mock tests, but structure is here.
}

export function postgres(options: PostgresBackendOptions): SessionStoreBackend {
  return new PostgresSessionBackend(options);
}
