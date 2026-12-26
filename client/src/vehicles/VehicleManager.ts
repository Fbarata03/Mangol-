import * as THREE from 'three';
import { TANK_LITRES, VEHICLE_KINDS, isVertical, rng, type VehicleKind } from '@mangole/shared';
import { Vehicle, NO_CONTROLS, type DriveControls } from './Vehicle.ts';
import type { Game } from '../core/Game.ts';
import type { Particles } from '../world/Particles.ts';

type Mode = 'foot' | 'entering' | 'driving' | 'exiting';

/** Hand-placed vehicles near interesting places (heading: π/2 = east, 0 = south). */
const PARKED: [VehicleKind, number, number, number][] = [
  ['candongueiro', -40, -152.6, Math.PI / 2],
  ['kupapata', -75, -152.6, Math.PI / 2],
  ['carro', -100, -152.6, Math.PI / 2],
  ['taxi', -60, 155.9, Math.PI / 2],
  ['autocarro', -110, 144.1, -Math.PI / 2],
  ['policia', 520, 155.9, Math.PI / 2],
  ['ambulancia', 300, 144.1, -Math.PI / 2],
  ['jipe', -500, 455.9, Math.PI / 2],
  ['camiao', 680, -30, Math.PI / 2],
  ['camiao', 760, -40, 0],
  ['kupapata', 230, 304.2, Math.PI / 2],
  ['candongueiro', 200, 444.1, -Math.PI / 2],
  ['carro', -300, -540.1, Math.PI / 2],
  ['jipe', 100, -540.1, Math.PI / 2],
];

export class VehicleManager {
  readonly vehicles: Vehicle[] = [];
  mode: Mode = 'foot';
  current: Vehicle | null = null;
  private t = 0;
  private from = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  onCarjack: (v: Vehicle) => void = () => {};
  onHorn: (v: Vehicle) => void = () => {};
  onEnter: (v: Vehicle) => void = () => {};
  onExit: (v: Vehicle) => void = () => {};
  /** Real light from the player's headlights at night (one spot light = cheap). */
  private headlight = new THREE.SpotLight(0xfff2d6, 0, 70, 0.55, 0.45, 1.2);

  constructor(private game: Game, private fx: Particles) {
    const shadows = game.renderer.shadowMap.enabled;
    game.scene.add(this.headlight, this.headlight.target);
    PARKED.forEach(([k, x, z, h], i) => this.spawn(k, x, z, h, i, shadows));
    // Extra parked cars along kerbs, deterministic.
    const rand = rng(4242);
    for (const e of game.world.graph.edges) {
      // Only wide roads have room for parking outside the traffic lane.
      if (e.len < 60 || e.road.width < 14 || rand() > 0.45) continue;
      const r = e.road, a = game.world.graph.nodes[e.a], b = game.world.graph.nodes[e.b];
      const t = 0.3 + rand() * 0.4, off = r.width / 2 - 1.1;
      const v = isVertical(r);
      const x = a.x + (b.x - a.x) * t + (v ? off : 0), z = a.z + (b.z - a.z) * t + (v ? 0 : off);
      const kind = (['carro', 'carro', 'carro', 'jipe', 'taxi', 'candongueiro', 'kupapata'] as const)[Math.floor(rand() * 7)];
      // Right-hand traffic: +x kerb faces north, +z kerb faces east.
      this.spawn(kind, x, z, v ? Math.PI : Math.PI / 2, Math.floor(rand() * 10), shadows);
    }
  }

  spawn(kind: VehicleKind, x: number, z: number, heading: number, color: number, shadows = this.game.renderer.shadowMap.enabled) {
    const v = new Vehicle(kind, color, shadows);
    v.place(x, z, heading, this.game.world);
    this.vehicles.push(v);
    this.game.scene.add(v.root);
    return v;
  }

  remove(v: Vehicle) {
    const i = this.vehicles.indexOf(v);
    if (i >= 0) this.vehicles.splice(i, 1);
    this.game.scene.remove(v.root);
  }

