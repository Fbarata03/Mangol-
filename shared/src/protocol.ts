import type { CharacterLook } from './character.ts';
import type { Profile } from './profile.ts';

/**
 * Network protocol (JSON over WebSocket). Hot-path messages (state/snapshots) use compact
 * arrays with quantised numbers to save bandwidth: positions in decimetres, angles in
 * centiradians. A binary encoding can replace this later without changing game code.
 */
export const PROTOCOL_VERSION = 1;

/** [x, y, z, yaw, speed, anim, vehicleKindIndex (-1 = on foot), vehicleColor, vehicleDamage, vehicleHeading] */
export type WireState = [number, number, number, number, number, number, number, number, number, number];

export const q = (v: number, s = 10) => Math.round(v * s);
export const dq = (v: number, s = 10) => v / s;

export type ClientMsg =
  | { t: 'hello'; token: string; v: number }
  | { t: 'state'; s: WireState }
  | { t: 'chat'; ch: 'g' | 'p'; m: string }
  | { t: 'mission'; id: string; secs: number }
  | { t: 'rtc'; to: number; data: unknown }
  | { t: 'voice'; on: boolean }
  | { t: 'buy'; item: string }
  | { t: 'use'; item: string }
  | { t: 'act'; place: string; action: string; args?: { amount?: number; look?: unknown } }
  | { t: 'job'; job: string }
  | { t: 'sact'; id: string; action: string; args?: { look?: unknown } }
  | { t: 'needs'; h: number; e: number; y: number }
  | { t: 'ping'; c: number };

export interface PlayerInfo { id: number; name: string; look: CharacterLook }

export type ServerMsg =
  | { t: 'welcome'; id: number; instance: string; profile: Profile; tick: number; serverTime: number }
  | { t: 'snap'; st: number; p: [number, ...WireState][]; gone: number[] }
  | { t: 'info'; p: PlayerInfo }
  | { t: 'chat'; from: number; name: string; ch: 'g' | 'p' | 's'; m: string }
  | { t: 'reward'; id: string; amount: number; money: number }
  | { t: 'inventory'; inv: Record<string, number>; money: number; msg?: string }
  | { t: 'actResult'; ok: boolean; msg: string; effect?: import('./economy.ts').ActionEffect; streetEffect?: import('./street.ts').StreetEffect; profile: Profile }
  | { t: 'correct'; x: number; y: number; z: number }
  | { t: 'roster'; players: { id: number; name: string }[]; instance: string; capacity: number }
  | { t: 'rtc'; from: number; data: unknown }
  | { t: 'voice-peers'; ids: number[] }
  | { t: 'error'; code: string; msg: string }
  | { t: 'pong'; c: number; st: number };

export const CHAT_MAX = 200;
export const PROXIMITY_CHAT_RADIUS = 60;
export const VOICE_RADIUS = 45;
