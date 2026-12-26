import * as THREE from 'three';
import { PLACES, PLACE_LOTS, type Place } from '@mangole/shared';
import { GeoBuilder } from '../world/GeoBuilder.ts';
import { makeLabel } from '../missions/Markers.ts';
import type { World } from '../world/World.ts';

export const PLACE_ICON: Record<Place['type'], string> = {
  atm: '🏧', fuel: '⛽', hospital: '🏥', dealer: '🚗', clothes: '👕', food: '🍲', house: '🏠', jobs: '💼', police: '🚓',
};
const COLOR: Record<Place['type'], string> = {
  atm: '#4fc3f7', fuel: '#ffb74d', hospital: '#ff5a6e', dealer: '#9ccc65', clothes: '#ce93d8', food: '#ffcb00', house: '#80deea', jobs: '#fff176', police: '#64b5f6',
};

/** 3D models for everyday-life places + their colliders + floating labels. */
export function buildPlaceProps(world: World, shadows: boolean): { group: THREE.Group; labels: { sprite: THREE.Sprite; place: Place }[] } {
  const group = new THREE.Group();
  group.name = 'life-places';
  const g = new GeoBuilder();
  const solid = (x: number, z: number, w: number, d: number, h: number) =>
    world.colliders.add({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, h });
  const [hospitalLot, dealerLot, fuelM, fuelS] = PLACE_LOTS;

  // Hospital: big white block, red cross, emergency canopy.
  {
    const cx = (hospitalLot.x0 + hospitalLot.x1) / 2, cz = (hospitalLot.z0 + hospitalLot.z1) / 2 + 12;
    g.box(cx, 0.16, cz, 110, 22, 90, 0xf2f2ee, { u: 1 / 16.8, v: 1 / 13.6 });
    g.box(cx, 22.16, cz, 111, 1.2, 91, 0xcfd5d8);
    g.box(cx, 0.16, cz - 50, 30, 4.5, 10, 0xffffff); // emergency canopy
    for (const [w, h] of [[10, 3], [3, 10]]) g.box(cx, 12, cz - 45.1, w, h, 0.3, 0xd4202c);
    solid(cx, cz, 110, 90, 22);
  }
  // Car dealer: glass showroom + forecourt (kept inside the lot, clear of the avenue).
  {
    const cx = (dealerLot.x0 + dealerLot.x1) / 2;
    g.box(cx, 0.16, 74, 128, 0.08, 124, 0x8e9599);
    g.box(cx, 0.16, 108, 80, 8, 36, 0x6aa9c9, { u: 0.25, v: 0.12 });
    g.box(cx, 8.16, 108, 82, 0.8, 38, 0xeeeeee);
    g.box(cx, 8.96, 90, 30, 3, 0.4, 0x1e8449); // sign board
    solid(cx, 108, 80, 36, 8);
  }
  // Fuel stations: canopy on pillars, pumps, small shop, price sign.
  for (const lot of [fuelM, fuelS]) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
    g.box(cx, 0.16, cz, lot.x1 - lot.x0 - 12, 0.06, lot.z1 - lot.z0 - 12, 0x9a9a9a);
    for (const [dx, dz] of [[-10, -6], [10, -6], [-10, 6], [10, 6]]) { g.box(cx + dx, 0.16, cz + dz, 0.5, 5.5, 0.5, 0xdddddd); solid(cx + dx, cz + dz, 0.6, 0.6, 5); }
    g.box(cx, 5.6, cz, 26, 0.9, 18, 0xffffff);
    g.box(cx, 5.6, cz, 26.2, 0.4, 18.2, 0xd35400);
    for (const dx of [-5, 5]) { g.box(cx + dx, 0.16, cz, 0.8, 1.7, 0.5, 0xd35400); solid(cx + dx, cz, 1, 0.7, 2); }
    g.box(cx + 22, 0.16, cz + 18, 12, 4, 8, 0xf4efe6, { u: 0.25, v: 0.25 });
    solid(cx + 22, cz + 18, 12, 8, 4);
    g.box(cx - 26, 0.16, cz - 20, 0.4, 9, 0.4, 0x666666);
    g.box(cx - 26, 7, cz - 20, 3, 3, 0.3, 0xd35400);
  }

  const labels: { sprite: THREE.Sprite; place: Place }[] = [];
  for (const p of PLACES) {
    const y = world.groundY(p.x, p.z);
    // All street-side places in the data sit on a sidewalk with the building block to the south (+z).
    switch (p.type) {
      case 'atm':
        g.box(p.x, y, p.z + 1.3, 1, 2.1, 0.7, 0x1565c0);
        g.box(p.x, y + 1.3, p.z + 0.94, 0.6, 0.4, 0.02, 0x9fd8ff);
        solid(p.x, p.z + 1.3, 1, 0.7, 2.1);
        break;
      case 'food': // roulotte with awning and plastic chairs
        g.box(p.x, y + 0.5, p.z - 2.4, 4.5, 2.4, 2.2, 0xf4efe6, { u: 0.5, v: 0.5 });
        g.box(p.x, y + 2.9, p.z - 1.2, 5, 0.12, 1.6, 0xcc092f);
        for (const dx of [-1.6, 0, 1.6]) for (const dz of [1.4, 2.6]) g.box(p.x + dx, y, p.z + dz, 0.45, 0.45, 0.45, dz > 2 ? 0xd32f2f : 0xfbc02d);
        g.box(p.x, y, p.z + 2, 1.4, 0.75, 0.8, 0xffffff);
        solid(p.x, p.z - 2.4, 4.5, 2.2, 3);
        break;
      case 'house':
        g.box(p.x, y, p.z + 2.4, 1.4, 2.4, 0.15, 0x5d4037);
        g.box(p.x + 1.4, y + 1.6, p.z + 2.35, 0.6, 0.4, 0.05, 0xffffff); // "vende-se / arrenda-se" plate
        break;
      case 'clothes': case 'jobs': case 'police':
        g.box(p.x, y, p.z + 2.2, 0.1, 2.4, 0.1, 0x444444);
        g.box(p.x, y + 2.4, p.z + 2.2, 2.6, 1, 0.12, p.type === 'police' ? 0x1a3c7a : p.type === 'jobs' ? 0xf9a825 : 0x8e24aa);
        break;
    }
    const label = makeLabel(`${PLACE_ICON[p.type]} ${p.name}`, '', COLOR[p.type]);
    label.position.set(p.x, y + (p.type === 'hospital' ? 6 : 3.4), p.z);
    label.scale.set(4.2, 1.05, 1);
    group.add(label);
    labels.push({ sprite: label, place: p });
  }
  const mesh = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  group.add(mesh);
  return { group, labels };
}
