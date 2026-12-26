import type { Profile } from '@mangole/shared';

export interface UserRecord {
  id: number;
  username: string;
  passwordHash: string;
  createdAt: number;
}

/** Persistence boundary. Implementations: FileStorage (default, zero setup) and PostgresStorage. */
export interface Storage {
  readonly kind: string;
  init(): Promise<void>;
  findUser(username: string): Promise<UserRecord | null>;
  createUser(username: string, passwordHash: string): Promise<UserRecord>;
  getProfile(userId: number): Promise<Profile | null>;
  saveProfile(userId: number, profile: Profile): Promise<void>;
  countUsers(): Promise<number>;
  close(): Promise<void>;
}
