import type { Rect } from '../math.ts';
import type { GeoPoint } from '../geo.ts';

export type RoadKind = 'avenue' | 'street';
export interface Road { id: string; name: string; ax: number; az: number; bx: number; bz: number; width: number; kind: RoadKind }

export type DistrictStyle = 'towers' | 'colonial' | 'mixed' | 'bairro' | 'ilha' | 'port';
export interface DistrictZone { name: string; rect: Rect; style: DistrictStyle }

export type LandmarkKind = 'fortress' | 'market' | 'square' | 'memorial' | 'port' | 'beach' | 'promenade' | 'church';
export interface Landmark { id: string; name: string; x: number; z: number; kind: LandmarkKind; rect?: Rect; description: string }

export interface CityMap {
  id: string;
  name: string;
  geoOrigin: GeoPoint;
  seed: number;
  bounds: Rect;
  land: Rect[];
  roads: Road[];
  districts: DistrictZone[];
  /** Areas where no procedural buildings are placed (squares, landmarks, parks). */
  reserved: Rect[];
  landmarks: Landmark[];
  spawn: { x: number; z: number; yaw: number };
}

export interface BuildingSpec {
  x: number; z: number; w: number; d: number; h: number;
  style: DistrictStyle;
  color: number;
  roof: 'flat' | 'zinc' | 'tile';
  seed: number;
}

export interface AABB { x0: number; z0: number; x1: number; z1: number; h: number }
