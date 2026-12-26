import * as THREE from 'three';
import { CLOTH_COLORS, HAIR_COLORS, SKIN_TONES, type CharacterLook } from '@mangole/shared';
import { waxPrintTexture } from '../world/textures.ts';
import { mergeByMaterial } from '../core/merge.ts';

export type AnimState = 'idle' | 'walk' | 'run' | 'jump' | 'swim' | 'drive' | 'down' | 'dance' | 'wave' | 'sit' | 'inside';
export const ANIM_IDS: AnimState[] = ['idle', 'walk', 'run', 'jump', 'swim', 'drive', 'down', 'dance', 'wave', 'sit', 'inside'];

// Shared geometry/material caches: dozens of pedestrians reuse the same buffers.
const geoCache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
};
/** Capsule (rounded limb) hanging down from its pivot, or centred at `oy`. */
const capsule = (r: number, len: number, oy: number, sx = 1, sz = 1) =>
  cached(`c${r},${len},${oy},${sx},${sz}`, () => new THREE.CapsuleGeometry(r, len, 3, 8).scale(sx, 1, sz).translate(0, oy, 0));
const sphere = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, wSeg = 10, hSeg = 8, phiLen = Math.PI) =>
  cached(`s${r},${sx},${sy},${sz},${x},${y},${z},${phiLen}`, () => new THREE.SphereGeometry(r, wSeg, hSeg, 0, Math.PI * 2, 0, phiLen).scale(sx, sy, sz).translate(x, y, z));
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  cached(`b${w},${h},${d},${x},${y},${z}`, () => new THREE.BoxGeometry(w, h, d).translate(x, y, z));

const matCache = new Map<string, THREE.Material>();
const mat = (color: number, pattern = -1) => {
  const k = `${color}:${pattern}`;
  let m = matCache.get(k);
  if (!m) {
    m = pattern >= 0 ? new THREE.MeshLambertMaterial({ map: waxPrintTexture(pattern) }) : new THREE.MeshLambertMaterial({ color });
    matCache.set(k, m);
  }
  return m;
};

/**
 * Procedural low-poly humanoid with rounded forms (capsules + spheres). Height ≈ 1.75 m, origin
 * at the feet. Animation is procedural (limb swing driven by speed) — nothing to download.
 * Limb parts are merged per material after building, so a character costs ~15 draw calls.
 */
export class CharacterModel {
  readonly root = new THREE.Group();
  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private foreL = new THREE.Group();
  private foreR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private shinL = new THREE.Group();
  private shinR = new THREE.Group();
  private phase = Math.random() * 10;
  state: AnimState = 'idle';

  constructor(public look: CharacterLook, private castShadow = true) {
    this.root.add(this.hips);
    this.build();
  }

  private get groups() {
    return [this.hips, this.torso, this.head, this.armL, this.armR, this.foreL, this.foreR, this.legL, this.legR, this.shinL, this.shinR];
  }

  setLook(look: CharacterLook) {
    this.look = look;
    for (const g of this.groups) g.clear();
    this.build();
  }

