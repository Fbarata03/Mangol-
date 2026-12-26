import * as THREE from 'three';
import { TANK_LITRES, VEHICLES, clamp, wrapAngle, type VehicleKind, type VehicleSpec } from '@mangole/shared';
import { buildVehicleModel, type VehicleParts } from './VehicleModel.ts';
import { WATER_Y, type World } from '../world/World.ts';
import type { Particles } from '../world/Particles.ts';

export interface DriveControls { throttle: number; steer: number; handbrake: boolean }
export const NO_CONTROLS: DriveControls = { throttle: 0, steer: 0, handbrake: false };

let nextId = 1;

/**
 * Arcade vehicle physics (bicycle model + lateral grip), collision against the city's boxes,
 * damage, smoke/fire and sinking. Used by the player, NPC traffic and remote players.
 */
export class Vehicle {
  readonly id = nextId++;
  readonly spec: VehicleSpec;
  readonly parts: VehicleParts;
  readonly pos = new THREE.Vector3();
  heading = 0;
  /** Velocity in world space (x, z). */
  vx = 0; vz = 0;
  steer = 0;
  damage = 0;         // 0..100
  sunk = false;
  driver: 'player' | 'npc' | 'remote' | 'police' | null = null;
  sirenOn = false;
  colorIndex: number;
  private wheelSpin = 0;
  private tiltX = 0; private tiltZ = 0;
  private sirenT = 0;
  braking = false;
  /** Litres in the tank (scaled so a full tank lasts ~10 minutes of driving). */
  fuel = TANK_LITRES * (0.35 + Math.random() * 0.5);
  /** Owned by the player (bought at the dealer). */
  owned = false;
  private bumpT = 0;
  private bumpA = 0;
  /** Impact speed of the last collision this frame (for audio / pedestrians). */
  lastImpact = 0;

  constructor(kind: VehicleKind, colorIndex: number, shadows: boolean) {
    this.spec = VEHICLES[kind];
    this.colorIndex = colorIndex % this.spec.colors.length;
    this.parts = buildVehicleModel(this.spec, this.spec.colors[this.colorIndex], shadows);
  }

  get root() { return this.parts.root; }
  get kind() { return this.spec.kind; }
  get forwardSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get wrecked() { return this.damage >= 100 || this.sunk; }

  place(x: number, z: number, heading: number, world: World) {
    this.pos.set(x, world.groundY(x, z), z);
    this.heading = heading;
    this.vx = this.vz = 0;
    this.sync();
  }