  /** Nearest enterable vehicle to the player, by distance to its driver door. */
  nearest(maxDist = 3.2): Vehicle | null {
    const p = this.game.player.pos;
    let best: Vehicle | null = null, bd = maxDist;
    for (const v of this.vehicles) {
      if (v.driver === 'remote' || v.sunk) continue;
      if (Math.abs(v.pos.x - p.x) > 12 || Math.abs(v.pos.z - p.z) > 12) continue;
      const door = v.local(v.parts.door, this.tmp);
      const d = Math.min(door.distanceTo(p), v.pos.distanceTo(p) - v.spec.length / 2 + 0.5);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  get driving() { return this.mode === 'driving' ? this.current : null; }

  update(dt: number) {
    const g = this.game, input = g.input, player = g.player;
    const night = g.env.night;

    if (this.mode === 'foot') {
      const near = this.nearest();
      g.hud.setPrompt(near ? `F — ${near.driver === 'npc' ? 'Tirar o ' : 'Entrar no '}${near.spec.name}${near.wrecked ? ' (avariado)' : ''}` : null);
      if (near && input.wasPressed('KeyF')) this.beginEnter(near);
    } else {
      g.hud.setPrompt(null);
    }

    if (this.mode === 'entering' && this.current) {
      const v = this.current;
      this.t += dt;
      const door = v.local(v.parts.door, this.tmp);
      if (this.t < 0.45) {
        player.pos.lerpVectors(this.from, door, this.t / 0.45);
        player.yaw = v.heading;
        player.model.state = 'walk';
        player.model.animate(dt, 2);
        player.syncModel();
      } else {
        this.mode = 'driving';
        this.seatPlayer(v);
        this.onEnter(v);
      }
    }

    let ctl: DriveControls = NO_CONTROLS;
    input.inVehicle = this.mode === 'driving';
    if (this.mode === 'driving' && this.current) {
      const v = this.current;
      ctl = {
        throttle: input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']),
        steer: input.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']),
        handbrake: input.isDown('Space'),
      };
      if (input.wasPressed('KeyH')) this.onHorn(v);
      if (input.wasPressed('KeyG') && v.spec.siren) v.sirenOn = !v.sirenOn;
      if (input.wasPressed('KeyF')) this.beginExit();
      player.pos.copy(v.pos);
      player.model.state = 'drive';
      player.model.animate(dt, 0);
    }

    if (this.mode === 'exiting' && this.current) {
      this.t += dt;
      const v = this.current;
      const door = v.local(v.parts.door, this.tmp);
      const out = this.tmp.clone().sub(v.pos).setY(0).normalize().multiplyScalar(0.6).add(door);
      player.pos.lerpVectors(door, out, Math.min(1, this.t / 0.35));
      player.pos.y = g.world.groundY(player.pos.x, player.pos.z);
      player.model.state = 'walk';
      player.model.animate(dt, 2);
      player.syncModel();
      if (this.t >= 0.35) {
        this.mode = 'foot';
        player.driving = false;
        this.onExit(v);
        this.current = null;
      }
    }

    for (const v of this.vehicles) {
      if (v.driver === 'remote' || v.driver === 'npc' || v.driver === 'police') continue; // driven elsewhere
      const c = v === this.current && this.mode === 'driving' ? ctl : NO_CONTROLS;
      const far = Math.abs(v.pos.x - player.pos.x) > 250 || Math.abs(v.pos.z - player.pos.z) > 250;
      v.root.visible = Math.abs(v.pos.x - g.camera.position.x) < 200 && Math.abs(v.pos.z - g.camera.position.z) < 200;
      if (far && v.speed < 0.01) continue; // parked and far away: skip physics
      v.update(dt, c, g.world, this.fx, night);
    }
    this.collideVehicles();
    if (this.current && this.mode === 'driving' && this.current.lastImpact > 4) input.rumble(this.current.lastImpact / 15, 180);

    const hv = this.mode === 'driving' ? this.current : null;
    this.headlight.intensity = hv && !hv.wrecked && night > 0.35 ? 60 : 0;
    if (hv) {
      hv.local(new THREE.Vector3(0, 1.1, hv.spec.length / 2 + 0.3), this.headlight.position);
      hv.local(new THREE.Vector3(0, 0, hv.spec.length / 2 + 25), this.headlight.target.position);
    }
    // Camera follows the vehicle while inside.
    if (this.current && this.mode !== 'foot') {
      const v = this.current;
      g.cameraTarget = () => ({ pos: v.pos, vehicleYaw: v.heading, vehicleSpeed: v.speed, height: v.spec.height * 0.7 + 0.6, baseDistance: v.spec.length * 0.9 + 3.5 });
      g.hud.setSpeed(Math.abs(v.forwardSpeed) * 3.6, v.damage, v.spec.name, v.fuel / TANK_LITRES);
      if (v.sunk && this.mode === 'driving') { g.hud.toast('O veículo afundou! Nada até à margem.', 'bad'); this.beginExit(); }
    } else {
      g.cameraTarget = () => ({ pos: player.pos, followYaw: player.yaw, followSpeed: player.speed });
      g.hud.setSpeed(null);
    }
  }

  private beginEnter(v: Vehicle) {
    if (v.driver === 'npc' || v.driver === 'police') { this.onCarjack(v); this.game.events.emit('carjack', v); }
    v.driver = 'player';
    this.current = v;
    this.mode = 'entering';
    this.t = 0;
    this.from.copy(this.game.player.pos);
    this.game.player.driving = true;
    this.game.player.vel.set(0, 0, 0);
  }

  private seatPlayer(v: Vehicle) {
    const m = this.game.player.model.root;
    v.parts.body.add(m);
    m.position.copy(v.parts.seat);
    m.rotation.set(0, 0, 0);
    if (v.spec.kind === 'autocarro' || v.spec.kind === 'camiao') m.position.y -= 0.2;
  }

  beginExit() {
    const v = this.current;
    if (!v) return;
    const g = this.game;
    const fast = v.speed > 9;
    g.scene.add(g.player.model.root);
    g.player.model.root.rotation.set(0, v.heading, 0);
    v.driver = null;
    this.mode = 'exiting';
    this.t = 0;
    if (fast) { g.player.health -= 15; g.hud.toast('Saltaste do veículo em andamento! (-15 saúde)', 'bad'); }
  }

  /** Force the player out instantly (e.g. teleport, mission reset). */
  ejectNow() {
    if (!this.current) return;
    this.beginExit();
    this.t = 1;
  }

  private collideVehicles() {
    const vs = this.vehicles;
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const a = vs[i], b = vs[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const minD = (a.spec.length + b.spec.length) * 0.5;
      if (Math.abs(dx) > minD || Math.abs(dz) > minD) continue;
      // Two circles per vehicle (front / back).
      for (const oa of [-0.25, 0.25]) for (const ob of [-0.25, 0.25]) {
        const ax = a.pos.x + Math.sin(a.heading) * a.spec.length * oa, az = a.pos.z + Math.cos(a.heading) * a.spec.length * oa;
        const bx = b.pos.x + Math.sin(b.heading) * b.spec.length * ob, bz = b.pos.z + Math.cos(b.heading) * b.spec.length * ob;
        const ra = Math.max(a.spec.width / 2, a.spec.length * 0.27), rb = Math.max(b.spec.width / 2, b.spec.length * 0.27);
        const ddx = bx - ax, ddz = bz - az, d = Math.hypot(ddx, ddz);
        if (d >= ra + rb || d < 1e-4) continue;
        const nx = ddx / d, nz = ddz / d, pen = ra + rb - d;
        const ma = a.spec.mass, mb = b.spec.mass, tot = ma + mb;
        const aStatic = a.driver === 'remote', bStatic = b.driver === 'remote';
        if (!aStatic) { a.pos.x -= nx * pen * (bStatic ? 1 : mb / tot); a.pos.z -= nz * pen * (bStatic ? 1 : mb / tot); }
        if (!bStatic) { b.pos.x += nx * pen * (aStatic ? 1 : ma / tot); b.pos.z += nz * pen * (aStatic ? 1 : ma / tot); }
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) {
          const imp = -1.3 * rel / tot;
          if (!aStatic) { a.vx -= nx * imp * mb; a.vz -= nz * imp * mb; }
          if (!bStatic) { b.vx += nx * imp * ma; b.vz += nz * imp * ma; }
          if (-rel > 3) { a.addDamage(-rel * 1.6 * mb / tot); b.addDamage(-rel * 1.6 * ma / tot); a.lastImpact = b.lastImpact = -rel; }
        }
        a.sync(); b.sync();
      }
    }
  }

  static randomKind(rand: () => number): VehicleKind {
    return VEHICLE_KINDS[Math.floor(rand() * VEHICLE_KINDS.length)];
  }
}
