import * as THREE from 'three';
import { hasTrafficLight, lightState, rng, type RoadEdge, type RoadNode, type VehicleKind } from '@mangole/shared';
import type { Game } from '../core/Game.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';

/** Wall-clock based so every client (and the server) agrees on light phases. */
export const lightClock = () => Date.now() / 1000;

interface Car {
  v: Vehicle;
  edge: RoadEdge;
  forward: boolean;          // travelling a→b
  s: number;                 // distance along the edge
  speed: number;
  turn: { p0: THREE.Vector2; p1: THREE.Vector2; p2: THREE.Vector2; t: number; len: number; next: RoadEdge; nextFwd: boolean } | null;
  honkCd: number;
}

const KINDS: VehicleKind[] = ['carro', 'carro', 'carro', 'candongueiro', 'candongueiro', 'taxi', 'jipe', 'kupapata', 'autocarro', 'camiao', 'policia'];
const TURN_IN = 10; // metres before the node where the turn curve starts

export class Traffic {
  private cars: Car[] = [];
  private rand = rng(777);
  target = 20;
  private lights: TrafficLightView;
  onHonk: (v: Vehicle) => void = () => {};

  constructor(private game: Game, private vm: VehicleManager) {
    this.lights = new TrafficLightView(game);
    vm.onCarjack = v => this.release(v);
  }

  private nodes() { return this.game.world.graph.nodes; }
  private dir(e: RoadEdge, fwd: boolean) {
    const a = this.nodes()[e.a], b = this.nodes()[e.b];
    const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
    return fwd ? { x: dx, z: dz } : { x: -dx, z: -dz };
  }
  private start(e: RoadEdge, fwd: boolean): RoadNode { return this.nodes()[fwd ? e.a : e.b]; }
  private end(e: RoadEdge, fwd: boolean): RoadNode { return this.nodes()[fwd ? e.b : e.a]; }
  /** Lane centre point at distance s along an edge (right-hand traffic). */
  private lanePoint(e: RoadEdge, fwd: boolean, s: number, out = new THREE.Vector2()) {
    const d = this.dir(e, fwd), n = this.start(e, fwd), off = Math.min(e.road.width * 0.25, 3.5);
    return out.set(n.x + d.x * s - d.z * off, n.z + d.z * s + d.x * off);
  }

  /** Remove a car from AI control (carjacked, crashed). */
  release(v: Vehicle) {
    const i = this.cars.findIndex(c => c.v === v);
    if (i >= 0) this.cars.splice(i, 1);
    if (v.driver === 'npc') v.driver = null;
  }

  private spawn() {
    const g = this.game, p = g.player.pos;
    const edges = g.world.graph.edges;
    for (let tries = 0; tries < 12; tries++) {
      const e = edges[Math.floor(this.rand() * edges.length)];
      if (e.len < 2 * TURN_IN + 5) continue;
      const fwd = this.rand() < 0.5;
      const s = TURN_IN + this.rand() * (e.len - 2 * TURN_IN);
      const pt = this.lanePoint(e, fwd, s);
      const d = Math.hypot(pt.x - p.x, pt.y - p.z);
      if (d < 70 || d > 230) continue;
      if (this.cars.some(c => c.edge === e && c.forward === fwd && Math.abs(c.s - s) < 15)) continue;
      const kind = KINDS[Math.floor(this.rand() * KINDS.length)];
      const dir = this.dir(e, fwd);
      const v = this.vm.spawn(kind, pt.x, pt.y, Math.atan2(dir.x, dir.z), Math.floor(this.rand() * 10));
      v.driver = 'npc';
      this.cars.push({ v, edge: e, forward: fwd, s, speed: 8, turn: null, honkCd: 0 });
      return;
    }
  }

  private despawn(c: Car) {
    this.cars.splice(this.cars.indexOf(c), 1);
    this.vm.remove(c.v);
  }

  update(dt: number) {
    const g = this.game, p = g.player.pos;
    this.lights.update();
    if (this.cars.length < this.target) this.spawn();
    const now = lightClock();
    for (const c of [...this.cars]) {
      if (Math.abs(c.v.pos.x - p.x) > 280 || Math.abs(c.v.pos.z - p.z) > 280) { this.despawn(c); continue; }
      if (c.v.lastImpact > 7 || c.v.wrecked) {
        // Crash: the AI gives up and the car becomes a normal (parked) vehicle.
        this.release(c.v);
        const pv = this.vm.driving;
        if (pv && pv.pos.distanceTo(c.v.pos) < 12) g.hud.toast('Acidente! O motorista saiu a reclamar.', 'bad');
        continue;
      }
      this.drive(c, dt, now);
    }
  }

