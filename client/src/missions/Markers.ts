import * as THREE from 'three';

/** Tall translucent light beam + ground ring: visible from far away, like a classic objective marker. */
export class Marker {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private beam: THREE.Mesh;
  private t = Math.random() * 10;

  constructor(color = 0xffcb00, radius = 3, height = 40) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.35, radius * 0.35, height, 16, 1, true).translate(0, height / 2, 0), mat);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.8, radius, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.position.y = 0.12;
    this.group.add(this.beam, this.ring);
    this.group.renderOrder = 5;
  }

  at(x: number, y: number, z: number) { this.group.position.set(x, y, z); return this; }

  update(dt: number) {
    this.t += dt;
    const s = 1 + Math.sin(this.t * 3) * 0.08;
    this.ring.scale.set(s, 1, s);
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(this.t * 2) * 0.06;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group);
    this.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  }
}

/** Floating text label (sprite) — used for story character names. */
export function makeLabel(text: string, sub = '', color = '#ffcb00') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  g.font = 'bold 54px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 8; g.strokeStyle = '#000c';
  g.strokeText(text, 256, 62); g.fillStyle = color; g.fillText(text, 256, 62);
  if (sub) {
    g.font = '30px "Segoe UI", system-ui, sans-serif';
    g.lineWidth = 6; g.strokeText(sub, 256, 108); g.fillStyle = '#fff'; g.fillText(sub, 256, 108);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(3.2, 0.8, 1);
  return s;
}
