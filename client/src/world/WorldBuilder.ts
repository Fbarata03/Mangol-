import * as THREE from 'three';
import {
  type CityMap, type RoadGraph, computeBlocks, districtAt, hasTrafficLight, isVertical, rng,
} from '@mangole/shared';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GeoBuilder } from './GeoBuilder.ts';
import { asphaltTexture, sandTexture, waterNormalTexture } from './textures.ts';

export interface StaticWorld {
  group: THREE.Group;
  water: THREE.Mesh;
  waterNormal: THREE.Texture;
  lampMaterial: THREE.MeshBasicMaterial;
  /** Solid props (tree trunks) the caller should add to the collision grid. */
  solids: { x: number; z: number; r: number }[];
}

const SIDEWALK = 4;

/** Builds everything that never changes: sea, land, roads, sidewalks, vegetation, street lamps. */
export function buildStaticWorld(map: CityMap, graph: RoadGraph, shadows: boolean, freeSpot: (x: number, z: number) => boolean = () => true): StaticWorld {
  const group = new THREE.Group();
  group.name = 'static-world';

  // --- Sea
  const waterNormal = waterNormalTexture();
  waterNormal.repeat.set(300, 300);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(8000, 8000),
    new THREE.MeshPhongMaterial({ color: 0x1d6d86, specular: 0x4a7f99, shininess: 60, normalMap: waterNormal, normalScale: new THREE.Vector2(0.12, 0.12), transparent: true, opacity: 0.94 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.55;
  water.receiveShadow = shadows;
  group.add(water);

  // --- Land masses (sandy earth, with a beach edge going below sea level)
  const land = new GeoBuilder();
  for (const r of map.land) {
    land.box((r.x0 + r.x1) / 2, -4, (r.z0 + r.z1) / 2, r.x1 - r.x0 + 16, 4, r.z1 - r.z0 + 16, 0xcdb48a, { u: 0.1, v: 0.1 });
    land.box((r.x0 + r.x1) / 2, -4, (r.z0 + r.z1) / 2, r.x1 - r.x0, 4.0, r.z1 - r.z0, 0xc9ae84);
  }
  const sand = sandTexture();
  sand.repeat.set(1, 1);
  const landMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: sand });
  const landMesh = new THREE.Mesh(land.build(), landMat);
  // Use world-space-like UVs for the top faces by scaling the texture.
  landMesh.receiveShadow = shadows;
  group.add(landMesh);

  // --- Sidewalks / block slabs
  const slabs = new GeoBuilder();
  for (const b of computeBlocks(map)) {
    const d = districtAt(map, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    const style = d?.style ?? 'mixed';
    const color = style === 'bairro' ? 0xa98463 : style === 'ilha' ? 0xd8c7a1 : style === 'towers' ? 0xc9c4ba : 0xbdb6a8;
    const e = SIDEWALK - 0.3;
    slabs.box((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, b.x1 - b.x0 + e * 2, 0.16, b.z1 - b.z0 + e * 2, color);
  }
  // Marginal promenade (calçadão) along the bay.
  slabs.box(75, 0, -174.5, 1450, 0.18, 10, 0xe6d8bb);
  const slabMesh = new THREE.Mesh(slabs.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  slabMesh.receiveShadow = shadows;
  group.add(slabMesh);

  // --- Roads
  const roads = new GeoBuilder();
  const marks = new GeoBuilder();
  const nearNode = (x: number, z: number, r: number) => graph.nodes.some(n => Math.abs(n.x - x) < r && Math.abs(n.z - z) < r);
  for (const r of map.roads) {
    const hw = r.width / 2;
    const x0 = Math.min(r.ax, r.bx) - hw, x1 = Math.max(r.ax, r.bx) + hw;
    const z0 = Math.min(r.az, r.bz) - hw, z1 = Math.max(r.az, r.bz) + hw;
    roads.flat(x0, z0, x1, z1, 0.04, 0xffffff, 0.08);
    // Dashed centre line (yellow on avenues, white on streets) — skipped inside intersections.
    const len = isVertical(r) ? z1 - z0 : x1 - x0;
    const color = r.kind === 'avenue' ? 0xf2c230 : 0xf0f0f0;
    for (let t = 0; t < len; t += 9) {
      const cx = isVertical(r) ? r.ax : x0 + t + 1.5, cz = isVertical(r) ? z0 + t + 1.5 : r.az;
      if (nearNode(cx, cz, hw + 8)) continue;
      if (isVertical(r)) marks.flat(cx - 0.12, cz - 1.5, cx + 0.12, cz + 1.5, 0.07, color);
      else marks.flat(cx - 1.5, cz - 0.12, cx + 1.5, cz + 0.12, 0.07, color);
    }
  }
  // Zebra crossings at signalised intersections.
  for (const n of graph.nodes) {
    if (!hasTrafficLight(n)) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const off = 10.5;
      for (let s = -4; s <= 4; s++) {
        const cx = n.x + dx * off + (dz !== 0 ? s * 1.1 : 0), cz = n.z + dz * off + (dx !== 0 ? s * 1.1 : 0);
        if (dx !== 0) marks.flat(cx - 1.6, cz - 0.3, cx + 1.6, cz + 0.3, 0.07, 0xffffff);
        else marks.flat(cx - 0.3, cz - 1.6, cx + 0.3, cz + 1.6, 0.07, 0xffffff);
      }
    }
  }
  const asphalt = asphaltTexture();
  const roadMesh = new THREE.Mesh(roads.build(), new THREE.MeshLambertMaterial({ map: asphalt, vertexColors: true }));
  roadMesh.receiveShadow = shadows;
  group.add(roadMesh);
  group.add(new THREE.Mesh(marks.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // --- Vegetation & street furniture (instanced)
  const rand = rng(map.seed + 99);
  const palms: [number, number][] = [];
  for (let x = -640; x <= 790; x += 16) palms.push([x + rand() * 3, -177.5]);
  for (let x = -560; x <= 690; x += 22) palms.push([x + rand() * 6, -585 + rand() * 4]);
  const trees: [number, number][] = [];
  const lamps: [number, number, number][] = [];
  for (const r of map.roads) {
    const v = isVertical(r);
    const len = v ? Math.abs(r.bz - r.az) : Math.abs(r.bx - r.ax);
    const off = r.width / 2 + 2.2;
    for (let t = 6; t < len - 6; t += r.kind === 'avenue' ? 30 : 40) {
      const px = v ? r.ax : Math.min(r.ax, r.bx) + t, pz = v ? Math.min(r.az, r.bz) + t : r.az;
      if (nearNode(px, pz, r.width / 2 + 10)) continue;
      for (const side of [-1, 1]) {
        const x = v ? px + side * off : px, z = v ? pz : pz + side * off;
        if (r.id === 'marginal' && side < 0) continue;
        const d = districtAt(map, x, z);
        if (r.kind === 'avenue' || side > 0) lamps.push([x, z, v ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);
        if (d?.style !== 'bairro' && rand() < 0.55) trees.push([x + (v ? 0 : 15), z + (v ? 15 : 0)]);
      }
    }
  }
  const dummy = new THREE.Object3D();
  const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, pts: { x: number; y?: number; z: number; ry?: number; s?: number }[], cast = true): THREE.InstancedMesh => {
    const m = new THREE.InstancedMesh(geo, mat, pts.length);
    pts.forEach((p, i) => {
      dummy.position.set(p.x, p.y ?? 0, p.z);
      dummy.rotation.set(0, p.ry ?? 0, 0);
      dummy.scale.setScalar(p.s ?? 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.castShadow = cast && shadows;
    group.add(m);
    return m;
  };
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x3f8a3a });
  const palmLeafMat = new THREE.MeshLambertMaterial({ color: 0x4f9a3c, side: THREE.DoubleSide });
  const palmTrunk = new THREE.CylinderGeometry(0.18, 0.3, 8, 6).translate(0, 4, 0);
  const palmLeaves = new THREE.ConeGeometry(3.2, 1.6, 7, 1, true).translate(0, 7.6, 0);
  const pPts = palms.map(([x, z]) => ({ x, z, ry: rand() * 6, s: 0.85 + rand() * 0.35 }));
  instanced(palmTrunk, trunkMat, pPts);
  instanced(palmLeaves, palmLeafMat, pPts);
  const tPts = trees.map(([x, z]) => ({ x, z, y: 0.15, ry: rand() * 6, s: 0.8 + rand() * 0.5 }));
  instanced(new THREE.CylinderGeometry(0.15, 0.22, 3, 5).translate(0, 1.5, 0), trunkMat, tPts);
  instanced(new THREE.IcosahedronGeometry(2.2, 0).scale(1.2, 0.8, 1.2).translate(0, 4, 0), leafMat, tPts);

  const poleMat = new THREE.MeshLambertMaterial({ color: 0x55595c });
  const lPts = lamps.map(([x, z, ry]) => ({ x, z, ry }));
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 7, 5).translate(0, 3.5, 0);
  instanced(poleGeo, poleMat, lPts);
  instanced(new THREE.BoxGeometry(0.12, 0.12, 1.6).translate(0, 7, 0.8), poleMat, lPts, false);
  const lampMaterial = new THREE.MeshBasicMaterial({ color: 0x777777 });
  instanced(new THREE.BoxGeometry(0.4, 0.15, 0.6).translate(0, 6.9, 1.5), lampMaterial, lPts, false);

  // --- Street furniture: benches on the Marginal (facing the bay), bins, candongueiro stops.
  const benchParts = [
    new THREE.BoxGeometry(1.8, 0.08, 0.5).translate(0, 0.45, 0),
    new THREE.BoxGeometry(1.8, 0.5, 0.06).translate(0, 0.75, 0.22),
    new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(-0.8, 0.22, 0),
    new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(0.8, 0.22, 0),
  ].map(g => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; });
  const benchGeo = mergeGeometries(benchParts)!;
  const bPtsBench: { x: number; z: number; ry: number; y: number }[] = [];
  for (let x = -620; x <= 780; x += 24) bPtsBench.push({ x: x + 8, z: -177.6, ry: 0, y: 0.18 });
  instanced(benchGeo, new THREE.MeshLambertMaterial({ color: 0x8d6e4a }), bPtsBench);
  const binPts = lamps.filter((_, i) => i % 3 === 0).map(([x, z]) => ({ x: x + 0.9, z: z + 0.9, y: 0.16 }));
  instanced(new THREE.CylinderGeometry(0.28, 0.24, 0.9, 8).translate(0, 0.45, 0), new THREE.MeshLambertMaterial({ color: 0x2e7d32 }), binPts);
  // Candongueiro stops ("paragens"): blue-and-white shelters on the avenues.
  const stopParts = [
    new THREE.BoxGeometry(3.2, 0.1, 1.6).translate(0, 2.5, 0),
    new THREE.BoxGeometry(3.2, 2.4, 0.06).translate(0, 1.3, 0.75),
    new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(-1.55, 1.25, -0.7),
    new THREE.BoxGeometry(0.08, 2.5, 0.08).translate(1.55, 1.25, -0.7),
    new THREE.BoxGeometry(2.6, 0.08, 0.45).translate(0, 0.5, 0.45),
  ].map(g => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; });
  const stopPts: { x: number; z: number; ry: number; y: number }[] = [];
  for (const r of map.roads.filter(r => r.kind === 'avenue')) {
    const v = isVertical(r);
    const len = v ? Math.abs(r.bz - r.az) : Math.abs(r.bx - r.ax);
    for (let t = 70; t < len - 40; t += 220) {
      const px = v ? r.ax : Math.min(r.ax, r.bx) + t, pz = v ? Math.min(r.az, r.bz) + t : r.az;
      const off = r.width / 2 + 2.6;
      // Right-hand side of traffic; shelter back towards the buildings.
      stopPts.push(v ? { x: px - off, z: pz, ry: -Math.PI / 2, y: 0.16 } : { x: px, z: pz + off, ry: 0, y: 0.16 });
    }
  }
  const stopMesh = instanced(mergeGeometries(stopParts)!, new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }), stopPts.filter(p => freeSpot(p.x, p.z)));
  void stopMesh;
  const stopRoof = new THREE.MeshLambertMaterial({ color: 0x1f6fc5 });
  instanced(new THREE.BoxGeometry(3.3, 0.12, 1.7).translate(0, 2.58, 0), stopRoof, stopPts.filter(p => freeSpot(p.x, p.z)), false);

  // --- Imbondeiros (baobabs): massive trunk, short stubby branches, sparse crowns.
  const baobabSpots: [number, number][] = [
    [-575, 470], [-470, 475], [-575, 580], [-470, 585], // Memorial park
    [462, 162], [588, 162], [462, 288], [588, 288],     // Largo da Independência
    [-140, 140], [-12, 12],                              // Mutamba corners
    [-620, -300], [-575, -420], [-615, -230],             // Chicala
    [-420, -575], [250, -575], [560, -578],               // Ilha
    [-330, 640], [60, 650], [380, 655], [700, 640],       // south edge (Maianga / Rangel)
  ];
  const bPts = baobabSpots
    .filter(([x, z]) => freeSpot(x, z))
    .map(([x, z]) => ({ x, z, ry: rand() * 6, s: 0.8 + rand() * 0.45 }));
  const trunkParts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(1.1, 1.9, 7.5, 9).translate(0, 3.75, 0)];
  const crownParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, tilt = 0.7 + (i % 2) * 0.3;
    const br = new THREE.CylinderGeometry(0.18, 0.45, 3.2, 5).translate(0, 1.6, 0);
    br.rotateZ(tilt); br.rotateY(a); br.translate(0, 7.2, 0);
    trunkParts.push(br);
    const tipX = Math.cos(a) * Math.sin(tilt) * 3, tipZ = -Math.sin(a) * Math.sin(tilt) * 3;
    crownParts.push(new THREE.IcosahedronGeometry(1.3, 0).scale(1.4, 0.55, 1.4).translate(tipX, 7.2 + Math.cos(tilt) * 3 + 0.3, tipZ));
  }
  const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; };
  const baobabTrunk = mergeGeometries(trunkParts.map(strip))!;
  const baobabCrown = mergeGeometries(crownParts.map(strip))!;
  instanced(baobabTrunk, new THREE.MeshLambertMaterial({ color: 0x8c7b6b }), bPts);
  instanced(baobabCrown, new THREE.MeshLambertMaterial({ color: 0x5d8a3a }), bPts);

  const solids = bPts.map(p => ({ x: p.x, z: p.z, r: 1.7 * (p.s ?? 1) }));
  return { group, water, waterNormal, lampMaterial, solids };
}
