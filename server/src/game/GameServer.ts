import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import {
  CHAT_MAX, filterChat, DISCOVERY_REWARD, FOODS, STORY_NPCS, ACTION_RANGE, FORCED_ACTIONS, jobById, performAction, placeById, generateStreetObjects, performStreetAction, STREET_COOLDOWN, STREET_RANGE, LUANDA, MOVE, PROTOCOL_VERSION, PROXIMITY_CHAT_RADIUS, VEHICLES, VEHICLE_KINDS, VOICE_RADIUS,
  dq, missionById, originById, type ClientMsg, type Profile, type ServerMsg, type WireState,
} from '@mangole/shared';
import type { Auth } from '../auth/Auth.ts';
import type { Storage } from '../storage/Storage.ts';
import { config } from '../config.ts';

interface Player {
  id: number;
  userId: number;
  ws: WebSocket;
  profile: Profile;
  instance: Instance;
  state: WireState | null;
  lastStateAt: number;
  x: number; z: number;
  known: Set<number>;            // players this client has received 'info' for
  msgBudget: number;             // token bucket for flood protection
  lastMsg: number;
  lastChat: number;
  chatFlags: number[];           // times of recent filtered messages (auto-mute)
  mutedUntil: number;
  voice: boolean;
  lastReward: Map<string, number>;
  violations: number;
  lastJobAt: number;
  lastJobPos: { x: number; z: number } | null;
  lastForced: number;
  streetCd: Map<string, number>;
}

const send = (ws: WebSocket, m: ServerMsg) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };

/** A shared world session. Several instances run in one process (and later across machines). */
class Instance {
  players = new Map<number, Player>();
  constructor(readonly name: string) {}
  get full() { return this.players.size >= config.maxPlayersPerInstance; }
}

/**
 * Game server. Clients simulate their own movement for responsiveness; the server validates
 * every state (shape, bounds, speed, rate) and owns everything that matters for the economy
 * (money, mission rewards, persistence). Snapshots are filtered per client by distance (area of
 * interest) so bandwidth per client depends on who is nearby, not on the total population.
 */
export class GameServer {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  private instances: Instance[] = [];
  private byUser = new Map<number, Player>();
  private nextId = 1;
  private tickTimer: NodeJS.Timeout;
  stats = { tickMs: 0, sentBytes: 0, recvMsgs: 0 };

  constructor(private auth: Auth, private storage: Storage) {
    this.wss.on('connection', ws => this.onConnection(ws));
    const snapEvery = Math.max(1, Math.round(config.tickRate / config.snapshotRate));
    let tick = 0;
    this.tickTimer = setInterval(() => {
      const t0 = performance.now();
      tick++;
      if (tick % snapEvery === 0) for (const inst of this.instances) this.snapshot(inst);
      if (tick % (config.tickRate * 30) === 0) void this.persistAll();
      this.stats.tickMs = performance.now() - t0;
    }, 1000 / config.tickRate);
  }