  private add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material) {
    parent.add(new THREE.Mesh(geo, m));
  }

  private build() {
    const L = this.look;
    const fem = L.body === 1;
    const skin = mat(SKIN_TONES[L.skin]);
    const patterned = L.top === 2 || L.top === 4;
    const topMat = patterned ? mat(0, L.pattern) : L.top === 3 ? mat(0xcc092f) : mat(CLOTH_COLORS[L.topColor]);
    const bottomMat = L.bottom === 2 ? mat(0, (L.pattern + 1) % 4) : mat(CLOTH_COLORS[L.bottomColor]);
    const hairMat = mat(HAIR_COLORS[L.hairColor]);
    const shoeMat = mat(0x1d1d1d);
    const dress = L.top === 4;
    const sw = fem ? 0.155 : 0.175; // half shoulder width

    // ---- body
    this.hips.position.y = 0.93;
    this.hips.add(this.torso);
    this.add(this.torso, capsule(fem ? 0.135 : 0.15, 0.26, 0.29, fem ? 1.3 : 1.35, 0.72), topMat);
    if (fem) this.add(this.torso, sphere(0.11, 1.5, 0.7, 0.75, 0, 0.36, 0.045), topMat);
    if (L.top === 3) this.add(this.torso, capsule(0.152, 0.04, 0.38, 1.36, 0.73), mat(0x111111)); // jersey band
    if (L.top === 1 || L.top === 2) this.add(this.torso, box(0.12, 0.05, 0.05, 0, 0.5, 0.1), topMat); // collar
    this.add(this.hips, sphere(0.15, fem ? 1.35 : 1.2, 0.75, 0.85, 0, 0, 0, 10, 8), dress ? topMat : bottomMat);

    // ---- head
    this.head.position.y = 0.56;
    this.torso.add(this.head);
    this.add(this.head, capsule(0.045, 0.06, 0.04), skin); // neck
    this.add(this.head, sphere(0.118, 0.92, 1.1, 1.0, 0, 0.19, 0, 14, 10), skin);
    this.add(this.head, sphere(0.025, 1, 0.8, 1, 0, 0.17, 0.115, 6, 4), skin);           // nose
    this.add(this.head, sphere(0.04, 1.4, 0.45, 0.5, 0, 0.12, 0.098, 8, 4), mat(fem ? 0x4a1c1c : 0x2e1611)); // lips
    for (const s of [-1, 1]) {
      this.add(this.head, sphere(0.02, 1.2, 0.8, 0.6, s * 0.042, 0.215, 0.103, 6, 4), mat(0xf2efe8));
      this.add(this.head, sphere(0.011, 1, 1, 0.6, s * 0.042, 0.215, 0.112, 6, 4), mat(0x120c08));
      this.add(this.head, sphere(0.022, 0.6, 1, 0.8, s * 0.108, 0.19, 0, 6, 4), skin);   // ears
    }
    const cap = (scale = 1.07, y = 0.2) => sphere(0.118, 0.92 * scale, 1.1 * scale, scale, 0, y, -0.006, 14, 8, Math.PI * 0.55);
    switch (L.hair) {
      case 0: this.add(this.head, cap(), hairMat); break;                                    // curto
      case 1: this.add(this.head, cap(1.015), mat(darken(SKIN_TONES[L.skin]))); break;       // careca (sombra)
      case 2: {                                                                               // tranças
        this.add(this.head, cap(1.08), hairMat);
        for (let i = 0; i < 7; i++) {
          const a = -Math.PI * 0.75 + (i / 6) * Math.PI * 1.5;
          const b = new THREE.Mesh(capsule(0.017, fem ? 0.3 : 0.14, fem ? -0.16 : -0.07), hairMat);
          b.position.set(Math.sin(a) * 0.1, 0.24, Math.cos(a) * 0.1 - 0.035);
          if (Math.cos(a) < 0.3) this.head.add(b);
        }
        break;
      }
      case 3: this.add(this.head, new THREE.IcosahedronGeometry(0.2, 1).scale(1, 0.85, 0.95).translate(0, 0.27, -0.03), hairMat); break; // afro
      case 4:                                                                                // carrapitos
        this.add(this.head, cap(1.04), hairMat);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          this.add(this.head, sphere(0.03, 1, 1.2, 1, Math.sin(a) * 0.075, 0.31, Math.cos(a) * 0.075 - 0.01, 6, 4), hairMat);
        }
        break;
      case 5:                                                                                // lenço
        this.add(this.head, cap(1.16, 0.205), mat(0, (L.pattern + 2) % 4));
        this.add(this.head, sphere(0.07, 1.3, 0.9, 1, 0, 0.33, -0.05, 8, 6), mat(0, (L.pattern + 2) % 4));
        break;
      case 6:                                                                                // puff
        this.add(this.head, cap(1.05), hairMat);
        this.add(this.head, new THREE.IcosahedronGeometry(0.1, 1).translate(0, 0.36, -0.04), hairMat);
        break;
    }
    if (L.hat === 1) {
      const capMat = mat(CLOTH_COLORS[L.topColor === 1 ? 0 : 1]);
      this.add(this.head, cap(1.12, 0.21), capMat);
      this.add(this.head, sphere(0.1, 1, 0.12, 1.3, 0, 0.27, 0.1, 10, 4), capMat);
    } else if (L.hat === 2) {
      this.add(this.head, new THREE.CylinderGeometry(0.24, 0.24, 0.015, 16).translate(0, 0.29, 0), mat(0xd9bf7a));
      this.add(this.head, new THREE.CylinderGeometry(0.1, 0.12, 0.1, 12).translate(0, 0.34, 0), mat(0xd9bf7a));
    }

    // ---- arms (shoulder pivot → elbow pivot)
    const sleeve = L.top === 1 || L.top === 2;
    for (const [arm, fore, side] of [[this.armL, this.foreL, -1], [this.armR, this.foreR, 1]] as const) {
      arm.position.set(side * (sw + 0.055), 0.47, 0);
      this.torso.add(arm);
      this.add(arm, capsule(0.052, 0.2, -0.12), topMat);
      fore.position.y = -0.26;
      arm.add(fore);
      this.add(fore, capsule(0.044, 0.2, -0.12), sleeve ? topMat : skin);
      this.add(fore, sphere(0.045, 0.9, 1.2, 0.7, 0, -0.27, 0, 8, 6), skin);
    }
    // ---- legs (hip pivot → knee pivot)
    const bareShins = L.bottom === 1 || L.bottom === 2 || dress;
    for (const [leg, shin, side] of [[this.legL, this.shinL, -1], [this.legR, this.shinR, 1]] as const) {
      leg.position.set(side * (fem ? 0.09 : 0.095), -0.04, 0);
      this.hips.add(leg);
      this.add(leg, capsule(fem ? 0.07 : 0.072, 0.26, -0.19), bareShins && L.bottom !== 1 ? skin : bottomMat);
      shin.position.y = -0.4;
      leg.add(shin);
      this.add(shin, capsule(0.055, 0.28, -0.17), bareShins ? skin : bottomMat);
      this.add(shin, sphere(0.06, 1, 0.6, 1.8, 0, -0.43, 0.04, 8, 6), shoeMat);
    }
    if (L.bottom === 2 || dress) {
      this.add(this.hips, cached('skirt', () => new THREE.CylinderGeometry(0.17, 0.27, 0.58, 12, 1, true).translate(0, -0.3, 0)), dress ? topMat : bottomMat);
    }
    for (const g of this.groups) mergeByMaterial(g, this.castShadow);
    this.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = this.castShadow; });
  }

  /** speed in m/s drives the cycle frequency. */
  animate(dt: number, speed: number) {
    const s = this.state;
    const rate = s === 'run' ? 11 : s === 'walk' ? 7 : s === 'swim' ? 4 : s === 'dance' ? 8 : s === 'wave' ? 9 : 2;
    const speedScale = s === 'walk' || s === 'run' ? Math.max(0.6, speed / (s === 'run' ? 6 : 2)) : 1;
    this.phase += dt * rate * speedScale;
    const p = this.phase, sw = Math.sin(p);
    let legA = 0, armA = 0, lean = 0, bob = 0, knee = 0, elbow = 0.15, armSide = 0.06;
    this.root.rotation.x = 0;
    this.hips.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    switch (s) {
      case 'walk': legA = sw * 0.5; armA = -sw * 0.4; bob = Math.abs(Math.cos(p)) * 0.03; knee = Math.max(0, -Math.cos(p)) * 0.5; elbow = 0.25; break;
      case 'run': legA = sw * 0.95; armA = -sw * 0.85; lean = 0.2; bob = Math.abs(Math.cos(p)) * 0.07; knee = Math.max(0, -Math.cos(p)) * 1.2 + 0.2; elbow = 1.3; break;
      case 'jump': legA = 0.5; knee = 0.9; armA = -2.4; break;
      case 'swim': legA = sw * 0.3; break;
      case 'drive': legA = -1.45; knee = 1.45; armA = -1.1; elbow = 0.3; break;
      case 'sit': legA = -1.5; knee = 1.5; armA = -0.2; elbow = 0.6; break;
      case 'down': this.root.rotation.x = -Math.PI / 2; break;
      case 'dance': // kuduro-ish: bouncing, sharp arm moves, hip swing
        legA = sw * 0.35; knee = Math.abs(sw) * 0.6; armA = Math.sin(p * 2) * 1.3 - 1; elbow = 1.2 + Math.sin(p * 2) * 0.5;
        bob = Math.abs(sw) * 0.08; this.hips.rotation.y = Math.sin(p) * 0.45; this.head.rotation.z = Math.sin(p * 2) * 0.15; break;
      case 'wave': armA = Math.sin(p * 0.2) * 0.04; bob = Math.sin(p) * 0.004; break;
      default: armA = Math.sin(p) * 0.04; bob = Math.sin(p) * 0.006; this.head.rotation.y = Math.sin(p * 0.3) * 0.25; break;
    }
    this.legL.rotation.x = legA;
    this.legR.rotation.x = s === 'drive' || s === 'sit' ? legA : -legA;
    this.shinL.rotation.x = knee;
    this.shinR.rotation.x = s === 'walk' || s === 'run' ? Math.max(0, Math.cos(p)) * (s === 'run' ? 1.2 : 0.5) + (s === 'run' ? 0.2 : 0) : knee;
    const sym = s === 'jump' || s === 'drive' || s === 'dance';
    this.armL.rotation.set(s === 'swim' ? Math.sin(p) * 2.5 : armA, 0, -armSide);
    this.armR.rotation.set(s === 'swim' ? Math.sin(p + Math.PI) * 2.5 : sym ? (s === 'dance' ? Math.sin(p * 2 + Math.PI) * 1.3 - 1 : armA) : -armA, 0, armSide);
    if (s === 'wave') { this.armR.rotation.set(-2.9, 0, 0.3 + Math.sin(p) * 0.35); this.foreR.rotation.x = -0.3; }
    else { this.foreL.rotation.x = -elbow; this.foreR.rotation.x = -elbow; }
    this.torso.rotation.x = s === 'swim' ? 0 : lean;
    if (s === 'swim') this.root.rotation.x = 1.35;
    this.hips.position.y = (s === 'drive' || s === 'sit' ? 0.5 : 0.93) + bob;
  }
}

function darken(hex: number) {
  return new THREE.Color(hex).multiplyScalar(0.55).getHex();
}
