import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sanitizeProfile, type Profile } from '@mangole/shared';
import type { Storage, UserRecord } from './Storage.ts';

interface Db { nextId: number; users: UserRecord[]; profiles: Record<string, Profile> }

/**
 * Single JSON file store for local development. Writes are debounced and atomic
 * (write temp file + rename) so a crash never leaves a half-written database.
 */
export class FileStorage implements Storage {
  readonly kind = 'ficheiro local';
  private db: Db = { nextId: 1, users: [], profiles: {} };
  private file: string;
  private timer: NodeJS.Timeout | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(dir: string) { this.file = path.join(dir, 'mangole-db.json'); }

  async init() {
    await mkdir(path.dirname(this.file), { recursive: true });
    try {
      this.db = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      await this.flush();
    }
  }

  private schedule() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, 500);
  }

  private flush() {
    this.writing = this.writing.then(async () => {
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify(this.db));
      await rename(tmp, this.file);
    });
    return this.writing;
  }

  async findUser(username: string) {
    const u = username.toLowerCase();
    return this.db.users.find(x => x.username.toLowerCase() === u) ?? null;
  }

  async createUser(username: string, passwordHash: string) {
    if (await this.findUser(username)) throw new Error('USERNAME_TAKEN');
    const rec: UserRecord = { id: this.db.nextId++, username, passwordHash, createdAt: Date.now() };
    this.db.users.push(rec);
    this.schedule();
    return rec;
  }

  /** Sanitising also upgrades profiles saved by older versions (new fields get defaults). */
  async getProfile(userId: number) { const p = this.db.profiles[userId]; return p ? sanitizeProfile(p) : null; }
  async saveProfile(userId: number, profile: Profile) { this.db.profiles[userId] = profile; this.schedule(); }
  async countUsers() { return this.db.users.length; }

  async close() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    await this.flush();
  }
}
