import { DEFAULT_LOOK, sanitizeLook, type CharacterLook } from './character.ts';
import { VEHICLE_KINDS, type VehicleKind } from './vehicles.ts';

/** Persistent player data. Stored in localStorage offline, PostgreSQL/file store online. */
export interface Profile {
  name: string;
  look: CharacterLook;
  origin: string;
  /** Cash in the pocket (partly lost if you are arrested or end up in hospital). */
  money: number;
  /** Money in the bank (safe). */
  bank: number;
  inventory: Record<string, number>;
  completedMissions: string[];
  stats: { distanceWalked: number; distanceDriven: number; missionsDone: number; playSeconds: number; shifts: number; arrests: number; fitness: number };
  /** Houses owned (place ids) and rentals (place id → expiry, epoch ms). */
  houses: string[];
  rentals: Record<string, number>;
  vehicles: VehicleKind[];
  needs: { hunger: number; energy: number; hygiene: number };
  position?: { x: number; z: number };
  createdAt: number;
}

export function newProfile(name: string, look: CharacterLook, origin: string, money: number): Profile {
  return {
    name, look, origin, money, bank: 0,
    inventory: { banana: 2, kissangua: 1 },
    completedMissions: [],
    stats: { distanceWalked: 0, distanceDriven: 0, missionsDone: 0, playSeconds: 0, shifts: 0, arrests: 0, fitness: 10 },
    houses: [], rentals: {}, vehicles: [],
    needs: { hunger: 85, energy: 90, hygiene: 90 },
    createdAt: Date.now(),
  };
}

export const NAME_RE = /^[\p{L}][\p{L}\p{N} _'.-]{1,19}$/u;
export function sanitizeName(s: unknown): string | null {
  const n = String(s ?? '').trim().replace(/\s+/g, ' ');
  return NAME_RE.test(n) ? n : null;
}

const int = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
const pct = (v: unknown, d: number) => (v !== undefined && v !== null && Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Number(v))) : d);
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[a-z0-9_:]{1,40}$/.test(x)) : []);

/** Validate a profile coming from storage or the network (also upgrades old saves). */
export function sanitizeProfile(p: unknown): Profile | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, any>;
  const name = sanitizeName(o.name);
  if (!name) return null;
  const inv: Record<string, number> = {};
  if (o.inventory && typeof o.inventory === 'object') for (const [k, v] of Object.entries(o.inventory)) if (/^[a-z_]{1,24}$/.test(k) && Number.isInteger(v) && (v as number) > 0) inv[k] = Math.min(99, v as number);
  const rentals: Record<string, number> = {};
  if (o.rentals && typeof o.rentals === 'object') for (const [k, v] of Object.entries(o.rentals)) if (/^[a-z0-9_]{1,40}$/.test(k) && Number.isFinite(v)) rentals[k] = Number(v);
  return {
    name, look: sanitizeLook(o.look ?? DEFAULT_LOOK), origin: String(o.origin ?? 'baixa').slice(0, 16),
    money: int(o.money), bank: int(o.bank), inventory: inv,
    completedMissions: ids(o.completedMissions).slice(0, 500),
    stats: {
      distanceWalked: +o.stats?.distanceWalked || 0, distanceDriven: +o.stats?.distanceDriven || 0, missionsDone: int(o.stats?.missionsDone),
      playSeconds: +o.stats?.playSeconds || 0, shifts: int(o.stats?.shifts), arrests: int(o.stats?.arrests), fitness: Math.min(100, o.stats?.fitness === undefined ? 10 : int(o.stats?.fitness)),
    },
    houses: ids(o.houses).slice(0, 20), rentals,
    vehicles: (Array.isArray(o.vehicles) ? o.vehicles : []).filter((k: unknown): k is VehicleKind => VEHICLE_KINDS.includes(k as VehicleKind)).slice(0, 20),
    needs: { hunger: pct(o.needs?.hunger, 85), energy: pct(o.needs?.energy, 90), hygiene: pct(o.needs?.hygiene, 90) },
    position: o.position && Number.isFinite(o.position.x) && Number.isFinite(o.position.z) ? { x: +o.position.x, z: +o.position.z } : undefined,
    createdAt: Number(o.createdAt) || Date.now(),
  };
}
