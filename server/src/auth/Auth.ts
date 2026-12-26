import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Storage, UserRecord } from '../storage/Storage.ts';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,20}$/;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, s, k] = stored.split('$');
  if (alg !== 'scrypt' || !s || !k) return false;
  const expected = Buffer.from(k, 'base64');
  const key = await scrypt(pw, Buffer.from(s, 'base64'), expected.length);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

interface Session { userId: number; username: string; expires: number }

/**
 * Accounts + session tokens. Sessions are kept in memory for local development; the interface
 * is small so a Redis-backed store can replace it when running several server processes.
 */
export class Auth {
  private sessions = new Map<string, Session>();
  private attempts = new Map<string, { n: number; until: number }>();

  constructor(private storage: Storage, private ttlMs: number) {
    setInterval(() => {
      const now = Date.now();
      for (const [t, s] of this.sessions) if (s.expires < now) this.sessions.delete(t);
    }, 60_000).unref();
  }

  /** Brute-force protection: 8 failures → 5 minute lock per IP. */
  private limited(ip: string) {
    const a = this.attempts.get(ip);
    return !!a && a.n >= 8 && a.until > Date.now();
  }
  private fail(ip: string) {
    const a = this.attempts.get(ip) ?? { n: 0, until: 0 };
    a.n++; a.until = Date.now() + 5 * 60_000;
    this.attempts.set(ip, a);
  }

  async register(username: string, password: string, ip: string): Promise<{ token: string; user: UserRecord }> {
    if (this.limited(ip)) throw new Error('RATE_LIMITED');
    if (typeof username !== 'string' || !USERNAME_RE.test(username)) throw new Error('BAD_USERNAME');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new Error('BAD_PASSWORD');
    const user = await this.storage.createUser(username, await hashPassword(password));
    return { token: this.issue(user), user };
  }

  async login(username: string, password: string, ip: string): Promise<{ token: string; user: UserRecord }> {
    if (this.limited(ip)) throw new Error('RATE_LIMITED');
    const user = typeof username === 'string' ? await this.storage.findUser(username) : null;
    if (!user || typeof password !== 'string' || !(await verifyPassword(password, user.passwordHash))) {
      this.fail(ip);
      throw new Error('BAD_CREDENTIALS');
    }
    this.attempts.delete(ip);
    return { token: this.issue(user), user };
  }

  private issue(user: UserRecord) {
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, { userId: user.id, username: user.username, expires: Date.now() + this.ttlMs });
    return token;
  }

  check(token: string | undefined | null): Session | null {
    if (!token) return null;
    const s = this.sessions.get(token);
    if (!s || s.expires < Date.now()) return null;
    return s;
  }

  logout(token: string) { this.sessions.delete(token); }
}
