import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { sanitizeProfile, type Profile } from '@mangole/shared';
import type { Storage, UserRecord } from './Storage.ts';

const schemaFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/schema.sql');

/** PostgreSQL store. Enabled by setting DATABASE_URL (e.g. via `docker compose up -d`). */
export class PostgresStorage implements Storage {
  readonly kind = 'PostgreSQL';
  private pool: pg.Pool;

  constructor(url: string) { this.pool = new pg.Pool({ connectionString: url, max: 10 }); }

  async init() {
    await this.pool.query(await readFile(schemaFile, 'utf8'));
  }

  private row(r: { id: number; username: string; password_hash: string; created_at: Date }): UserRecord {
    return { id: r.id, username: r.username, passwordHash: r.password_hash, createdAt: r.created_at.getTime() };
  }

  async findUser(username: string) {
    const r = await this.pool.query('SELECT id, username, password_hash, created_at FROM users WHERE lower(username) = lower($1)', [username]);
    return r.rows[0] ? this.row(r.rows[0]) : null;
  }

  async createUser(username: string, passwordHash: string) {
    try {
      const r = await this.pool.query('INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, password_hash, created_at', [username, passwordHash]);
      return this.row(r.rows[0]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new Error('USERNAME_TAKEN');
      throw e;
    }
  }

  async getProfile(userId: number) {
    const r = await this.pool.query('SELECT data FROM profiles WHERE user_id = $1', [userId]);
    return r.rows[0] ? sanitizeProfile(r.rows[0].data) : null;
  }

  async saveProfile(userId: number, profile: Profile) {
    await this.pool.query(
      `INSERT INTO profiles (user_id, data, money, updated_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, money = EXCLUDED.money, updated_at = now()`,
      [userId, profile, profile.money],
    );
  }

  async countUsers() {
    const r = await this.pool.query('SELECT count(*)::int AS n FROM users');
    return r.rows[0].n as number;
  }

  async close() { await this.pool.end(); }
}
