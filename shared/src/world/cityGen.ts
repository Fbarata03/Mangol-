import { rng, rectsOverlap, type Rect } from '../math.ts';
import type { AABB, BuildingSpec, CityMap, DistrictStyle, Road } from './types.ts';
import { districtAt } from './luanda.ts';

const SIDEWALK = 4;

interface StyleParams { minLot: number; maxLot: number; minH: number; maxH: number; gap: number; colors: number[]; roof: BuildingSpec['roof'][]; empty: number }
const STYLE: Record<DistrictStyle, StyleParams> = {
  towers:   { minLot: 24, maxLot: 46, minH: 28, maxH: 110, gap: 6, colors: [0x8fb3c9, 0xcfd8dc, 0x6f8fa8, 0xe8e2d6, 0x9aa7ad, 0x4f7187], roof: ['flat'], empty: 0.05 },
  colonial: { minLot: 14, maxLot: 26, minH: 8, maxH: 24, gap: 2, colors: [0xe9b9a4, 0xf1d18a, 0xd98c5f, 0xf4e6c8, 0xb7d3c0, 0xe7a7b6, 0xc9a26b], roof: ['flat', 'tile'], empty: 0.07 },
  mixed:    { minLot: 14, maxLot: 30, minH: 6, maxH: 36, gap: 3, colors: [0xd8c3a5, 0xbfae9a, 0xe0cda9, 0xa9b8a2, 0xd9a273, 0xc0c4c8], roof: ['flat'], empty: 0.08 },
  bairro:   { minLot: 6, maxLot: 10, minH: 2.8, maxH: 4.6, gap: 1.6, colors: [0xa89f91, 0xd36b4e, 0x5c8fbf, 0xe3c565, 0x9b9b9b, 0x7fae6f, 0xc98b67], roof: ['zinc'], empty: 0.1 },
  ilha:     { minLot: 10, maxLot: 18, minH: 3.5, maxH: 8, gap: 4, colors: [0xffffff, 0xf2e0b5, 0x4fa3c7, 0xf08a5d, 0x7bc6a4], roof: ['flat', 'zinc'], empty: 0.15 },
  port:     { minLot: 0, maxLot: 0, minH: 0, maxH: 0, gap: 0, colors: [0xaaaaaa], roof: ['flat'], empty: 1 },
};

function roadSpans(r: Road) {
  return { x0: Math.min(r.ax, r.bx), x1: Math.max(r.ax, r.bx), z0: Math.min(r.az, r.bz), z1: Math.max(r.az, r.bz) };
}
export const isVertical = (r: Road) => r.ax === r.bx;

/** Split every land rect into blocks along the roads that cross it. */
export function computeBlocks(map: CityMap): Rect[] {
  const blocks: Rect[] = [];
  for (const land of map.land) {
    const xs = new Map<number, number>([[land.x0, 0], [land.x1, 0]]);
    const zs = new Map<number, number>([[land.z0, 0], [land.z1, 0]]);
    for (const r of map.roads) {
      const s = roadSpans(r);
      if (isVertical(r)) {
        if (r.ax > land.x0 && r.ax < land.x1 && s.z1 > land.z0 && s.z0 < land.z1) xs.set(r.ax, Math.max(xs.get(r.ax) ?? 0, r.width / 2));
      } else if (r.az > land.z0 && r.az < land.z1 && s.x1 > land.x0 && s.x0 < land.x1) {
        zs.set(r.az, Math.max(zs.get(r.az) ?? 0, r.width / 2));
      }
    }
    const xk = [...xs.keys()].sort((a, b) => a - b);
    const zk = [...zs.keys()].sort((a, b) => a - b);
    const pad = (hw: number) => (hw > 0 ? hw + SIDEWALK : 3);
    for (let i = 0; i < xk.length - 1; i++) for (let j = 0; j < zk.length - 1; j++) {
      const b = { x0: xk[i] + pad(xs.get(xk[i])!), x1: xk[i + 1] - pad(xs.get(xk[i + 1])!), z0: zk[j] + pad(zs.get(zk[j])!), z1: zk[j + 1] - pad(zs.get(zk[j + 1])!) };
      if (b.x1 - b.x0 > 8 && b.z1 - b.z0 > 8) blocks.push(b);
    }
  }
  return blocks;
}

