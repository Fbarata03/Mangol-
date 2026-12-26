import * as THREE from 'three';
import { type CityMap, fortressWalls, portContainers, rng } from '@mangole/shared';
import { GeoBuilder } from './GeoBuilder.ts';
import { angolaFlagTexture, waxPrintTexture } from './textures.ts';

/** Original, simplified models of Luanda's recognisable places. */
export function buildLandmarks(map: CityMap, shadows: boolean): { group: THREE.Group; flags: THREE.Mesh[] } {
  const group = new THREE.Group();
  group.name = 'landmarks';
  const g = new GeoBuilder();
  const flags: THREE.Mesh[] = [];
  const rand = rng(map.seed + 3);
  const flagTex = angolaFlagTexture();
  const flagMat = new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide });
  const addFlag = (x: number, z: number, h: number, size = 1) => {
    g.box(x, 0, z, 0.25, h, 0.25, 0xdddddd);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(3 * size, 2 * size, 8, 1), flagMat);
    f.position.set(x + 1.5 * size, h - 1.1 * size, z);
    flags.push(f);
    group.add(f);
  };

  for (const lm of map.landmarks) {
    switch (lm.kind) {
      case 'fortress': {
        const r = lm.rect!;
        g.box((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2, r.x1 - r.x0 + 30, 0.8, r.z1 - r.z0 + 30, 0x8c7a55); // glacis
        for (const w of fortressWalls(r)) {
          g.box((w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2, w.x1 - w.x0, w.h, w.z1 - w.z0, 0xc9a66b, { u: 0.08, v: 0.08 });
          g.box((w.x0 + w.x1) / 2, w.h, (w.z0 + w.z1) / 2, w.x1 - w.x0 + 0.6, 0.6, w.z1 - w.z0 + 0.6, 0xb8955c);
        }
        g.box(lm.x, 0, lm.z - 20, 40, 7, 20, 0xe7d3a8, { u: 0.1, v: 0.12 }); // inner building
        g.box(lm.x, 7, lm.z - 20, 41, 0.6, 21, 0xb5523b);
        // cannons
        for (let i = 0; i < 6; i++) g.box(r.x0 + 15 + i * 20, 9, r.z0 + 2, 0.6, 0.6, 3, 0x2a2a2a);
        addFlag(lm.x, lm.z + 5, 16, 1.4);
        break;
      }
      case 'memorial': {
        g.box(lm.x, 0, lm.z, 70, 0.6, 70, 0xdedad2);
        g.box(lm.x, 0.6, lm.z, 40, 1.2, 40, 0xcfcac0);
        g.box(lm.x, 1.8, lm.z, 24, 3, 24, 0xc0bab0);
        // Tapering tower made of stacked segments.
        let y = 4.8;
        for (let i = 0; i < 12; i++) {
          const s = 16 - i * 1.15, h = 8;
          g.box(lm.x, y, lm.z, s, h, s, i % 2 ? 0xd9d4cb : 0xe6e2da, { u: 0.05, v: 0.05 });
          y += h;
        }
        g.box(lm.x, y, lm.z, 1, 8, 1, 0xbbbbbb);
        for (let i = 0; i < 8; i++) addFlag(lm.x - 30 + i * 8.5, lm.z + 32, 10);
        break;
      }
      case 'square': {
        const r = lm.rect!;
        g.box((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2, r.x1 - r.x0 - 18, 0.25, r.z1 - r.z0 - 18, 0xd8cfc0);
        if (lm.id === 'independencia') {
          g.box(lm.x, 0.25, lm.z, 8, 6, 8, 0x8e8a84);
          g.box(lm.x, 6.25, lm.z, 3, 2.5, 3, 0x6d5f4a);
          g.box(lm.x, 8.75, lm.z, 1.4, 3.2, 1, 0x4a4036); // statue (stylised figure)
          g.box(lm.x, 11.9, lm.z, 0.9, 0.9, 0.9, 0x4a4036);
          for (let i = 0; i < 4; i++) addFlag(lm.x - 30 + i * 20, lm.z - 40, 12);
        } else {
          // Mutamba: fountain, benches and the famous roundabout feel.
          g.box(lm.x, 0.25, lm.z, 18, 0.9, 18, 0xa9a39a);
          g.box(lm.x, 1.15, lm.z, 3, 3.5, 3, 0xbab4aa);
          for (let i = 0; i < 10; i++) g.box(lm.x - 50 + i * 11, 0.25, lm.z + 40, 3, 0.5, 0.8, 0x6b4a2b);
          addFlag(lm.x + 20, lm.z - 25, 12);
        }
        break;
      }
      case 'market': {
        const r = lm.rect!;
        const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
        g.box(cx, 0, cz, r.x1 - r.x0 - 16, 0.25, r.z1 - r.z0 - 16, 0xcab79a);
        // Market hall: columns + big roof.
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) g.box(cx - 40 + i * 16, 0.25, cz - 24 + j * 16, 0.8, 7, 0.8, 0xe9e4da);
        g.box(cx, 7.25, cz, 92, 0.8, 60, 0xd9d2c4);
        g.box(cx, 8.05, cz, 70, 2, 40, 0xc9c2b4);
        // Stalls with crates of fruit.
        const fruit = [0xf6a623, 0xd0021b, 0x7ed321, 0xf8e71c, 0x8b572a];
        for (let i = 0; i < 26; i++) {
          const sx = cx - 42 + (i % 9) * 10.5, sz = cz - 26 + Math.floor(i / 9) * 26;
          g.box(sx, 0.25, sz, 3, 0.9, 1.6, 0x8b6b47);
          g.box(sx, 1.15, sz, 2.8, 0.35, 1.4, fruit[Math.floor(rand() * fruit.length)]);
        }
        break;
      }
      case 'port': {
        const r = lm.rect!;
        g.box((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.2, r.z1 - r.z0, 0x8d8d8d);
        for (const c of portContainers(map)) for (let s = 0; s < c.stack; s++) {
          g.box(c.x, 0.2 + s * 2.6, c.z, 12.2, 2.55, 2.5, c.color, { u: 0.5, v: 0.02 });
        }
        // Gantry cranes on the quay (north edge).
        for (let i = 0; i < 3; i++) {
          const x = 640 + i * 55;
          for (const dx of [-6, 6]) for (const dz of [-6, 6]) g.box(x + dx, 0, -170 + dz, 1.2, 30, 1.2, 0xd35400);
          g.box(x, 30, -175, 14, 2.5, 40, 0xd35400);
        }
        break;
      }
      case 'church': {
        g.box(lm.x, 0.16, lm.z, 16, 12, 30, 0xf4f1ea, { u: 0.06, v: 0.06 });
        g.box(lm.x, 12.16, lm.z, 17, 1, 31, 0xb5523b);
        g.box(lm.x, 0.16, lm.z + 15, 7, 24, 7, 0xf8f6f0);
        g.box(lm.x, 24.16, lm.z + 15, 4, 4, 4, 0xe0dcd2);
        g.box(lm.x, 28.16, lm.z + 15, 0.4, 3, 0.4, 0x333333);
        break;
      }
      case 'beach': {
        const umbrellaMat = new THREE.MeshLambertMaterial({ map: waxPrintTexture(2), side: THREE.DoubleSide });
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < 40; i++) pts.push(new THREE.Vector3(-500 + i * 30 + rand() * 8, 0, -575 - rand() * 12));
        const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6).translate(0, 1.3, 0), new THREE.MeshLambertMaterial({ color: 0xeeeeee }), pts.length);
        const top = new THREE.InstancedMesh(new THREE.ConeGeometry(1.8, 0.7, 8, 1, true).translate(0, 2.6, 0), umbrellaMat, pts.length);
        const m = new THREE.Matrix4();
        pts.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); pole.setMatrixAt(i, m); top.setMatrixAt(i, m); });
        top.castShadow = shadows;
        group.add(pole, top);
        break;
      }
    }
  }
  // Big flags along the Marginal.
  for (let x = -400; x <= 500; x += 150) addFlag(x, -179, 14, 1.3);

  const mesh = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  group.add(mesh);
  return { group, flags };
}

/** Wave the flags (vertex animation on the CPU — only a handful of small planes). */
export function animateFlags(flags: THREE.Mesh[], t: number) {
  for (const f of flags) {
    const pos = f.geometry.attributes.position as THREE.BufferAttribute;
    const width = (f.geometry as THREE.PlaneGeometry).parameters.width;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      // Amplitude grows from the pole (left edge) to the free end.
      const w = (x + width / 2) / width;
      pos.setZ(i, Math.sin(t * 4 + x * 2 + f.position.x) * 0.35 * w);
    }
    pos.needsUpdate = true;
  }
}
