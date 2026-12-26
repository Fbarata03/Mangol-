import * as THREE from 'three';

/**
 * Minimal mesh writer: accumulates quads/boxes with per-vertex colour and UVs into a single
 * BufferGeometry. Much cheaper than creating and merging thousands of BoxGeometries.
 */
export class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  private c = new THREE.Color();

  quad(
    p: [number, number, number][], n: [number, number, number], color: number,
    uv: [number, number, number, number] = [0.01, 0.01, 0.01, 0.01],
  ) {
    const base = this.pos.length / 3;
    this.c.setHex(color);
    const uvs = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    for (let i = 0; i < 4; i++) {
      this.pos.push(...p[i]);
      this.nor.push(...n);
      this.uv.push(...uvs[i]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Axis-aligned box. `wallUV` scales wall UVs (texture units per metre); roof gets a flat texel. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, wallUV?: { u: number; v: number; off?: number }, bottom = false) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    const off = wallUV?.off ?? 0;
    const U = (len: number): [number, number, number, number] => wallUV ? [off, 0, off + len * wallUV.u, h * wallUV.v] : [0.01, 0.01, 0.01, 0.01];
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], color, U(w));
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], color, U(w));
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], color, U(d));
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], color, U(d));
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], color);
    if (bottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], color);
  }

  /** Flat horizontal rectangle at height y. */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, color: number, uvScale = 0) {
    const uv: [number, number, number, number] = uvScale ? [x0 * uvScale, z1 * uvScale, x1 * uvScale, z0 * uvScale] : [0.01, 0.01, 0.01, 0.01];
    this.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], color, uv);
  }

  get empty() { return this.idx.length === 0; }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}
