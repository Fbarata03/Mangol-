import * as THREE from 'three';
import { rng, type BuildingSpec, type Road } from '@mangole/shared';
import { GeoBuilder } from './GeoBuilder.ts';
import { facadeTextures, shopSignAtlas, SIGN_COLS, SIGN_ROWS } from './textures.ts';

const CHUNK = 160;
const FLOOR = 3.4;

interface Chunk { key: string; cx: number; cz: number; specs: BuildingSpec[]; mesh?: THREE.Mesh; signs?: THREE.Mesh; detail?: boolean }
type Side = 'x0' | 'x1' | 'z0' | 'z1';

/**
 * World streaming for buildings: specs are cheap data, meshes are only built for chunks near
 * the camera and disposed again when far away. Near chunks get detail (rooftop water tanks,
 * balconies, AC units, zinc / tile roofs); far chunks get plain boxes (LOD). Ground-floor shops
 * get illuminated signs on the side that faces the street.
 */
export class CityChunks {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  readonly signMaterial: THREE.MeshLambertMaterial;
  private chunks = new Map<string, Chunk>();
  range = 700;
  detailRange = 260;
  shadows = true;

  constructor(buildings: BuildingSpec[], private roads: Road[] = []) {
    const { map, emissive } = facadeTextures();
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, map, emissiveMap: emissive, emissive: 0xffffff, emissiveIntensity: 0 });
    const atlas = shopSignAtlas();
    this.signMaterial = new THREE.MeshLambertMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0, side: THREE.DoubleSide });
    for (const b of buildings) {
      const cx = Math.floor(b.x / CHUNK), cz = Math.floor(b.z / CHUNK);
      const key = `${cx},${cz}`;
      let c = this.chunks.get(key);
      if (!c) this.chunks.set(key, (c = { key, cx, cz, specs: [] }));
      c.specs.push(b);
    }
    this.group.name = 'city-chunks';
  }

  get builtCount() { let n = 0; for (const c of this.chunks.values()) if (c.mesh) n++; return n; }
  get totalCount() { return this.chunks.size; }

  /** Call every frame; builds at most `budget` chunks per call to avoid frame spikes. */
  update(x: number, z: number, budget = 2) {
    const todo: [number, Chunk, boolean][] = [];
    for (const c of this.chunks.values()) {
      const d = Math.hypot((c.cx + 0.5) * CHUNK - x, (c.cz + 0.5) * CHUNK - z);
      const wantDetail = d < this.detailRange;
      if (d < this.range) {
        if (!c.mesh || c.detail !== wantDetail) todo.push([d, c, wantDetail]);
      } else if (c.mesh && d > this.range * 1.2) {
        this.dispose(c);
      }
    }
    todo.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(budget, todo.length); i++) this.build(todo[i][1], todo[i][2]);
  }

  private dispose(c: Chunk) {
    for (const m of [c.mesh, c.signs]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    c.mesh = c.signs = undefined;
  }

  /** Which facade faces the nearest street (shops, signs and balconies go there). */
  private streetSide(b: BuildingSpec): Side {
    let best: Side = 'z1', bd = 30;
    for (const r of this.roads) {
      if (r.ax === r.bx) {
        if (b.z < Math.min(r.az, r.bz) || b.z > Math.max(r.az, r.bz)) continue;
        const d0 = Math.abs(b.x - b.w / 2 - r.ax), d1 = Math.abs(b.x + b.w / 2 - r.ax);
        if (r.ax < b.x && d0 < bd) { bd = d0; best = 'x0'; }
        if (r.ax > b.x && d1 < bd) { bd = d1; best = 'x1'; }
      } else {
        if (b.x < Math.min(r.ax, r.bx) || b.x > Math.max(r.ax, r.bx)) continue;
        const d0 = Math.abs(b.z - b.d / 2 - r.az), d1 = Math.abs(b.z + b.d / 2 - r.az);
        if (r.az < b.z && d0 < bd) { bd = d0; best = 'z0'; }
        if (r.az > b.z && d1 < bd) { bd = d1; best = 'z1'; }
      }
    }
    return best;
  }

  /** A vertical rectangle on a facade, offset slightly outwards. */
  private facadeQuad(g: GeoBuilder, b: BuildingSpec, side: Side, along: number, width: number, y0: number, h: number, out: number, color: number, uv?: [number, number, number, number]) {
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const y1 = y0 + h, hw = width / 2;
    switch (side) {
      case 'z1': { const z = z1 + out, c = b.x + along; g.quad([[c - hw, y0, z], [c + hw, y0, z], [c + hw, y1, z], [c - hw, y1, z]], [0, 0, 1], color, uv); break; }
      case 'z0': { const z = z0 - out, c = b.x + along; g.quad([[c + hw, y0, z], [c - hw, y0, z], [c - hw, y1, z], [c + hw, y1, z]], [0, 0, -1], color, uv); break; }
      case 'x1': { const x = x1 + out, c = b.z + along; g.quad([[x, y0, c + hw], [x, y0, c - hw], [x, y1, c - hw], [x, y1, c + hw]], [1, 0, 0], color, uv); break; }
      case 'x0': { const x = x0 - out, c = b.z + along; g.quad([[x, y0, c - hw], [x, y0, c + hw], [x, y1, c + hw], [x, y1, c - hw]], [-1, 0, 0], color, uv); break; }
    }
  }

  /** Small box protruding from a facade (balconies, AC units). */
  private facadeBox(g: GeoBuilder, b: BuildingSpec, side: Side, along: number, y: number, w: number, h: number, depth: number, color: number) {
    const isZ = side === 'z0' || side === 'z1';
    const sign = side === 'z1' || side === 'x1' ? 1 : -1;
    const cx = isZ ? b.x + along : b.x + sign * (b.w / 2 + depth / 2);
    const cz = isZ ? b.z + sign * (b.d / 2 + depth / 2) : b.z + along;
    g.box(cx, y, cz, isZ ? w : depth, h, isZ ? depth : w, color);
  }

  private build(c: Chunk, detail: boolean) {
    this.dispose(c);
    const g = new GeoBuilder();
    const signs = new GeoBuilder();
    for (const b of c.specs) {
      const floors = Math.max(1, Math.round(b.h / FLOOR));
      const h = b.style === 'bairro' ? b.h : floors * FLOOR;
      const rand = rng(b.seed);
      const uv = b.style === 'bairro' ? { u: 0.06, v: 0.06 } : { u: 1 / (4 * 4.2), v: 1 / (4 * FLOOR), off: Math.floor(rand() * 4) / 4 };
      g.box(b.x, 0.16, b.z, b.w, h, b.d, b.color, uv);
      const side = this.streetSide(b);
      const front = side === 'z0' || side === 'z1' ? b.w : b.d;

      if (b.style === 'bairro') {
        // Zinc sheet roof overhanging the walls + a door, sometimes a painted kitanda sign.
        g.box(b.x, h + 0.16, b.z, b.w + 0.5, 0.12, b.d + 0.5, rand() < 0.3 ? 0x8b5a3c : 0x9aa3a8);
        this.facadeQuad(g, b, side, 0, 0.9, 0.16, 2, 0.03, 0x4a3426);
        if (rand() < 0.25) this.sign(signs, b, side, front, 2.3, rand);
        continue;
      }
      const shops = b.style === 'colonial' || b.style === 'mixed';
      if (shops) {
        g.box(b.x, 0.16, b.z, b.w + 0.3, 3, b.d + 0.3, 0xe8e0d0, { u: 0.25, v: 0.12 });
        if (rand() < 0.7) this.sign(signs, b, side, front, 3.25, rand);
        // Awning over the shop entrance.
        if (rand() < 0.5) this.facadeBox(g, b, side, 0, 2.7, Math.min(front * 0.6, 6), 0.12, 1.4, [0xcc092f, 0x1e8449, 0x1f5fa8, 0xffcb00][Math.floor(rand() * 4)]);
      }
      if (!detail) continue;
      if (b.roof === 'tile') g.box(b.x, h + 0.16, b.z, b.w + 0.6, 0.5, b.d + 0.6, 0xb5523b);
      else g.box(b.x, h + 0.16, b.z, b.w, 0.6, b.d, 0xa8a49c); // parapet
      // Balconies on colonial buildings, AC units on the rest.
      for (let f = 1; f < floors; f++) {
        const y = 0.16 + f * FLOOR;
        if (b.style === 'colonial') {
          for (const a of [-front / 4, front / 4]) {
            this.facadeBox(g, b, side, a, y - 0.1, Math.min(2.6, front / 3), 0.12, 0.9, 0xd8d0c0);
            this.facadeBox(g, b, side, a, y, Math.min(2.6, front / 3), 0.9, 0.05, 0x3b3b3b); // railing (thin)
          }
        } else if (rand() < 0.35) {
          this.facadeBox(g, b, side, (rand() - 0.5) * front * 0.7, y + 0.6, 0.8, 0.55, 0.45, 0xe0e0e0);
        }
      }
      // Rooftop water tanks — a common sight across Luanda.
      const tanks = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < tanks; i++) {
        const tx = b.x + (rand() - 0.5) * (b.w - 3), tz = b.z + (rand() - 0.5) * (b.d - 3);
        g.box(tx, h + 0.76, tz, 1.6, 1.8, 1.6, rand() < 0.5 ? 0x2b4f8c : 0x2f2f2f);
      }
      if (b.style === 'towers') g.box(b.x, h + 0.76, b.z, b.w * 0.4, 3, b.d * 0.4, 0x9ea3a6);
    }
    const mesh = new THREE.Mesh(g.build(), this.material);
    mesh.castShadow = this.shadows && detail;
    mesh.receiveShadow = this.shadows;
    mesh.matrixAutoUpdate = false;
    c.mesh = mesh;
    c.detail = detail;
    this.group.add(mesh);
    if (!signs.empty) {
      c.signs = new THREE.Mesh(signs.build(), this.signMaterial);
      c.signs.matrixAutoUpdate = false;
      this.group.add(c.signs);
    }
  }

  private sign(g: GeoBuilder, b: BuildingSpec, side: Side, front: number, y: number, rand: () => number) {
    const cell = Math.floor(rand() * SIGN_COLS * SIGN_ROWS);
    const col = cell % SIGN_COLS, row = Math.floor(cell / SIGN_COLS);
    const u0 = col / SIGN_COLS, u1 = (col + 1) / SIGN_COLS, v1 = 1 - row / SIGN_ROWS, v0 = 1 - (row + 1) / SIGN_ROWS;
    const w = Math.min(front * 0.8, 6.5);
    this.facadeQuad(g, b, side, 0, w, y, w / 4.2, 0.2, 0xffffff, [u0, v0, u1, v1]);
  }
}
