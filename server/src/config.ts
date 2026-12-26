import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

/** All runtime configuration comes from environment variables (see .env.example). */
export const config = {
  port: num(process.env.PORT, 3001),
  host: process.env.HOST ?? '0.0.0.0',
  /** If set, PostgreSQL is used for accounts/profiles; otherwise a local JSON file. */
  databaseUrl: process.env.DATABASE_URL ?? '',
  dataDir: process.env.DATA_DIR ?? path.resolve(here, '../data'),
  /**
   * Players per world instance. This is a conservative default, NOT a measured limit —
   * run `npm run loadtest` on your hardware before raising it.
   */
  maxPlayersPerInstance: num(process.env.MAX_PLAYERS_PER_INSTANCE, 64),
  maxInstances: num(process.env.MAX_INSTANCES, 8),
  tickRate: num(process.env.TICK_RATE, 20),
  snapshotRate: num(process.env.SNAPSHOT_RATE, 10),
  aoiRadius: num(process.env.AOI_RADIUS, 250),
  sessionTtlHours: num(process.env.SESSION_TTL_HOURS, 72),
  region: process.env.REGION ?? 'local',
  /** Allowed browser origins for the WebSocket (comma separated). Empty = any (dev only). */
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
};
