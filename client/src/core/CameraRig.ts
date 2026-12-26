import * as THREE from 'three';
import { clamp, lerpAngle } from '@mangole/shared';
import type { Input } from './Input.ts';
import type { World } from '../world/World.ts';

/**
 * Third-person orbit camera. Mouse rotates; in vehicles it swings back behind the car after
 * a short idle time. The camera is pulled in when a building is between it and the player.
 */
export class CameraRig {
  yaw = 0;
  pitch = 0.28;
  distance = 5.5;
  private targetDistance = 5.5;
  private idle = 0;
  private current = new THREE.Vector3();
  private lookAt = new THREE.Vector3();
  sensitivity = 1;
  invertY = false;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  update(dt: number, input: Input, target: THREE.Vector3, world: World, opts: { vehicleYaw?: number; vehicleSpeed?: number; height?: number; baseDistance?: number; followYaw?: number; followSpeed?: number }) {
    const k = 0.0025 * this.sensitivity;
    // No mouse? Q / C rotate the camera from the keyboard.
    const keyTurn = (input.isDown('KeyQ') ? 1 : 0) - (input.isDown('KeyC') ? 1 : 0);
    if (keyTurn) { this.yaw += keyTurn * dt * 2.2; this.idle = 0; }
    else if (input.mouseDX || input.mouseDY) this.idle = 0; else this.idle += dt;
    this.yaw -= input.mouseDX * k;
    this.pitch = clamp(this.pitch + input.mouseDY * k * (this.invertY ? -1 : 1), -0.35, 1.2);
    if (input.wheel) this.targetDistance = clamp(this.targetDistance + input.wheel * 0.8, 2.5, 18);

    const base = opts.baseDistance ?? 5.5;
    const want = Math.max(this.targetDistance, base);
    if (opts.vehicleYaw !== undefined && this.idle > 1.2 && (opts.vehicleSpeed ?? 0) > 2) {
      // Behind the vehicle: camera yaw looks along the heading (+π because yaw 0 looks at -z).
      this.yaw = lerpAngle(this.yaw, opts.vehicleYaw + Math.PI, Math.min(1, dt * 2.5));
      this.pitch += (0.22 - this.pitch) * Math.min(1, dt);
    } else if (opts.followYaw !== undefined && this.idle > 2 && (opts.followSpeed ?? 0) > 1) {
      // On foot: drift behind the player only when walking roughly away from the camera
      // (camera-relative controls would otherwise spin it in circles).
      const behind = opts.followYaw + Math.PI;
      const off = Math.atan2(Math.sin(behind - this.yaw), Math.cos(behind - this.yaw));
      if (Math.abs(off) < 1.3) this.yaw = lerpAngle(this.yaw, behind, Math.min(1, dt * 0.9));
    }

    const h = opts.height ?? 1.6;
    this.lookAt.set(target.x, target.y + h, target.z);
    const cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);

    // Pull the camera in if something solid is in the way.
    let d = want;
    for (let s = 0.8; s < want; s += 0.5) {
      const px = this.lookAt.x + dir.x * s, py = this.lookAt.y + dir.y * s, pz = this.lookAt.z + dir.z * s;
      if (world.blocked(px, pz, py)) { d = Math.max(1.2, s - 0.6); break; }
    }
    this.distance += (d - this.distance) * Math.min(1, dt * (d < this.distance ? 20 : 4));

    const desired = this.lookAt.clone().addScaledVector(dir, this.distance);
    desired.y = Math.max(desired.y, target.y + 0.4);
    if (this.current.lengthSq() === 0) this.current.copy(desired);
    this.current.lerp(desired, Math.min(1, dt * 18));
    this.camera.position.copy(this.current);
    this.camera.lookAt(this.lookAt);
  }

  snap() { this.current.set(0, 0, 0); }
}