  /** World position of a local point (e.g. the seat or the door). */
  local(v: THREE.Vector3, out = new THREE.Vector3()) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.pos.x + v.x * c + v.z * s, this.pos.y + v.y, this.pos.z - v.x * s + v.z * c);
  }

  update(dt: number, ctl: DriveControls, world: World, fx: Particles | null, night: number) {
    const sp = this.spec;
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    let fwd = this.vx * sin + this.vz * cos;
    let lat = this.vx * cos - this.vz * sin;
    const dead = this.wrecked;
    const noFuel = this.driver === 'player' && this.fuel <= 0;
    const throttle = dead || noFuel ? 0 : ctl.throttle;
    if (this.driver === 'player' && !dead) this.fuel = Math.max(0, this.fuel - (0.012 + Math.abs(ctl.throttle) * 0.09) * dt * (this.spec.mass > 5000 ? 1.6 : this.spec.twoWheeler ? 0.5 : 1));

    // Engine / brakes
    this.braking = false;
    const perf = 1 - (this.damage / 100) * 0.45; // damaged engines are weaker
    if (throttle > 0) {
      if (fwd < -0.5) { fwd += sp.brake * dt; this.braking = true; }
      else fwd += sp.accel * perf * throttle * (1 - Math.max(0, fwd) / (sp.maxSpeed * perf)) * dt;
    } else if (throttle < 0) {
      if (fwd > 0.5) { fwd -= sp.brake * dt; this.braking = true; }
      else fwd = Math.max(-sp.reverseSpeed, fwd + sp.accel * 0.6 * throttle * dt);
    }
    // Rolling resistance + aero drag
    const drag = (throttle === 0 ? 1.6 : 0.4) + Math.abs(fwd) * 0.012 * Math.abs(fwd) / 10;
    fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), drag * dt);
    if (ctl.handbrake) { fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), sp.brake * 0.55 * dt); this.braking = true; }
    if (this.sunk) fwd *= 0.9;

    // Steering: less lock at high speed for stability.
    const lock = sp.steer / (1 + Math.abs(fwd) / 16);
    this.steer += ((dead ? 0 : ctl.steer) * lock - this.steer) * Math.min(1, dt * 6);
    const yawRate = (fwd / sp.wheelBase) * Math.tan(this.steer);
    this.heading = wrapAngle(this.heading + yawRate * dt);

    // Lateral grip (handbrake = drift).
    const grip = ctl.handbrake ? 0.12 : sp.grip;
    lat *= Math.max(0, 1 - grip * 12 * dt);
    // Centripetal slide: part of the yaw turns into sideways velocity at speed.
    lat -= yawRate * fwd * (1 - grip) * 0.08 * dt;

    const s2 = Math.sin(this.heading), c2 = Math.cos(this.heading);
    this.vx = fwd * s2 + lat * c2;
    this.vz = fwd * c2 - lat * s2;

    // Integrate + collide (several circles along the body).
    let nx = this.pos.x + this.vx * dt, nz = this.pos.z + this.vz * dt;
    const r = sp.width / 2;
    const n = Math.max(2, Math.ceil(sp.length / (r * 2)));
    this.lastImpact = 0;
    for (let i = 0; i < n; i++) {
      const off = -sp.length / 2 + r + (i / (n - 1)) * (sp.length - 2 * r);
      const cx = nx + s2 * off, cz = nz + c2 * off;
      const res = world.colliders.resolveCircle(cx, cz, r, this.pos.y + 0.3);
      if (!res.hit) continue;
      nx += res.x - cx; nz += res.z - cz;
      const impact = -(this.vx * res.nx + this.vz * res.nz);
      if (impact > 0) {
        this.vx += res.nx * impact * 1.25;
        this.vz += res.nz * impact * 1.25;
        this.lastImpact = Math.max(this.lastImpact, impact);
      }
    }
    if (this.lastImpact > 3) this.addDamage(this.lastImpact * 2.2 * (1500 / sp.mass) ** 0.3);
    const p = { x: nx, z: nz };
    world.clampToBounds(p);

    const ground = world.groundY(p.x, p.z);
    if (ground === WATER_Y && !this.sunk) {
      // Drove off the quay: the vehicle sinks.
      this.sunk = true;
      this.damage = 100;
    }
    const targetY = this.sunk ? WATER_Y - sp.height - 0.6 : ground;
    this.pos.y += (targetY - this.pos.y) * Math.min(1, dt * (this.sunk ? 0.6 : 15));
    this.pos.x = p.x; this.pos.z = p.z;

    // Visuals
    this.wheelSpin += (fwd / this.parts.wheelRadius) * dt;
    for (const w of this.parts.wheels) w.rotation.x = this.wheelSpin;
    for (const pv of this.parts.steerPivots) pv.rotation.y = this.steer;
    const accelTilt = clamp(-(throttle * 0.03) + (this.braking ? 0.04 : 0), -0.05, 0.05);
    const roll = sp.twoWheeler ? clamp(-yawRate * Math.abs(fwd) * 0.06, -0.6, 0.6) : clamp(yawRate * Math.abs(fwd) * 0.006, -0.06, 0.06);
    this.tiltX += (accelTilt - this.tiltX) * Math.min(1, dt * 5);
    this.tiltZ += (roll - this.tiltZ) * Math.min(1, dt * 5);
    this.parts.body.rotation.set(this.tiltX, 0, this.tiltZ);
    if (this.bumpA > 0) {
      this.bumpT += dt * 9;
      this.parts.body.position.y = Math.sin(Math.min(this.bumpT, Math.PI)) * this.bumpA;
      this.parts.body.rotation.x += Math.sin(Math.min(this.bumpT * 1.5, Math.PI)) * this.bumpA * 0.4;
      if (this.bumpT >= Math.PI) { this.bumpA = 0; this.parts.body.position.y = 0; }
    }
    if (sp.twoWheeler) this.parts.root.rotation.z = this.tiltZ;

    const lightsOn = night > 0.4 && !dead && this.driver !== null;
    this.parts.headMat.color.setHex(lightsOn ? 0xfffbe0 : 0xbbbbaa);
    this.parts.brakeMat.color.setHex(this.braking && !dead ? 0xff2020 : lightsOn ? 0x990000 : 0x550000);
    this.sirenT += dt;
    const ph = Math.floor(this.sirenT * 6) % 2;
    this.parts.sirenMats.forEach((m, i) => m.color.setHex(this.sirenOn ? ((i + ph) % 2 ? (i ? 0xff2030 : 0x2050ff) : 0x111111) : (i ? 0x550008 : 0x001155)));

    if (fx) {
      if (this.damage > 55 && !this.sunk && Math.random() < dt * (this.damage > 85 ? 25 : 8)) {
        const front = this.local(new THREE.Vector3(0, this.spec.height * 0.8, this.spec.length * 0.35));
        fx.emit(front.x, front.y, front.z, this.damage >= 100 ? 0x333333 : 0x999999);
        if (this.damage >= 100) fx.emit(front.x, front.y - 0.3, front.z, 0xff7a1a, 0, 2.5, 0, 0.6, 0.6);
      }
      if (this.sunk && this.pos.y > WATER_Y - 2 && Math.random() < dt * 30) fx.emit(this.pos.x, WATER_Y + 0.1, this.pos.z, 0xffffff, 0, 1.2, 0, 0.7, 2);
    }
    this.sync();
  }

  /**
   * Kinematic driving for AI and remote players: position/heading are dictated externally,
   * this only updates velocity (for collisions), wheels and lights.
   */
  driveKinematic(x: number, z: number, heading: number, dt: number, world: World, night: number, braking = false) {
    if (dt > 0) {
      this.vx = (x - this.pos.x) / dt;
      this.vz = (z - this.pos.z) / dt;
    }
    const fwd = this.forwardSpeed;
    this.steer = wrapAngle(heading - this.heading) / Math.max(dt, 1e-3) * 0.15;
    this.pos.set(x, world.groundY(x, z), z);
    this.heading = heading;
    this.braking = braking;
    this.wheelSpin += (fwd / this.parts.wheelRadius) * dt;
    for (const w of this.parts.wheels) w.rotation.x = this.wheelSpin;
    for (const pv of this.parts.steerPivots) pv.rotation.y = clamp(this.steer, -0.5, 0.5);
    const lightsOn = night > 0.4;
    this.parts.headMat.color.setHex(lightsOn ? 0xfffbe0 : 0xbbbbaa);
    this.parts.brakeMat.color.setHex(braking ? 0xff2020 : lightsOn ? 0x990000 : 0x550000);
    this.sync();
  }

  /** Vertical jolt (speed bumps, potholes). */
  bump(amount: number) { this.bumpA = amount; this.bumpT = 0; }

  addDamage(d: number) {
    this.damage = Math.min(100, this.damage + d);
    const base = new THREE.Color(this.spec.colors[this.colorIndex]);
    this.parts.bodyMat.color.copy(base).multiplyScalar(1 - this.damage / 100 * 0.55);
  }

  repair() { this.damage = 0; this.sunk = false; this.addDamage(0); }

  sync() {
    this.parts.root.position.copy(this.pos);
    this.parts.root.rotation.y = this.heading;
  }
}
