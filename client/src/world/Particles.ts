import * as THREE from 'three';

/** Pooled billboard particles (smoke, fire, splashes, dust) rendered as one Points object. */
export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private next = 0;
  private c = new THREE.Color();

  constructor(scene: THREE.Scene, private count = 600) {
    this.pos = new Float32Array(count * 3).fill(-9999);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count).fill(1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const sprite = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const x = c.getContext('2d')!;
      const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = grd; x.fillRect(0, 0, 32, 32);
      return new THREE.CanvasTexture(c);
    })();
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, map: sprite, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.75 }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x: number, y: number, z: number, color: number, vx = 0, vy = 1.5, vz = 0, life = 1.6, spread = 0.4) {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.pos.set([x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread], i * 3);
    this.vel.set([vx + (Math.random() - 0.5) * 0.6, vy, vz + (Math.random() - 0.5) * 0.6], i * 3);
    this.c.setHex(color);
    this.col.set([this.c.r, this.c.g, this.c.b], i * 3);
    this.life[i] = life;
    this.maxLife[i] = life;
  }

  update(dt: number) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const o = i * 3;
      if (this.life[i] <= 0) { this.pos[o + 1] = -9999; continue; }
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      // fade by darkening towards black (additive-free cheap fade)
      const k = 1 - dt / this.maxLife[i] * 0.6;
      this.col[o] *= k; this.col[o + 1] *= k; this.col[o + 2] *= k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
