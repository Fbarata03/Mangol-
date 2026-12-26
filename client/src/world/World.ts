import {
  type BuildingSpec, type CityMap, type ColliderGrid, type RoadGraph, type Rect,
  buildColliders, buildRoadGraph, computeBlocks, generateBuildings, isLand, districtAt,
} from '@mangole/shared';

export const WATER_Y = -0.55;
export const ROAD_Y = 0.04;
export const SIDEWALK_Y = 0.16;

/** Gameplay-facing view of a city: collision, ground height, districts. */
export class World {
  readonly buildings: BuildingSpec[];
  readonly graph: RoadGraph;
  readonly colliders: ColliderGrid;
  private slabs: Rect[];
  /** Extra walkable floors (house interiors), checked before land/sea. */
  private floors: { r: Rect; y: number; label: string }[] = [];

  constructor(readonly map: CityMap) {
    this.buildings = generateBuildings(map);
    this.graph = buildRoadGraph(map);
    this.colliders = buildColliders(map, this.buildings);
    this.slabs = computeBlocks(map).map(b => ({ x0: b.x0 - 3.7, z0: b.z0 - 3.7, x1: b.x1 + 3.7, z1: b.z1 + 3.7 }));
    this.slabs.push({ x0: -650, z0: -179.5, x1: 800, z1: -169.5 }); // promenade
  }

  addFloor(r: Rect, y: number, label: string) { this.floors.push({ r, y, label }); }
  floorAt(x: number, z: number) { return this.floors.find(f => x >= f.r.x0 && x <= f.r.x1 && z >= f.r.z0 && z <= f.r.z1); }

  isLand(x: number, z: number) { return isLand(this.map, x, z) || !!this.floorAt(x, z); }

  /** Height of the walkable surface, or WATER_Y if over the sea. */
  groundY(x: number, z: number): number {
    const f = this.floorAt(x, z);
    if (f) return f.y;
    if (!this.isLand(x, z)) return WATER_Y;
    for (const s of this.slabs) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return SIDEWALK_Y;
    return ROAD_Y;
  }

  districtName(x: number, z: number) {
    const f = this.floorAt(x, z);
    if (f) return f.label;
    if (!this.isLand(x, z)) return z < -180 && z > -500 ? 'Baía de Luanda' : 'Oceano Atlântico';
    return districtAt(this.map, x, z)?.name ?? this.map.name;
  }

  roadName(x: number, z: number): string | undefined {
    for (const r of this.map.roads) {
      const hw = r.width / 2 + 1;
      if (x >= Math.min(r.ax, r.bx) - hw && x <= Math.max(r.ax, r.bx) + hw && z >= Math.min(r.az, r.bz) - hw && z <= Math.max(r.az, r.bz) + hw) return r.name;
    }
    return undefined;
  }

  /** Is the straight segment between two points blocked by a building at height y? */
  blocked(x: number, z: number, y: number): boolean {
    for (const b of this.colliders.query(x, z, 0.5)) if (y < b.h && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
    return false;
  }

  clampToBounds(p: { x: number; z: number }) {
    if (this.floorAt(p.x, p.z)) return; // interiors live outside the city bounds
    const b = this.map.bounds;
    p.x = Math.max(b.x0, Math.min(b.x1, p.x));
    p.z = Math.max(b.z0, Math.min(b.z1, p.z));
  }
}

export { buildRoadGraph };
