import * as THREE from 'three';
import { MOVE, clamp, lerpAngle, type CharacterLook } from '@mangole/shared';
import { CharacterModel } from './CharacterModel.ts';
import type { Input } from '../core/Input.ts';
import { WATER_Y, type World } from '../world/World.ts';

const RADIUS = 0.35;
const SWIM_DEPTH = 1.15; // feet below the water surface while swimming

/** On-foot controller: walk, run (with stamina), jump, swim, collide with the city. */
export class Player {
  readonly model: CharacterModel;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  onGround = true;
  swimming = false;
  stamina = 1;
  health = 100;
  speed = 0;
  /** Set by the vehicle system while driving; the controller is idle then. */
  driving = false;
  /** Scripted animation (e.g. dancing in a mission); movement is disabled while set. */
  forcedAnim: import('./CharacterModel.ts').AnimState | null = null;

  constructor(look: CharacterLook, shadows: boolean) {
    this.model = new CharacterModel(look, shadows);
  }

  teleport(x: number, z: number, world: World, yaw = this.yaw) {
    this.pos.set(x, world.groundY(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.syncModel();
  }

  update(dt: number, input: Input, camYaw: number, world: World) {
    if (this.driving) return;
    if (this.forcedAnim) {
      this.model.state = this.forcedAnim;
      this.model.animate(dt, 0);
      this.syncModel();
      return;
    }
    const fwd = input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']);
    const side = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
    const wantRun = input.isDown('ShiftLeft') || input.isDown('ShiftRight') || input.stickSprint;
    const moving = fwd !== 0 || side !== 0;

    // Camera-relative direction (yaw 0 = looking north, i.e. -z).
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let dx = fx * fwd + rx * side, dz = fz * fwd + rz * side;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;

    const ground = world.groundY(this.pos.x, this.pos.z);
    this.swimming = ground === WATER_Y && this.pos.y <= WATER_Y - SWIM_DEPTH + 0.3;

    let target = 0;
    if (moving) {
      const canRun = wantRun && this.stamina > 0.05 && !this.swimming;
      if (input.touchActive && !this.swimming) {
        // Touch stick: speed follows how far the thumb is pushed, from a slow 1.5 m/s walk up to a full run.
        const m = input.touchMag;
        const walkV = 1.5 + (MOVE.walk - 1.5) * Math.min(1, m / 0.75);
        const runToggle = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
        const runV = runToggle ? MOVE.run : MOVE.walk + (MOVE.run - MOVE.walk) * clamp((m - 0.65) / 0.35, 0, 1);
        target = canRun ? Math.max(walkV, runV) : walkV;
      } else target = this.swimming ? MOVE.swim * (wantRun ? 1.6 : 1) : canRun ? MOVE.run : MOVE.walk;
      this.yaw = lerpAngle(this.yaw, Math.atan2(dx, dz), Math.min(1, dt * 12));
    }
    const drain = (moving && wantRun ? (this.swimming ? 0.12 : 0.09) : -0.15) * dt;
    this.stamina = clamp(this.stamina - drain, 0, 1);

    // Smooth acceleration (less control in the air).
    const control = this.onGround || this.swimming ? 12 : 2.5;
    const tvx = moving ? dx * target : 0, tvz = moving ? dz * target : 0;
    this.vel.x += (tvx - this.vel.x) * Math.min(1, dt * control);
    this.vel.z += (tvz - this.vel.z) * Math.min(1, dt * control);

    if (this.swimming) {
      this.vel.y = 0;
      this.pos.y += ((WATER_Y - SWIM_DEPTH) - this.pos.y) * Math.min(1, dt * 4);
      if (input.wasPressed('Space')) this.vel.y = 0; // treading water
    } else {
      if (this.onGround && input.wasPressed('Space')) { this.vel.y = MOVE.jump; this.onGround = false; }
      this.vel.y -= MOVE.gravity * dt;
    }

    let nx = this.pos.x + this.vel.x * dt;
    let nz = this.pos.z + this.vel.z * dt;
    let ny = this.pos.y + (this.swimming ? 0 : this.vel.y * dt);
    const res = world.colliders.resolveCircle(nx, nz, RADIUS, ny + 0.3);
    nx = res.x; nz = res.z;
    const p = { x: nx, z: nz };
    world.clampToBounds(p);
    nx = p.x; nz = p.z;

    const g = world.groundY(nx, nz);
    if (g === WATER_Y) {
      // Fall into the sea until floating depth is reached.
      if (ny <= WATER_Y - SWIM_DEPTH) { ny = WATER_Y - SWIM_DEPTH; this.vel.y = 0; }
      this.onGround = false;
    } else if (ny <= g) {
      ny = g; this.vel.y = 0; this.onGround = true;
    } else if (this.swimming && g - ny < 1.6) {
      ny = g; this.onGround = true; // climb out onto the beach / quay
    } else if (ny - g < 0.25 && this.vel.y <= 0) {
      ny = g; this.vel.y = 0; this.onGround = true; // step down kerbs
    } else {
      this.onGround = false;
    }
    this.pos.set(nx, ny, nz);
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    const m = this.model;
    m.state = this.swimming ? 'swim' : !this.onGround ? 'jump' : this.speed > 4 ? 'run' : this.speed > 0.3 ? 'walk' : 'idle';
    m.animate(dt, this.speed);
    this.syncModel();
  }

  syncModel() {
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
  }
}