  private drive(c: Car, dt: number, now: number) {
    const g = this.game;
    const limit = c.edge.road.kind === 'avenue' ? 15 : 10.5;
    let target = c.turn ? 6.5 : limit;

    // Obstacles ahead: other cars, the player, pedestrians (registered in game.obstacles).
    const h = c.v.heading, fx = Math.sin(h), fz = Math.cos(h);
    const look = 6 + c.speed * 1.2;
    let blocked = Infinity;
    const check = (x: number, z: number, rad: number) => {
      const dx = x - c.v.pos.x, dz = z - c.v.pos.z;
      const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (along > 0 && along < look && side < c.v.spec.width / 2 + rad) blocked = Math.min(blocked, along);
    };
    for (const o of this.vm.vehicles) {
      if (o === c.v || Math.abs(o.pos.x - c.v.pos.x) > look + 6 || Math.abs(o.pos.z - c.v.pos.z) > look + 6) continue;
      check(o.pos.x, o.pos.z, o.spec.width / 2 + 0.3);
    }
    if (!g.player.driving) check(g.player.pos.x, g.player.pos.z, 0.6);
    for (const o of g.obstacles) check(o.x, o.z, 0.5);
    if (blocked < Infinity) {
      target = Math.min(target, Math.max(0, (blocked - c.v.spec.length / 2 - 2.5) * 0.8));
      const pv = this.vm.driving;
      const playerAhead = !!pv && Math.hypot(pv.pos.x - c.v.pos.x, pv.pos.z - c.v.pos.z) < look + 3;
      c.honkCd -= dt;
      if (target < 1 && playerAhead && c.honkCd <= 0) { this.onHonk(c.v); c.honkCd = 4 + this.rand() * 4; }
    }

    // Red light at the end of this edge?
    if (!c.turn) {
      const end = this.end(c.edge, c.forward);
      if (hasTrafficLight(end)) {
        const vertical = c.edge.road.ax === c.edge.road.bx;
        const st = lightState(end.id, now, vertical);
        const dist = c.edge.len - TURN_IN - 2 - c.s;
        // Yellow: keep going if too close to stop comfortably.
        if (st !== 'green' && dist > -0.5 && dist < 40 && !(st === 'yellow' && dist < c.speed * 0.8)) {
          target = Math.min(target, Math.max(0, dist * 0.5));
        }
      }
    }

    const acc = target > c.speed ? 4 : 9;
    c.speed += Math.sign(target - c.speed) * Math.min(Math.abs(target - c.speed), acc * dt);
    const braking = target < c.speed - 0.5 || (c.speed < 0.3 && target < 0.3);

    if (!c.turn) {
      c.s += c.speed * dt;
      if (c.s >= c.edge.len - TURN_IN) this.beginTurn(c);
    } else {
      c.turn.t += (c.speed * dt) / c.turn.len;
      if (c.turn.t >= 1) { c.edge = c.turn.next; c.forward = c.turn.nextFwd; c.s = TURN_IN; c.turn = null; }
    }

    let x: number, z: number, heading: number;
    if (c.turn) {
      const { p0, p1, p2, t } = c.turn;
      const u = 1 - t;
      x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
      z = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
      const tx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x), tz = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
      heading = Math.atan2(tx, tz);
    } else {
      const pt = this.lanePoint(c.edge, c.forward, c.s);
      const d = this.dir(c.edge, c.forward);
      x = pt.x; z = pt.y; heading = Math.atan2(d.x, d.z);
    }
    c.v.driveKinematic(x, z, heading, dt, g.world, g.env.night, braking);
  }

  private beginTurn(c: Car) {
    const node = this.end(c.edge, c.forward);
    const d = this.dir(c.edge, c.forward);
    const options = node.edges
      .map(id => this.game.world.graph.edges[id])
      .filter(e => e !== c.edge && e.len >= 2 * TURN_IN + 2)
      .map(e => {
        const fwd = e.a === node.id;
        const nd = this.dir(e, fwd);
        return { e, fwd, w: nd.x === d.x && nd.z === d.z ? 2 : 1 }; // prefer straight on
      });
    let next = c.edge, nextFwd = !c.forward; // dead end: U-turn
    const total = options.reduce((s, o) => s + o.w, 0);
    let r = this.rand() * total;
    for (const o of options) { r -= o.w; if (r <= 0) { next = o.e; nextFwd = o.fwd; break; } }

    const p0 = this.lanePoint(c.edge, c.forward, c.edge.len - TURN_IN);
    const p2 = this.lanePoint(next, nextFwd, TURN_IN);
    const d2 = this.dir(next, nextFwd);
    let p1: THREE.Vector2;
    if (d.x * d2.x + d.z * d2.z !== 0) {
      // Straight on (midpoint) or U-turn (bulge forward into the junction).
      p1 = p0.clone().add(p2).multiplyScalar(0.5).add(new THREE.Vector2(d.x, d.z).multiplyScalar(next === c.edge ? 8 : 0));
    } else {
      p1 = d.x !== 0 ? new THREE.Vector2(p2.x, p0.y) : new THREE.Vector2(p0.x, p2.y); // corner of the two lanes
    }
    const len = p0.distanceTo(p1) + p1.distanceTo(p2);
    c.turn = { p0, p1, p2, t: 0, len: Math.max(1, len), next, nextFwd };
  }

  get count() { return this.cars.length; }
}