  get playerCount() { let n = 0; for (const i of this.instances) n += i.players.size; return n; }
  get capacity() { return config.maxPlayersPerInstance * config.maxInstances; }
  get instanceSummary() { return this.instances.map(i => ({ name: i.name, players: i.players.size })); }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const origin = req.headers.origin ?? '';
    if (config.allowedOrigins.length && !config.allowedOrigins.includes(origin)) { socket.destroy(); return; }
    this.wss.handleUpgrade(req, socket, head, ws => this.wss.emit('connection', ws, req));
  }

  private pickInstance(): Instance | null {
    let inst = this.instances.find(i => !i.full);
    if (!inst && this.instances.length < config.maxInstances) {
      inst = new Instance(`${LUANDA.id}-${this.instances.length + 1}`);
      this.instances.push(inst);
    }
    return inst ?? null;
  }

  private onConnection(ws: WebSocket) {
    let player: Player | null = null;
    let joining = false;
    const helloTimeout = setTimeout(() => { if (!player) ws.close(4001, 'hello timeout'); }, 5000);

    ws.on('message', async raw => {
      this.stats.recvMsgs++;
      let msg: ClientMsg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (!player) {
        if (msg.t !== 'hello' || joining) return;
        joining = true;
        clearTimeout(helloTimeout);
        player = await this.join(ws, msg.token, msg.v);
        return;
      }
      // Token bucket: ~40 msgs/s sustained, burst of 80.
      const now = Date.now();
      player.msgBudget = Math.min(80, player.msgBudget + (now - player.lastMsg) * 0.04);
      player.lastMsg = now;
      if (--player.msgBudget < 0) { this.violation(player, 'flood'); return; }
      this.onMessage(player, msg);
    });
    ws.on('close', () => { clearTimeout(helloTimeout); if (player) void this.leave(player); });
    ws.on('error', () => ws.terminate());
  }

  private async join(ws: WebSocket, token: string, v: number): Promise<Player | null> {
    const s = this.auth.check(token);
    if (!s) { send(ws, { t: 'error', code: 'AUTH', msg: 'Sessão inválida. Faz login outra vez.' }); ws.close(4003); return null; }
    if (v !== PROTOCOL_VERSION) { send(ws, { t: 'error', code: 'VERSION', msg: 'Versão do jogo desatualizada. Recarrega a página.' }); ws.close(4004); return null; }
    const profile = await this.storage.getProfile(s.userId);
    if (!profile) { send(ws, { t: 'error', code: 'NO_CHARACTER', msg: 'Cria a tua personagem primeiro.' }); ws.close(4005); return null; }
    // One connection per account: the newest one wins.
    const old = this.byUser.get(s.userId);
    if (old) { send(old.ws, { t: 'error', code: 'DUPLICATE', msg: 'Entraste noutro lado.' }); old.ws.close(4006); await this.leave(old); }
    const inst = this.pickInstance();
    if (!inst) { send(ws, { t: 'error', code: 'FULL', msg: 'Todos os servidores estão cheios. Tenta mais tarde.' }); ws.close(4007); return null; }

    const spawn = profile.position ?? originById(profile.origin).spawn;
    const p: Player = {
      id: this.nextId++, userId: s.userId, ws, profile, instance: inst, state: null, lastStateAt: 0,
      x: spawn.x, z: spawn.z, known: new Set(), msgBudget: 80, lastMsg: Date.now(), lastChat: 0, chatFlags: [], mutedUntil: 0, voice: false,
      lastReward: new Map(), violations: 0, lastJobAt: 0, lastJobPos: null, lastForced: 0, streetCd: new Map(),
    };
    inst.players.set(p.id, p);
    this.byUser.set(s.userId, p);
    send(ws, { t: 'welcome', id: p.id, instance: inst.name, profile, tick: config.snapshotRate, serverTime: Date.now() });
    this.broadcastRoster(inst);
    this.system(inst, `${profile.name} entrou na banda.`);
    return p;
  }

  private async leave(p: Player) {
    if (!p.instance.players.has(p.id)) return;
    p.instance.players.delete(p.id);
    if (this.byUser.get(p.userId) === p) this.byUser.delete(p.userId);
    p.profile.position = { x: p.x, z: p.z };
    await this.storage.saveProfile(p.userId, p.profile).catch(e => console.error('[save]', e));
    this.broadcastRoster(p.instance);
    this.system(p.instance, `${p.profile.name} saiu.`);
  }

  private violation(p: Player, why: string) {
    p.violations++;
    if (p.violations > 50) { console.warn(`[kick] ${p.profile.name}: ${why}`); p.ws.close(4008, 'violations'); }
  }

  private onMessage(p: Player, msg: ClientMsg) {
    switch (msg.t) {
      case 'state': return this.onState(p, msg.s);
      case 'chat': return this.onChat(p, msg.ch, msg.m);
      case 'mission': return void this.onMission(p, msg.id, msg.secs);
      case 'rtc': return this.onRtc(p, msg.to, msg.data);
      case 'voice': p.voice = !!msg.on; return;
      case 'buy': return void this.onBuy(p, msg.item);
      case 'use': return void this.onUse(p, msg.item);
      case 'act': return void this.onAct(p, msg.place, msg.action, msg.args ?? {});
      case 'job': return void this.onJob(p, msg.job);
      case 'sact': return void this.onStreet(p, msg.id, msg.action, msg.args ?? {});
      case 'needs': p.profile.needs = { ...p.profile.needs, hunger: Math.max(0, Math.min(100, Number(msg.h) || 0)), energy: Math.max(0, Math.min(100, Number(msg.e) || 0)), hygiene: Math.max(0, Math.min(100, Number(msg.y) || 0)) }; return;
      case 'ping': return send(p.ws, { t: 'pong', c: msg.c, st: Date.now() });
    }
  }

  /** Validate a client state: well-formed, inside the map, and not faster than physically possible. */
  private onState(p: Player, s: WireState) {
    if (!Array.isArray(s) || s.length !== 10 || !s.every(n => typeof n === 'number' && Number.isFinite(n))) return this.violation(p, 'bad state');
    const now = Date.now();
    const x = dq(s[0]), z = dq(s[2]);
    const b = LUANDA.bounds;
    if (x < b.x0 - 5 || x > b.x1 + 5 || z < b.z0 - 5 || z > b.z1 + 5) return this.violation(p, 'out of bounds');
    const kindIdx = s[6];
    if (!Number.isInteger(kindIdx) || kindIdx < -1 || kindIdx >= VEHICLE_KINDS.length) return this.violation(p, 'bad vehicle');
    const maxSpeed = kindIdx >= 0 ? VEHICLES[VEHICLE_KINDS[kindIdx]].maxSpeed * 1.35 : Math.max(MOVE.run * 1.5, 12);
    if (p.state) {
      const dt = Math.max(0.05, (now - p.lastStateAt) / 1000);
      if (Math.hypot(x - p.x, z - p.z) > maxSpeed * dt + 6) {
        // Too fast: reject and pull the client back to its last valid position.
        send(p.ws, { t: 'correct', x: p.x, y: dq(p.state[1]), z: p.z });
        return this.violation(p, 'speed');
      }
    }
    p.state = s;
    p.lastStateAt = now;
    p.x = x; p.z = z;
  }

  private onChat(p: Player, ch: 'g' | 'p', raw: string) {
    if (typeof raw !== 'string') return;
    const m = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, CHAT_MAX);
    if (!m) return;
    const now = Date.now();
    if (now - p.lastChat < 700) return;
    p.lastChat = now;
    const sys = (text: string) => send(p.ws, { t: 'chat', from: 0, name: 'Servidor', ch: 's', m: text });
    if (now < p.mutedUntil) return sys(`Estás silenciado por mais ${Math.ceil((p.mutedUntil - now) / 60000)} min.`);
    // Personal data never leaves the server; insults are masked; 3 filtered messages in a minute = 5 min mute.
    const f = filterChat(m);
    if (f.contact) sys('Por segurança, não partilhes números, emails nem links no chat.');
    if (f.contact || f.insult) {
      p.chatFlags = [...p.chatFlags.filter(t => now - t < 60_000), now];
      if (p.chatFlags.length >= 3) { p.mutedUntil = now + 5 * 60_000; p.chatFlags = []; sys('Foste silenciado 5 minutos. Respeita a banda.'); }
    }
    const out: ServerMsg = { t: 'chat', from: p.id, name: p.profile.name, ch: ch === 'p' ? 'p' : 'g', m: f.text };
    for (const o of p.instance.players.values()) {
      if (ch === 'p' && Math.hypot(o.x - p.x, o.z - p.z) > PROXIMITY_CHAT_RADIUS) continue;
      send(o.ws, out);
    }
  }

  /** WebRTC signalling relay — only between players close enough to hear each other. */
  private onRtc(p: Player, to: number, data: unknown) {
    const o = p.instance.players.get(Number(to));
    if (!o || !p.voice || !o.voice) return;
    if (Math.hypot(o.x - p.x, o.z - p.z) > VOICE_RADIUS * 1.5) return;
    if (JSON.stringify(data ?? null).length > 12_000) return;
    send(o.ws, { t: 'rtc', from: p.id, data });
  }

  /** Server-authoritative rewards: the client only *claims*; the server checks and pays. */
  private async onMission(p: Player, id: string, secs: number) {
    if (typeof id !== 'string') return;
    const prof = p.profile;
    let amount = 0;
    if (id.startsWith('disc:')) {
      const lm = LUANDA.landmarks.find(l => `disc:${l.id}` === id);
      if (!lm || prof.completedMissions.includes(id) || Math.hypot(p.x - lm.x, p.z - lm.z) > 45) return this.violation(p, 'bad discovery');
      amount = DISCOVERY_REWARD;
    } else {
      const m = missionById(id);
      if (!m) return this.violation(p, 'unknown mission');
      if (!m.requires.every(r => prof.completedMissions.includes(r))) return this.violation(p, 'mission locked');
      if (!m.repeatable && prof.completedMissions.includes(id)) return;
      if (m.repeatable && Date.now() - (p.lastReward.get(id) ?? 0) < 60_000) return this.violation(p, 'mission cooldown');
      if (!(Number(secs) >= m.minSeconds)) return this.violation(p, 'mission too fast');
      if (Math.hypot(p.x - m.end.x, p.z - m.end.z) > 60) return this.violation(p, 'mission far from end');
      amount = m.reward;
      p.lastReward.set(id, Date.now());
      prof.stats.missionsDone++;
    }
    if (!prof.completedMissions.includes(id)) prof.completedMissions.push(id);
    prof.money += amount;
    await this.storage.saveProfile(p.userId, prof);
    send(p.ws, { t: 'reward', id, amount, money: prof.money });
  }

  /** Economy: the server owns money and inventory. Buying requires standing near a vendor. */
  private async onBuy(p: Player, item: string) {
    const f = FOODS.find(x => x.id === item);
    if (!f) return this.violation(p, 'bad item');
    const nearVendor = STORY_NPCS.some(n => (n.id === 'esperanca' || n.id === 'lurdes') && Math.hypot(n.x - p.x, n.z - p.z) < 12);
    if (!nearVendor) return send(p.ws, { t: 'inventory', inv: p.profile.inventory, money: p.profile.money, msg: 'Tens de estar perto de uma vendedora.' });
    if (p.profile.money < f.price) return send(p.ws, { t: 'inventory', inv: p.profile.inventory, money: p.profile.money, msg: 'Não tens kumbu suficiente.' });
    if ((p.profile.inventory[item] ?? 0) >= 99) return;
    p.profile.money -= f.price;
    p.profile.inventory[item] = (p.profile.inventory[item] ?? 0) + 1;
    await this.storage.saveProfile(p.userId, p.profile);
    send(p.ws, { t: 'inventory', inv: p.profile.inventory, money: p.profile.money, msg: `Compraste ${f.name} (Kz ${f.price})` });
  }

  private async onUse(p: Player, item: string) {
    const n = p.profile.inventory[item] ?? 0;
    if (n <= 0) return;
    if (n === 1) delete p.profile.inventory[item]; else p.profile.inventory[item] = n - 1;
    await this.storage.saveProfile(p.userId, p.profile);
    send(p.ws, { t: 'inventory', inv: p.profile.inventory, money: p.profile.money });
  }

  /** Everyday-life actions (bank, houses, dealer, fuel, hospital, police…) validated here. */
  private async onAct(p: Player, placeId: string, action: string, args: { amount?: number; look?: unknown }) {
    if (typeof placeId !== 'string' || typeof action !== 'string') return this.violation(p, 'bad act');
    const place = placeById(placeId);
    if (!place) return this.violation(p, 'unknown place');
    const forced = FORCED_ACTIONS.has(`${placeId}:${action}`);
    if (forced) {
      if (Date.now() - p.lastForced < 15_000) return;
      p.lastForced = Date.now();
    } else if (Math.hypot(place.x - p.x, place.z - p.z) > ACTION_RANGE) {
      return send(p.ws, { t: 'actResult', ok: false, msg: 'Estás longe demais.', profile: p.profile });
    }
    const r = performAction(p.profile, placeId, action, args, Date.now());
    if (r.ok) await this.storage.saveProfile(p.userId, p.profile);
    send(p.ws, { t: 'actResult', ok: r.ok, msg: r.msg, effect: r.effect, profile: p.profile });
  }

  private street = new Map(generateStreetObjects(LUANDA).map(o => [o.id, o]));

  /** Street vendors & objects: distance-checked, cooldowns, server-side dice for games/fishing. */
  private async onStreet(p: Player, id: string, action: string, args: { look?: unknown }) {
    const o = typeof id === 'string' ? this.street.get(id) : undefined;
    if (!o || typeof action !== 'string') return this.violation(p, 'bad street act');
    if (Math.hypot(o.x - p.x, o.z - p.z) > STREET_RANGE + 4) return send(p.ws, { t: 'actResult', ok: false, msg: 'Estás longe demais.', profile: p.profile });
    const cd = STREET_COOLDOWN[action];
    if (cd) {
      const last = p.streetCd.get(action) ?? 0;
      if (Date.now() - last < cd * 1000) return send(p.ws, { t: 'actResult', ok: false, msg: 'Espera um bocadinho.', profile: p.profile });
      p.streetCd.set(action, Date.now());
    }
    const r = performStreetAction(p.profile, o, action, args, Math.random);
    if (r.ok) await this.storage.saveProfile(p.userId, p.profile);
    send(p.ws, { t: 'actResult', ok: r.ok, msg: r.msg, streetEffect: r.streetEffect, profile: p.profile });
  }

  /** Shift-job pay: rate-limited and requires real movement between tasks. */
  private async onJob(p: Player, jobId: string) {
    const j = typeof jobId === 'string' ? jobById(jobId) : undefined;
    if (!j) return this.violation(p, 'bad job');
    const now = Date.now();
    if (now - p.lastJobAt < j.minInterval * 1000) return this.violation(p, 'job too fast');
    if (j.minMove > 0 && p.lastJobPos && Math.hypot(p.x - p.lastJobPos.x, p.z - p.lastJobPos.z) < j.minMove) return this.violation(p, 'job no movement');
    if (j.id === 'seguranca') {
      const post = placeById('atm_mutamba')!;
      if (Math.hypot(p.x - post.x, p.z - post.z) > 20) return this.violation(p, 'guard away from post');
    }
    p.lastJobAt = now;
    p.lastJobPos = { x: p.x, z: p.z };
    p.profile.money += j.pay;
    await this.storage.saveProfile(p.userId, p.profile);
    send(p.ws, { t: 'actResult', ok: true, msg: `+Kz ${j.pay} (${j.name})`, profile: p.profile });
  }

  /** Per-client snapshot of nearby players (AOI) with quantised compact state arrays. */
  private snapshot(inst: Instance) {
    const list = [...inst.players.values()].filter(p => p.state);
    const r2 = config.aoiRadius ** 2;
    const st = Date.now();
    for (const me of inst.players.values()) {
      const rows: [number, ...WireState][] = [];
      const seen = new Set<number>();
      for (const o of list) {
        if (o === me || (o.x - me.x) ** 2 + (o.z - me.z) ** 2 > r2) continue;
        seen.add(o.id);
        if (!me.known.has(o.id)) {
          me.known.add(o.id);
          send(me.ws, { t: 'info', p: { id: o.id, name: o.profile.name, look: o.profile.look } });
        }
        rows.push([o.id, ...o.state!]);
      }
      const gone: number[] = [];
      for (const id of me.known) if (!seen.has(id)) { gone.push(id); me.known.delete(id); }
      if (rows.length || gone.length) {
        const payload = JSON.stringify({ t: 'snap', st, p: rows, gone } satisfies ServerMsg);
        this.stats.sentBytes += payload.length;
        if (me.ws.readyState === WebSocket.OPEN) me.ws.send(payload);
      }
      // Voice: tell the client who is in hearing range so it can open/close peer connections.
      if (me.voice) send(me.ws, { t: 'voice-peers', ids: list.filter(o => o !== me && o.voice && Math.hypot(o.x - me.x, o.z - me.z) < VOICE_RADIUS).map(o => o.id) });
    }
  }

  private broadcastRoster(inst: Instance) {
    const players = [...inst.players.values()].map(p => ({ id: p.id, name: p.profile.name }));
    for (const p of inst.players.values()) send(p.ws, { t: 'roster', players, instance: inst.name, capacity: config.maxPlayersPerInstance });
  }

  private system(inst: Instance, m: string) {
    for (const p of inst.players.values()) send(p.ws, { t: 'chat', from: 0, name: 'Servidor', ch: 's', m });
  }

  async persistAll() {
    for (const inst of this.instances) for (const p of inst.players.values()) {
      p.profile.position = { x: p.x, z: p.z };
      await this.storage.saveProfile(p.userId, p.profile).catch(e => console.error('[save]', e));
    }
  }

  async close() {
    clearInterval(this.tickTimer);
    await this.persistAll();
    for (const c of this.wss.clients) c.close(1001, 'server shutdown');
    this.wss.close();
  }
}
