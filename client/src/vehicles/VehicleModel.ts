import * as THREE from 'three';
import type { VehicleSpec } from '@mangole/shared';
import { mergeByMaterial } from '../core/merge.ts';

export interface VehicleParts {
  root: THREE.Group;
  body: THREE.Group;        // tilts with acceleration / cornering
  wheels: THREE.Mesh[];     // rolling meshes
  steerPivots: THREE.Group[];
  wheelRadius: number;
  bodyMat: THREE.MeshLambertMaterial;
  headMat: THREE.MeshBasicMaterial;
  brakeMat: THREE.MeshBasicMaterial;
  sirenMats: THREE.MeshBasicMaterial[];
  seat: THREE.Vector3;      // driver seat (local)
  door: THREE.Vector3;      // where the driver stands to get in (local)
}

const glassMat = new THREE.MeshLambertMaterial({ color: 0x23323d });
const darkMat = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
const chromeMat = new THREE.MeshLambertMaterial({ color: 0xb0b4b8 });
const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
const redMat = new THREE.MeshLambertMaterial({ color: 0xcc1f1f });
const wheelGeo = new Map<number, THREE.CylinderGeometry>();
const boxGeo = new THREE.BoxGeometry(1, 1, 1);

function boxMesh(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D) {
  const mesh = new THREE.Mesh(boxGeo, m);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** Procedural vehicle: chassis, cabin/glass, wheels, lights. +z is the front. */
export function buildVehicleModel(spec: VehicleSpec, color: number, shadows: boolean): VehicleParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xbbbbaa });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x550000 });
  const sirenMats: THREE.MeshBasicMaterial[] = [];
  const L = spec.length, W = spec.width, H = spec.height;
  const big = spec.kind === 'autocarro' || spec.kind === 'camiao';
  const r = spec.twoWheeler ? 0.32 : big ? 0.52 : spec.kind === 'jipe' ? 0.42 : 0.34;
  const base = r * 0.9; // chassis bottom
  let seat = new THREE.Vector3(W * 0.22, base + 0.15, L * 0.05);

  const addLights = (zFront: number, zBack: number, y: number, spread: number) => {
    for (const s of [-1, 1]) {
      boxMesh(headMat, 0.3, 0.14, 0.05, s * spread, y, zFront, body);
      boxMesh(brakeMat, 0.26, 0.12, 0.05, s * spread, y, zBack, body);
    }
  };
  const lightBar = (y: number, z: number) => {
    for (const [s, c] of [[-1, 0x0033ff], [1, 0xff0011]] as const) {
      const m = new THREE.MeshBasicMaterial({ color: c });
      sirenMats.push(m);
      boxMesh(m, 0.45, 0.14, 0.25, s * 0.25, y, z, body);
    }
  };

  switch (spec.kind) {
    case 'kupapata': {
      boxMesh(bodyMat, 0.3, 0.35, 1.1, 0, base + 0.35, 0.05, body);
      boxMesh(darkMat, 0.32, 0.12, 0.7, 0, base + 0.6, -0.2, body); // seat
      boxMesh(bodyMat, 0.36, 0.3, 0.3, 0, base + 0.55, 0.55, body); // tank
      boxMesh(chromeMat, 0.7, 0.05, 0.05, 0, base + 0.95, 0.72, body); // handlebar
      boxMesh(chromeMat, 0.05, 0.6, 0.05, 0, base + 0.65, 0.78, body);
      boxMesh(headMat, 0.16, 0.14, 0.06, 0, base + 0.75, 0.85, body);
      boxMesh(brakeMat, 0.14, 0.08, 0.05, 0, base + 0.55, -0.62, body);
      seat = new THREE.Vector3(0, base + 0.15, -0.25);
      break;
    }
    case 'candongueiro':
    case 'ambulancia': {
      const amb = spec.kind === 'ambulancia';
      const lowerMat = amb ? whiteMat : bodyMat;
      boxMesh(lowerMat, W, H * 0.45, L, 0, base + H * 0.225, 0, body);
      boxMesh(whiteMat, W * 0.99, H * 0.42, L * 0.86, 0, base + H * 0.66, -L * 0.06, body);
      boxMesh(glassMat, W * 1.01, H * 0.22, L * 0.7, 0, base + H * 0.66, -L * 0.1, body); // side windows band
      boxMesh(glassMat, W * 0.9, H * 0.3, 0.1, 0, base + H * 0.62, L * 0.37, body);      // windscreen
      boxMesh(lowerMat, W, H * 0.2, L * 0.14, 0, base + H * 0.5, L * 0.43, body);         // short nose
      if (amb) {
        boxMesh(redMat, W * 1.02, 0.18, L * 0.98, 0, base + H * 0.42, 0, body);
        for (const s of [-1, 1]) {
          boxMesh(redMat, 0.02, 0.6, 0.18, s * (W / 2 + 0.01), base + H * 0.68, -L * 0.2, body);
          boxMesh(redMat, 0.02, 0.18, 0.6, s * (W / 2 + 0.01), base + H * 0.68, -L * 0.2, body);
        }
        lightBar(base + H * 0.9, L * 0.3);
      } else {
        // Roof rack with luggage — the classic Luanda candongueiro silhouette.
        boxMesh(chromeMat, W * 0.8, 0.05, L * 0.6, 0, base + H * 0.89, -L * 0.1, body);
        boxMesh(new THREE.MeshLambertMaterial({ color: 0x8b5a2b }), 0.7, 0.35, 0.8, 0.2, base + H * 0.98, -L * 0.2, body);
        boxMesh(darkMat, W * 0.98, 0.25, 0.05, 0, base + H * 0.25, L / 2 + 0.01, body);
      }
      addLights(L / 2 + 0.01, -L / 2 - 0.01, base + H * 0.35, W * 0.36);
      seat = new THREE.Vector3(W * 0.22, base + 0.35, L * 0.28);
      break;
    }
    case 'autocarro': {
      boxMesh(bodyMat, W, H * 0.85, L, 0, base + H * 0.43, 0, body);
      boxMesh(glassMat, W * 1.01, H * 0.3, L * 0.9, 0, base + H * 0.6, -L * 0.02, body);
      boxMesh(glassMat, W * 0.95, H * 0.45, 0.1, 0, base + H * 0.55, L / 2, body);
      boxMesh(new THREE.MeshLambertMaterial({ color: 0xcc092f }), W * 1.02, 0.25, L * 1.0, 0, base + H * 0.3, 0, body);
      boxMesh(new THREE.MeshLambertMaterial({ color: 0xffcb00 }), W * 1.02, 0.1, L * 1.0, 0, base + H * 0.16, 0, body);
      addLights(L / 2 + 0.01, -L / 2 - 0.01, base + H * 0.15, W * 0.38);
      seat = new THREE.Vector3(W * 0.25, base + 0.6, L * 0.4);
      break;
    }
    case 'camiao': {
      const cabL = 2.2;
      boxMesh(bodyMat, W, H * 0.75, cabL, 0, base + H * 0.4, L / 2 - cabL / 2, body);
      boxMesh(glassMat, W * 0.92, H * 0.3, 0.1, 0, base + H * 0.55, L / 2 + 0.01, body);
      boxMesh(darkMat, W * 0.6, 0.3, L - cabL, 0, base + 0.25, -cabL / 2, body);
      boxMesh(new THREE.MeshLambertMaterial({ color: 0xd8d3c8 }), W, H * 0.8, L - cabL - 0.3, 0, base + 0.5 + H * 0.4, -cabL / 2 - 0.15, body);
      addLights(L / 2 + 0.02, -L / 2 - 0.01, base + H * 0.2, W * 0.38);
      seat = new THREE.Vector3(W * 0.22, base + 0.7, L / 2 - 1.1);
      break;
    }
    default: { // carro, taxi, policia, jipe — sedan / SUV family
      const suv = spec.kind === 'jipe';
      const low = H * (suv ? 0.5 : 0.42);
      boxMesh(bodyMat, W, low, L, 0, base + low / 2, 0, body);
      const cabL = L * (suv ? 0.62 : 0.5), cabH = H - low - (suv ? 0 : 0.05);
      const cabZ = suv ? -L * 0.08 : -L * 0.04;
      boxMesh(glassMat, W * 0.9, cabH, cabL, 0, base + low + cabH / 2, cabZ, body);
      boxMesh(bodyMat, W * 0.92, 0.07, cabL * 0.9, 0, base + low + cabH, cabZ, body); // roof
      for (const s of [-1, 1]) boxMesh(bodyMat, 0.06, cabH, 0.1, s * W * 0.45, base + low + cabH / 2, cabZ, body); // B-pillar
      if (spec.kind === 'taxi') {
        boxMesh(new THREE.MeshLambertMaterial({ color: 0x1f6fc5 }), W * 1.01, 0.14, L * 0.9, 0, base + low * 0.6, 0, body);
        boxMesh(whiteMat, 0.6, 0.16, 0.25, 0, base + low + cabH + 0.1, cabZ, body);
      }
      if (spec.kind === 'policia') {
        boxMesh(whiteMat, W * 1.01, low * 0.5, L * 0.45, 0, base + low * 0.55, -L * 0.02, body);
        lightBar(base + low + cabH + 0.1, cabZ);
      }
      if (suv) boxMesh(darkMat, 0.7, 0.7, 0.25, 0, base + low * 0.9, -L / 2 - 0.12, body); // spare wheel
      boxMesh(darkMat, W * 1.0, 0.12, 0.1, 0, base + 0.08, L / 2, body); // bumpers
      boxMesh(darkMat, W * 1.0, 0.12, 0.1, 0, base + 0.08, -L / 2, body);
      addLights(L / 2 + 0.01, -L / 2 - 0.01, base + low * 0.6, W * 0.34);
      seat = new THREE.Vector3(W * 0.22, base + 0.05, -L * 0.02);
      break;
    }
  }

  // Wheels: a steering pivot per front wheel, a rolling mesh inside it.
  let wg = wheelGeo.get(r);
  if (!wg) { wg = new THREE.CylinderGeometry(r, r, spec.twoWheeler ? 0.12 : 0.24, 12); wg.rotateZ(Math.PI / 2); wheelGeo.set(r, wg); }
  const wheels: THREE.Mesh[] = [];
  const steerPivots: THREE.Group[] = [];
  const hb = spec.wheelBase / 2;
  const axles: [number, number, boolean][] = spec.twoWheeler
    ? [[0, hb, true], [0, -hb, false]]
    : [[-1, hb, true], [1, hb, true], [-1, -hb, false], [1, -hb, false]];
  if (big) axles.push([-1, -hb - r * 2.3, false], [1, -hb - r * 2.3, false]);
  for (const [side, z, front] of axles) {
    const pivot = new THREE.Group();
    pivot.position.set(side * (W / 2 - 0.12), r, z);
    const wheel = new THREE.Mesh(wg, darkMat);
    pivot.add(wheel);
    root.add(pivot);
    wheels.push(wheel);
    if (front) steerPivots.push(pivot);
  }

  mergeByMaterial(body, shadows);
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = shadows; });
  const door = new THREE.Vector3(spec.twoWheeler ? 0.8 : W / 2 + 0.7, 0, seat.z); // left side: Angola drives on the right
  return { root, body, wheels, steerPivots, wheelRadius: r, bodyMat, headMat, brakeMat, sirenMats, seat, door };
}