/** Binary space partition of a block into building lots. */
function subdivide(r: Rect, p: StyleParams, rand: () => number, out: Rect[]) {
  const w = r.x1 - r.x0, d = r.z1 - r.z0;
  if (w <= p.maxLot && d <= p.maxLot) { out.push(r); return; }
  const splitX = w > d;
  const len = splitX ? w : d;
  const cut = (splitX ? r.x0 : r.z0) + len * (0.35 + rand() * 0.3);
  const g = p.gap / 2;
  if (splitX) {
    if (cut - g - r.x0 >= p.minLot) subdivide({ ...r, x1: cut - g }, p, rand, out);
    if (r.x1 - (cut + g) >= p.minLot) subdivide({ ...r, x0: cut + g }, p, rand, out);
  } else {
    if (cut - g - r.z0 >= p.minLot) subdivide({ ...r, z1: cut - g }, p, rand, out);
    if (r.z1 - (cut + g) >= p.minLot) subdivide({ ...r, z0: cut + g }, p, rand, out);
  }
}

/** Large blocks only keep a ring of buildings along the streets (inner courtyards stay open). */
function perimeterBand(b: Rect, depth: number): Rect[] {
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (w < depth * 2.4 || d < depth * 2.4) return [b];
  return [
    { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z0 + depth },
    { x0: b.x0, z0: b.z1 - depth, x1: b.x1, z1: b.z1 },
    { x0: b.x0, z0: b.z0 + depth + 3, x1: b.x0 + depth, z1: b.z1 - depth - 3 },
    { x0: b.x1 - depth, z0: b.z0 + depth + 3, x1: b.x1, z1: b.z1 - depth - 3 },
  ];
}

