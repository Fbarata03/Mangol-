import * as THREE from 'three';
import {
  ANNOYED, GREETINGS, SCARED, SMALL_TALK, VENDOR_CALLS, CLOTH_COLORS, SKIN_TONES,
  hasTrafficLight, lightState, pick, randomLook, rng, type RoadNode,
} from '@mangole/shared';
import { CharacterModel } from '../player/CharacterModel.ts';
import type { Game } from '../core/Game.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import { lightClock } from './Traffic.ts';

type PedMode = 'walk' | 'wait' | 'talk' | 'flee' | 'down';
interface Corner { node: number; sx: number; sz: number }
interface Ped {
  model: CharacterModel;
  lod: THREE.Group;
  pos: THREE.Vector3;
  yaw: number;
  from: Corner; to: Corner;
  crossing: boolean;
  t: number; len: number;
  speed: number;
  mode: PedMode;
  timer: number;
  threat: THREE.Vector3;
  vendor: boolean;
  speechCd: number;
}

const LOD_DIST = 32;

/**
 * Pedestrians walk a corner-to-corner sidewalk graph derived from the road network, wait for
 * the lights before crossing, dodge cars, fall when hit, flee from danger and chat (key E).
 */
export class Pedestrians {
  private peds: Ped[] = [];
  private rand = rng(31337);
  target = 40;
  private neighbours = new Map<number, { E?: number; W?: number; N?: number; S?: number }>();
  private offsets = new Map<number, { ox: number; oz: number }>();
  private lodGeo = new THREE.BoxGeometry(0.45, 1.7, 0.3).translate(0, 0.85, 0);
  private lodMats = new Map<number, THREE.MeshLambertMaterial>();
  private talkTarget: Ped | null = null;

  constructor(private game: Game, private vm: VehicleManager) {
    const g = game.world.graph;
    for (const n of g.nodes) {
      const nb: { E?: number; W?: number; N?: number; S?: number } = {};
      let hwV = 0, hwH = 0;
      for (const id of n.edges) {
        const e = g.edges[id];
        const o = g.nodes[e.a === n.id ? e.b : e.a];
        if (o.x > n.x) nb.E = o.id; else if (o.x < n.x) nb.W = o.id;
        else if (o.z > n.z) nb.S = o.id; else nb.N = o.id;
        if (e.road.ax === e.road.bx) hwV = Math.max(hwV, e.road.width / 2); else hwH = Math.max(hwH, e.road.width / 2);
      }
      this.neighbours.set(n.id, nb);
      this.offsets.set(n.id, { ox: (hwV || 4) + 2.2, oz: (hwH || 4) + 2.2 });
    }
  }

  private cornerPos(c: Corner, out = new THREE.Vector3()) {
    const n = this.game.world.graph.nodes[c.node], o = this.offsets.get(c.node)!;
    return out.set(n.x + c.sx * o.ox, 0, n.z + c.sz * o.oz);
  }
  private valid(c: Corner) { return this.game.world.isLand(this.cornerPos(c).x, this.cornerPos(c).z); }

  /** Pick the next corner: walk along a sidewalk or cross a street at this junction. */
  private nextCorner(c: Corner): { to: Corner; crossing: boolean } {
    const nb = this.neighbours.get(c.node)!;
    const opts: { to: Corner; crossing: boolean }[] = [];
    const alongX = c.sx > 0 ? nb.E : nb.W;
    if (alongX !== undefined) opts.push({ to: { node: alongX, sx: -c.sx, sz: c.sz }, crossing: false });
    const alongZ = c.sz > 0 ? nb.S : nb.N;
    if (alongZ !== undefined) opts.push({ to: { node: alongZ, sx: c.sx, sz: -c.sz }, crossing: false });
    if (alongZ !== undefined || (c.sz > 0 ? nb.N : nb.S) !== undefined) opts.push({ to: { ...c, sx: -c.sx }, crossing: true });
    if (alongX !== undefined || (c.sx > 0 ? nb.W : nb.E) !== undefined) opts.push({ to: { ...c, sz: -c.sz }, crossing: true });
    const ok = opts.filter(o => this.valid(o.to));
    return ok.length ? ok[Math.floor(this.rand() * ok.length)] : { to: { ...c }, crossing: false };
  }

