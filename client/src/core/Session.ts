import { sanitizeProfile, type Profile } from '@mangole/shared';
import { Events } from './Events.ts';

const KEY = 'mangole.profile.offline';

/**
 * The current player's persistent state. Offline it lives in localStorage; online the server is
 * authoritative for money and missions and this object mirrors what the server says.
 */
export class Session {
  profile: Profile | null = null;
  online = false;
  token: string | null = null;
  readonly events = new Events();

  static loadOffline(): Profile | null {
    try { return sanitizeProfile(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return null; }
  }

  start(p: Profile, online = false, token: string | null = null) {
    this.profile = p;
    this.online = online;
    this.token = token;
    this.events.emit('change', p);
  }

  save() {
    if (!this.profile || this.online) return;
    try { localStorage.setItem(KEY, JSON.stringify(this.profile)); } catch { /* storage full or blocked */ }
  }

  static clearOffline() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

  /** Offline only: the local client is the authority. Online money comes from the server. */
  addMoney(kz: number) {
    if (!this.profile) return;
    this.profile.money = Math.max(0, this.profile.money + kz);
    this.events.emit('money', this.profile.money);
  }
  setMoney(kz: number) {
    if (!this.profile) return;
    this.profile.money = kz;
    this.events.emit('money', kz);
  }
  addItem(id: string, n = 1) {
    if (!this.profile) return;
    const inv = this.profile.inventory;
    inv[id] = Math.max(0, (inv[id] ?? 0) + n);
    if (inv[id] === 0) delete inv[id];
    this.events.emit('inventory', inv);
  }
}