/** Instanced traffic light poles (3 lamp draw calls in total), recoloured every frame. */
class TrafficLightView {
  private lamps: { node: RoadNode; vertical: boolean; idx: number }[] = [];
  private red: THREE.InstancedMesh;
  private yel: THREE.InstancedMesh;
  private grn: THREE.InstancedMesh;
  private col = new THREE.Color();

  constructor(game: Game) {
    const nodes = game.world.graph.nodes.filter(hasTrafficLight);
    const poses: { x: number; z: number; ry: number }[] = [];
    for (const n of nodes) {
      const edges = n.edges.map(id => game.world.graph.edges[id]);
      const hwV = Math.max(...edges.filter(e => e.road.ax === e.road.bx).map(e => e.road.width / 2), 5);
      const hwH = Math.max(...edges.filter(e => e.road.az === e.road.bz).map(e => e.road.width / 2), 5);
      // One pole per approach, on the approaching driver's right, facing them.
      const approaches = [
        { dx: 0, dz: 1, vertical: true }, { dx: 0, dz: -1, vertical: true },
        { dx: 1, dz: 0, vertical: false }, { dx: -1, dz: 0, vertical: false },
      ];
      for (const a of approaches) {
        const rx = -a.dz, rz = a.dx;
        const back = a.vertical ? hwH + 2 : hwV + 2, side = (a.vertical ? hwV : hwH) + 1.2;
        this.lamps.push({ node: n, vertical: a.vertical, idx: poses.length });
        poses.push({ x: n.x - a.dx * back + rx * side, z: n.z - a.dz * back + rz * side, ry: Math.atan2(-a.dx, -a.dz) });
      }
    }
    const d = new THREE.Object3D();
    const grey = new THREE.Color(0x222222);
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.InstancedMesh(geo, mat, poses.length);
      poses.forEach((p, i) => { d.position.set(p.x, 0, p.z); d.rotation.set(0, p.ry, 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, grey); });
      game.scene.add(m);
      return m;
    };
    const dark = new THREE.MeshLambertMaterial({ color: 0x2a2a2a });
    mk(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 5).translate(0, 1.7, 0), dark);
    mk(new THREE.BoxGeometry(0.4, 1.1, 0.3).translate(0, 3.8, 0), dark);
    const lamp = (y: number) => new THREE.BoxGeometry(0.24, 0.24, 0.05).translate(0, y, 0.16);
    this.red = mk(lamp(4.15), new THREE.MeshBasicMaterial());
    this.yel = mk(lamp(3.82), new THREE.MeshBasicMaterial());
    this.grn = mk(lamp(3.49), new THREE.MeshBasicMaterial());
  }

  update() {
    const now = lightClock();
    for (const l of this.lamps) {
      const st = lightState(l.node.id, now, l.vertical);
      this.red.setColorAt(l.idx, this.col.setHex(st === 'red' ? 0xff2a2a : 0x3a0a0a));
      this.yel.setColorAt(l.idx, this.col.setHex(st === 'yellow' ? 0xffc21a : 0x3a2a05));
      this.grn.setColorAt(l.idx, this.col.setHex(st === 'green' ? 0x2aff6a : 0x0a3a14));
    }
    for (const m of [this.red, this.yel, this.grn]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