  private spawn() {
    const g = this.game, p = g.player.pos, nodes = g.world.graph.nodes;
    for (let tries = 0; tries < 10; tries++) {
      const n: RoadNode = nodes[Math.floor(this.rand() * nodes.length)];
      const from: Corner = { node: n.id, sx: this.rand() < 0.5 ? -1 : 1, sz: this.rand() < 0.5 ? -1 : 1 };
      const pos = this.cornerPos(from);
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < 25 || d > 160 || !this.valid(from)) continue;
      const { to, crossing } = this.nextCorner(from);
      const look = randomLook(this.rand);
      const vendor = look.body === 1 && this.rand() < 0.3;
      const model = new CharacterModel(look, false);
      if (vendor) {
        // Zungueira with a basin of fruit on her head.
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.14, 10), new THREE.MeshLambertMaterial({ color: 0xc0c0c0 }));
        basin.position.y = 1.86;
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: pick([0xf6a623, 0x7ed321, 0xd0021b], this.rand) }));
        fruit.position.y = 1.92;
        model.root.add(basin, fruit);
      }
      const lod = new THREE.Group();
      const col = look.top === 3 ? 0xcc092f : CLOTH_COLORS[look.topColor];
      let m = this.lodMats.get(col);
      if (!m) this.lodMats.set(col, (m = new THREE.MeshLambertMaterial({ color: col })));
      lod.add(new THREE.Mesh(this.lodGeo, m));
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25).translate(0, 1.72, 0), new THREE.MeshLambertMaterial({ color: SKIN_TONES[look.skin] }));
      lod.add(head);
      g.scene.add(model.root, lod);
      const ped: Ped = {
        model, lod, pos: pos.clone(), yaw: 0, from, to, crossing, t: 0, len: 1, speed: 1.1 + this.rand() * 0.5,
        mode: 'walk', timer: 0, threat: new THREE.Vector3(), vendor, speechCd: 0,
      };
      ped.len = Math.max(0.5, this.cornerPos(from).distanceTo(this.cornerPos(to)));
      this.peds.push(ped);
      return;
    }
  }

  private despawn(p: Ped) {
    this.peds.splice(this.peds.indexOf(p), 1);
    this.game.scene.remove(p.model.root, p.lod);
    if (this.talkTarget === p) this.talkTarget = null;
  }

  private shout(p: Ped, lines: readonly string[], who = 'Peão') {
    if (p.speechCd > 0) return;
    p.speechCd = 6;
    if (p.pos.distanceTo(this.game.player.pos) < 25) this.game.hud.say(who, pick(lines), 2.5);
  }

  update(dt: number) {
    const g = this.game, player = g.player, pp = player.pos;
    if (this.peds.length < this.target) this.spawn();
    g.obstacles.length = 0;
    const now = lightClock();

    // E: talk to the nearest pedestrian.
    if (!player.driving && g.input.wasPressed('KeyE')) {
      let best: Ped | null = null, bd = 2.5;
      for (const p of this.peds) { const d = p.pos.distanceTo(pp); if (d < bd && p.mode !== 'down' && p.mode !== 'flee') { bd = d; best = p; } }
      if (best) {
        this.talkTarget = best;
        best.mode = 'talk'; best.timer = 5;
        const line = best.vendor ? pick(VENDOR_CALLS) : `${pick(GREETINGS)} ${pick(SMALL_TALK)}`;
        g.hud.say(best.vendor ? 'Zungueira' : 'Peão', line, 5);
      }
    }

    for (const p of [...this.peds]) {
      const d = Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z);
      if (d > 190) { this.despawn(p); continue; }
      p.speechCd -= dt;

      // Threat detection: fast vehicles heading at us.
      if (p.mode !== 'down') for (const v of this.vm.vehicles) {
        if (v.speed < 4) continue;
        const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 14) continue;
        const approaching = (v.vx * dx + v.vz * dz) / (dist * v.speed + 1e-6);
        const hitR = v.spec.length / 2 + 0.3;
        if (dist < hitR && Math.abs(dx * Math.cos(v.heading) - dz * Math.sin(v.heading)) < v.spec.width / 2 + 0.3) {
          // Hit!
          p.mode = 'down'; p.timer = 4 + this.rand() * 2; p.threat.copy(v.pos);
          v.vx *= 0.92; v.vz *= 0.92;
          if (v.driver === 'player') g.events.emit('pedHit', p.pos);
          this.shout(p, SCARED);
          break;
        }
        if (approaching > 0.8 && dist < 10 && p.mode !== 'flee') {
          // Dive out of the way.
          const side = Math.sign(dx * Math.cos(v.heading) - dz * Math.sin(v.heading)) || 1;
          p.pos.x += Math.cos(v.heading) * side * 1.4;
          p.pos.z -= Math.sin(v.heading) * side * 1.4;
          p.mode = 'flee'; p.timer = 4; p.threat.copy(v.pos);
          this.shout(p, SCARED);
        }
      }

      switch (p.mode) {
        case 'walk': {
          // Wait at the kerb for the lights before crossing.
          if (p.crossing && p.t < 0.05) {
            const node = g.world.graph.nodes[p.from.node];
            if (hasTrafficLight(node)) {
              const crossingVerticalRoad = p.to.sx !== p.from.sx; // moving in x crosses the N-S road
              if (lightState(node.id, now, crossingVerticalRoad) !== 'red') { p.model.state = 'idle'; break; }
            }
          }
          p.t += (p.speed * dt) / p.len;
          if (p.t >= 1) {
            p.from = p.to;
            const n = this.nextCorner(p.from);
            p.to = n.to; p.crossing = n.crossing; p.t = 0;
            p.len = Math.max(0.5, this.cornerPos(p.from).distanceTo(this.cornerPos(p.to)));
          }
          const a = this.cornerPos(p.from), b = this.cornerPos(p.to);
          const nx = a.x + (b.x - a.x) * p.t, nz = a.z + (b.z - a.z) * p.t;
          if (Math.hypot(nx - p.pos.x, nz - p.pos.z) > 0.01) p.yaw = Math.atan2(nx - p.pos.x, nz - p.pos.z);
          p.pos.x += (nx - p.pos.x) * Math.min(1, dt * 5);
          p.pos.z += (nz - p.pos.z) * Math.min(1, dt * 5);
          p.model.state = 'walk';
          break;
        }
        case 'talk':
          p.timer -= dt;
          p.yaw = Math.atan2(pp.x - p.pos.x, pp.z - p.pos.z);
          p.model.state = 'idle';
          if (p.timer <= 0 || d > 6) p.mode = 'walk';
          break;
        case 'flee': {
          p.timer -= dt;
          const ax = p.pos.x - p.threat.x, az = p.pos.z - p.threat.z, l = Math.hypot(ax, az) || 1;
          p.pos.x += (ax / l) * 5.5 * dt; p.pos.z += (az / l) * 5.5 * dt;
          p.yaw = Math.atan2(ax, az);
          p.model.state = 'run';
          if (p.timer <= 0) this.rejoin(p);
          break;
        }
        case 'down':
          p.timer -= dt;
          p.model.state = 'down';
          if (p.timer <= 0) { p.mode = 'flee'; p.timer = 5; this.shout(p, ANNOYED); }
          break;
        case 'wait': break;
      }

      // Keep out of buildings and the sea; get pushed by the player.
      const res = g.world.colliders.resolveCircle(p.pos.x, p.pos.z, 0.3, 0.5);
      p.pos.x = res.x; p.pos.z = res.z;
      if (!player.driving) {
        const dx = p.pos.x - pp.x, dz = p.pos.z - pp.z, dd = Math.hypot(dx, dz);
        if (dd < 0.7 && dd > 1e-3) {
          p.pos.x = pp.x + (dx / dd) * 0.7; p.pos.z = pp.z + (dz / dd) * 0.7;
          if (player.speed > 4) this.shout(p, ANNOYED);
        }
      }
      if (!g.world.isLand(p.pos.x, p.pos.z)) this.rejoin(p);
      p.pos.y = g.world.groundY(p.pos.x, p.pos.z);
      if (p.mode !== 'down') g.obstacles.push(p.pos);

      // LOD: full model up close, a two-box impostor far away.
      const near = d < LOD_DIST;
      p.model.root.visible = near;
      p.lod.visible = !near && p.mode !== 'down';
      if (near) {
        p.model.animate(dt, p.mode === 'flee' ? 5.5 : p.speed);
        p.model.root.position.copy(p.pos);
        p.model.root.rotation.y = p.yaw;
      } else {
        p.lod.position.copy(p.pos);
        p.lod.rotation.y = p.yaw;
      }
    }
  }

  /** Snap a pedestrian back onto the nearest sidewalk corner and resume walking. */
  private rejoin(p: Ped) {
    let best: Corner = p.from, bd = Infinity;
    for (const n of this.game.world.graph.nodes) {
      if (Math.abs(n.x - p.pos.x) > 200 || Math.abs(n.z - p.pos.z) > 200) continue;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const c = { node: n.id, sx, sz };
        const d = this.cornerPos(c).distanceTo(p.pos);
        if (d < bd && this.valid(c)) { bd = d; best = c; }
      }
    }
    p.from = best;
    const nxt = this.nextCorner(best);
    p.to = nxt.to; p.crossing = nxt.crossing; p.t = 0;
    p.len = Math.max(0.5, this.cornerPos(p.from).distanceTo(this.cornerPos(p.to)));
    p.mode = 'walk';
  }

  get count() { return this.peds.length; }
}