export function generateBuildings(map: CityMap): BuildingSpec[] {
  const rand = rng(map.seed);
  const out: BuildingSpec[] = [];
  for (const block of computeBlocks(map)) {
    const cx = (block.x0 + block.x1) / 2, cz = (block.z0 + block.z1) / 2;
    const style = districtAt(map, cx, cz)?.style ?? 'mixed';
    const p = STYLE[style];
    if (p.empty >= 1) continue;
    const bands = style === 'bairro' ? [block] : perimeterBand(block, p.maxLot);
    const lots: Rect[] = [];
    for (const band of bands) subdivide(band, p, rand, lots);
    for (const lot of lots) {
      if (map.reserved.some(r => rectsOverlap(r, lot))) continue;
      if (rand() < p.empty) continue;
      const inset = style === 'bairro' ? 0.4 : 1;
      const x0 = lot.x0 + inset, x1 = lot.x1 - inset, z0 = lot.z0 + inset, z1 = lot.z1 - inset;
      // Towers get taller close to the bay, like the real Marginal skyline.
      let h = p.minH + rand() ** 1.6 * (p.maxH - p.minH);
      if (style === 'towers') h *= 0.6 + 0.6 * (1 - Math.min(1, (cz + 160) / 160));
      out.push({
        x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: Math.max(2.6, h),
        style, color: p.colors[Math.floor(rand() * p.colors.length)],
        roof: p.roof[Math.floor(rand() * p.roof.length)], seed: Math.floor(rand() * 1e9),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- road graph

export interface RoadNode { id: number; x: number; z: number; edges: number[] }
export interface RoadEdge { id: number; a: number; b: number; road: Road; len: number }
export interface RoadGraph { nodes: RoadNode[]; edges: RoadEdge[] }

export function buildRoadGraph(map: CityMap): RoadGraph {
  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];
  const key = new Map<string, number>();
  const nodeAt = (x: number, z: number) => {
    const k = `${Math.round(x)},${Math.round(z)}`;
    let id = key.get(k);
    if (id === undefined) { id = nodes.length; nodes.push({ id, x, z, edges: [] }); key.set(k, id); }
    return id;
  };
  for (const r of map.roads) {
    const s = roadSpans(r);
    const v = isVertical(r);
    const ts = new Set<number>([v ? s.z0 : s.x0, v ? s.z1 : s.x1]);
    for (const o of map.roads) {
      if (o === r || isVertical(o) === v) continue;
      const os = roadSpans(o);
      if (v) { if (o.az >= s.z0 && o.az <= s.z1 && r.ax >= os.x0 && r.ax <= os.x1) ts.add(o.az); }
      else if (o.ax >= s.x0 && o.ax <= s.x1 && r.az >= os.z0 && r.az <= os.z1) ts.add(o.ax);
    }
    const sorted = [...ts].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = v ? nodeAt(r.ax, sorted[i]) : nodeAt(sorted[i], r.az);
      const b = v ? nodeAt(r.ax, sorted[i + 1]) : nodeAt(sorted[i + 1], r.az);
      if (a === b) continue;
      const e: RoadEdge = { id: edges.length, a, b, road: r, len: Math.abs(sorted[i + 1] - sorted[i]) };
      edges.push(e);
      nodes[a].edges.push(e.id);
      nodes[b].edges.push(e.id);
    }
  }
  return { nodes, edges };
}

/** Traffic light state, deterministic from (shared) game time so all clients agree. */
export type Light = 'green' | 'yellow' | 'red';
export const LIGHT_CYCLE = 22;
export function lightState(nodeId: number, time: number, vertical: boolean): Light {
  const t = (time + nodeId * 3.7) % LIGHT_CYCLE;
  const phase = vertical ? t : (t + LIGHT_CYCLE / 2) % LIGHT_CYCLE;
  return phase < 8 ? 'green' : phase < 10.5 ? 'yellow' : 'red';
}
export const hasTrafficLight = (n: RoadNode) => n.edges.length >= 4;

// ---------------------------------------------------------------- props & colliders

export interface Container { x: number; z: number; color: number; stack: number }
export function portContainers(map: CityMap): Container[] {
  const rand = rng(map.seed + 7);
  const colors = [0xc0392b, 0x2471a3, 0x1e8449, 0xd4ac0d, 0x7d3c98, 0xe67e22, 0x566573];
  const out: Container[] = [];
  for (let row = 0; row < 5; row++) for (let col = 0; col < 8; col++) {
    if (rand() < 0.2) continue;
    out.push({ x: 640 + col * 18, z: -125 + row * 22, color: colors[Math.floor(rand() * colors.length)], stack: 1 + Math.floor(rand() * 3) });
  }
  return out;
}

/** Fortress walls as AABBs: a square curtain wall with a gate on the south side. */
export function fortressWalls(rect: Rect): AABB[] {
  const t = 4, h = 9, gate = 14, mx = (rect.x0 + rect.x1) / 2;
  return [
    { x0: rect.x0, z0: rect.z0, x1: rect.x1, z1: rect.z0 + t, h },
    { x0: rect.x0, z0: rect.z0, x1: rect.x0 + t, z1: rect.z1, h },
    { x0: rect.x1 - t, z0: rect.z0, x1: rect.x1, z1: rect.z1, h },
    { x0: rect.x0, z0: rect.z1 - t, x1: mx - gate / 2, z1: rect.z1, h },
    { x0: mx + gate / 2, z0: rect.z1 - t, x1: rect.x1, z1: rect.z1, h },
    ...[[rect.x0, rect.z0], [rect.x1, rect.z0], [rect.x0, rect.z1], [rect.x1, rect.z1]]
      .map(([x, z]) => ({ x0: x - 7, z0: z - 7, x1: x + 7, z1: z + 7, h: h + 1 })),
  ];
}

export interface CircleHit { x: number; z: number; hit: boolean; nx: number; nz: number }

export class ColliderGrid {
  private cells = new Map<number, AABB[]>();
  readonly all: AABB[] = [];
  private scratch: AABB[] = [];
  private stamp = new Map<AABB, number>();
  private qid = 0;
  constructor(private cell = 32) {}
  private k(cx: number, cz: number) { return (cx + 2048) * 4096 + (cz + 2048); }
  add(b: AABB) {
    this.all.push(b);
    for (let cx = Math.floor(b.x0 / this.cell); cx <= Math.floor(b.x1 / this.cell); cx++)
      for (let cz = Math.floor(b.z0 / this.cell); cz <= Math.floor(b.z1 / this.cell); cz++) {
        const key = this.k(cx, cz);
        let arr = this.cells.get(key);
        if (!arr) this.cells.set(key, (arr = []));
        arr.push(b);
      }
  }
  query(x: number, z: number, r: number, out: AABB[] = this.scratch): AABB[] {
    out.length = 0;
    const q = ++this.qid;
    for (let cx = Math.floor((x - r) / this.cell); cx <= Math.floor((x + r) / this.cell); cx++)
      for (let cz = Math.floor((z - r) / this.cell); cz <= Math.floor((z + r) / this.cell); cz++) {
        const arr = this.cells.get(this.k(cx, cz));
        if (arr) for (const b of arr) if (this.stamp.get(b) !== q) { this.stamp.set(b, q); out.push(b); }
      }
    return out;
  }
  /** Push a circle out of any box it overlaps. Boxes lower than `y` are ignored. */
  resolveCircle(x: number, z: number, r: number, y = 0): CircleHit {
    let hit = false, nx = 0, nz = 0;
    for (const b of this.query(x, z, r)) {
      if (y >= b.h) continue;
      const px = Math.max(b.x0, Math.min(x, b.x1));
      const pz = Math.max(b.z0, Math.min(z, b.z1));
      let dx = x - px, dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        dx /= d; dz /= d;
        x = px + dx * r; z = pz + dz * r;
      } else {
        // Centre inside the box: push out along the shallowest axis.
        const pen = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
        const m = Math.min(...pen);
        const i = pen.indexOf(m);
        dx = i === 0 ? -1 : i === 1 ? 1 : 0;
        dz = i === 2 ? -1 : i === 3 ? 1 : 0;
        x += dx * (m + r); z += dz * (m + r);
      }
      nx += dx; nz += dz;
    }
    const l = Math.hypot(nx, nz) || 1;
    return { x, z, hit, nx: nx / l, nz: nz / l };
  }
}

/** Everything solid in the city, shared by client (physics) and server (validation). */
export function buildColliders(map: CityMap, buildings: BuildingSpec[]): ColliderGrid {
  const grid = new ColliderGrid();
  for (const b of buildings) grid.add({ x0: b.x - b.w / 2, z0: b.z - b.d / 2, x1: b.x + b.w / 2, z1: b.z + b.d / 2, h: b.h });
  const fort = map.landmarks.find(l => l.kind === 'fortress');
  if (fort?.rect) for (const w of fortressWalls(fort.rect)) grid.add(w);
  for (const c of portContainers(map)) grid.add({ x0: c.x - 6.1, z0: c.z - 1.25, x1: c.x + 6.1, z1: c.z + 1.25, h: 2.6 * c.stack });
  const mem = map.landmarks.find(l => l.kind === 'memorial');
  if (mem) grid.add({ x0: mem.x - 9, z0: mem.z - 9, x1: mem.x + 9, z1: mem.z + 9, h: 60 });
  const ind = map.landmarks.find(l => l.id === 'independencia');
  if (ind) grid.add({ x0: ind.x - 4, z0: ind.z - 4, x1: ind.x + 4, z1: ind.z + 4, h: 12 });
  return grid;
}
