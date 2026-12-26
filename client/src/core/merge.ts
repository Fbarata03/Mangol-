import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merge the direct Mesh children of a group into one mesh per material. Materials stay shared,
 * so dynamic colours (lights, sirens) keep working — but draw calls drop dramatically.
 */
export function mergeByMaterial(group: THREE.Object3D, castShadow: boolean) {
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const meshes = group.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh && !(c as THREE.InstancedMesh).isInstancedMesh);
  if (meshes.length < 2) return;
  for (const m of meshes) {
    m.updateMatrix();
    const g = m.geometry.clone().applyMatrix4(m.matrix);
    if (!g.index) continue;
    const mat = m.material as THREE.Material;
    let arr = buckets.get(mat);
    if (!arr) buckets.set(mat, (arr = []));
    // Normalise attributes so different primitive types can be merged.
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    arr.push(g);
    group.remove(m);
  }
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    group.add(mesh);
  }
}
