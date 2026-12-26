import * as THREE from 'three';
import { VEHICLE_KINDS, dq, q, type PlayerInfo, type ServerMsg, type WireState } from '@mangole/shared';
import { CharacterModel, ANIM_IDS } from '../player/CharacterModel.ts';
import { Vehicle } from '../vehicles/Vehicle.ts';
import type { Game } from '../core/Game.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { NetClient } from './NetClient.ts';
import { makeLabel } from '../missions/Markers.ts';

interface Sample { t: number; s: WireState }
interface Remote {
  info: PlayerInfo;
  model: CharacterModel;
  label: THREE.Sprite;
  buf: Sample[];
  vehicle: Vehicle | null;
  vehKey: string;
  pos: THREE.Vector3;
}

const INTERP_DELAY = 120; // ms behind the newest snapshot: smooth even with jitter

/**
 * Other players: receives AOI snapshots, buffers them and renders each remote player
 * interpolated ~120 ms in the past (characters and the vehicles they drive). Also sends the
 * local player's state at the server snapshot rate, only when it changed.
 */
export class RemotePlayers {
  private remotes = new Map<number, Remote>();
  private infos = new Map<number, PlayerInfo>();
  private sendAcc = 0;
  private last = '';
  private clockOffset = 0; // serverTime - localTime

  constructor(private game: Game, private vm: VehicleManager, private net: NetClient) {
    net.events.on('welcome', (m: Extract<ServerMsg, { t: 'welcome' }>) => { this.clockOffset = m.serverTime - Date.now(); });
    net.events.on('info', (m: Extract<ServerMsg, { t: 'info' }>) => this.infos.set(m.p.id, m.p));
    net.events.on('snap', (m: Extract<ServerMsg, { t: 'snap' }>) => this.onSnap(m));
    net.events.on('correct', (m: Extract<ServerMsg, { t: 'correct' }>) => {
      const v = vm.driving;
      if (v) { v.place(m.x, m.z, v.heading, game.world); } else game.player.teleport(m.x, m.z, game.world);
      game.hud.toast('Posição corrigida pelo servidor', 'bad');
    });
  }

  get count() { return this.remotes.size; }
  positionOf(id: number) { return this.remotes.get(id)?.pos; }

  private onSnap(m: Extract<ServerMsg, { t: 'snap' }>) {
    for (const id of m.gone) this.remove(id);
    for (const row of m.p) {
      const [id, ...s] = row;
      let r = this.remotes.get(id);
      if (!r) {
        const info = this.infos.get(id);
        if (!info) continue; // wait for the 'info' message
        const model = new CharacterModel(info.look, false);
        const label = makeLabel(info.name, '', '#ffffff');
        label.position.y = 2.3;
        model.root.add(label);
        this.game.scene.add(model.root);
        r = { info, model, label, buf: [], vehicle: null, vehKey: '', pos: new THREE.Vector3(dq(s[0]), dq(s[1]), dq(s[2])) };
        this.remotes.set(id, r);
      }
      r.buf.push({ t: m.st, s: s as WireState });
      if (r.buf.length > 20) r.buf.shift();
    }
  }

  private remove(id: number) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.game.scene.remove(r.model.root);
    if (r.vehicle) this.vm.remove(r.vehicle);
    this.remotes.delete(id);
  }

  clear() { for (const id of [...this.remotes.keys()]) this.remove(id); this.infos.clear(); }

  update(dt: number) {
    if (this.net.status !== 'online') return;
    this.sendState(dt);
    const renderT = Date.now() + this.clockOffset - INTERP_DELAY;
    for (const r of this.remotes.values()) {
      const b = r.buf;
      if (!b.length) continue;
      // Find the two samples around renderT and interpolate.
      let a = b[0], c = b[b.length - 1];
      for (let i = 0; i < b.length - 1; i++) if (b[i].t <= renderT && b[i + 1].t >= renderT) { a = b[i]; c = b[i + 1]; break; }
      const k = c.t === a.t ? 1 : Math.min(1, Math.max(0, (renderT - a.t) / (c.t - a.t)));
      const L = (i: number) => dq(a.s[i]) + (dq(c.s[i]) - dq(a.s[i])) * k;
      const La = (i: number) => { const x = a.s[i] / 100, y = c.s[i] / 100; let d = y - x; d = Math.atan2(Math.sin(d), Math.cos(d)); return x + d * k; };
      r.pos.set(L(0), L(1), L(2));
      const s = c.s;
      const kind = s[6] >= 0 ? VEHICLE_KINDS[s[6]] : null;
      const key = kind ? `${kind}:${s[7]}` : '';
      if (key !== r.vehKey) {
        if (r.vehicle) { this.vm.remove(r.vehicle); r.vehicle = null; }
        if (kind) {
          r.vehicle = this.vm.spawn(kind, r.pos.x, r.pos.z, La(9), s[7]);
          r.vehicle.driver = 'remote';
          r.vehicle.parts.body.add(r.model.root);
          r.model.root.position.copy(r.vehicle.parts.seat);
          r.model.root.rotation.set(0, 0, 0);
        } else {
          this.game.scene.add(r.model.root);
        }
        r.vehKey = key;
      }
      r.model.state = ANIM_IDS[s[5]] ?? 'idle';
      r.model.root.visible = r.model.state !== 'inside'; // player is inside a house
      r.model.animate(dt, dq(s[4]));
      if (r.vehicle) {
        r.vehicle.driveKinematic(r.pos.x, r.pos.z, La(9), dt, this.game.world, this.game.env.night);
        if (Math.abs(r.vehicle.damage - s[8]) > 1) { r.vehicle.damage = 0; r.vehicle.addDamage(s[8]); }
      } else {
        r.model.root.position.copy(r.pos);
        r.model.root.rotation.y = La(3);
      }
    }
  }

  private sendState(dt: number) {
    this.sendAcc += dt;
    if (this.sendAcc < 0.1) return;
    this.sendAcc = 0;
    const p = this.game.player, v = this.vm.driving;
    // Inside a house we report the front door (keeps server distance checks meaningful).
    const pos = this.game.interiorDoor ?? (v ? v.pos : p.pos);
    const anim = this.game.interiorDoor ? ANIM_IDS.indexOf('inside') : Math.max(0, ANIM_IDS.indexOf(p.model.state));
    const s: WireState = [
      q(pos.x), q(pos.y), q(pos.z), q(p.yaw, 100), q(v ? v.speed : p.speed), anim,
      v ? VEHICLE_KINDS.indexOf(v.kind) : -1, v ? v.colorIndex : 0, v ? Math.round(v.damage) : 0, q(v ? v.heading : 0, 100),
    ];
    const key = s.join(',');
    if (key === this.last) return; // nothing changed: save bandwidth
    this.last = key;
    this.net.send({ t: 'state', s });
  }
}
