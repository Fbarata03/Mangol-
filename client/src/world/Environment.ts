import * as THREE from 'three';
import { clamp, lerp } from '@mangole/shared';
import { cloudTexture } from './textures.ts';

export type Weather = 'limpo' | 'nublado' | 'chuva';
export const WEATHER_LABEL: Record<Weather, string> = { limpo: 'Céu limpo', nublado: 'Nublado', chuva: 'Chuva' };

interface Key { h: number; top: number; hor: number; sun: number; sunI: number; hemiI: number }
const KEYS: Key[] = [
  { h: 0, top: 0x03060f, hor: 0x0e1626, sun: 0x8090c0, sunI: 0.12, hemiI: 0.22 },
  { h: 5, top: 0x0c1430, hor: 0x2c2c48, sun: 0x9090c0, sunI: 0.15, hemiI: 0.28 },
  { h: 6.5, top: 0x4a78b0, hor: 0xf3a46c, sun: 0xffb070, sunI: 1.2, hemiI: 0.6 },
  { h: 9, top: 0x3b8bd4, hor: 0xbfe0f0, sun: 0xfff1d6, sunI: 2.3, hemiI: 1.05 },
  { h: 16, top: 0x3b8bd4, hor: 0xc6e2ef, sun: 0xfff0d0, sunI: 2.2, hemiI: 1.0 },
  { h: 18, top: 0x4566a0, hor: 0xff8c4a, sun: 0xff9a50, sunI: 1.3, hemiI: 0.65 },
  { h: 19.3, top: 0x141c3c, hor: 0x48304a, sun: 0x9a7aa0, sunI: 0.25, hemiI: 0.32 },
  { h: 21, top: 0x03060f, hor: 0x0e1626, sun: 0x8090c0, sunI: 0.12, hemiI: 0.22 },
  { h: 24, top: 0x03060f, hor: 0x0e1626, sun: 0x8090c0, sunI: 0.12, hemiI: 0.22 },
];

const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function lerpHex(a: number, b: number, t: number, out: THREE.Color) {
  return out.copy(tmpA.setHex(a)).lerp(tmpB.setHex(b), t);
}

/**
 * Day/night cycle, sky dome, sun shadows following the player, weather (clear / cloudy /
 * tropical rain with lightning). Exposes `night` (0..1) for emissive windows & street lamps.
 */
export class Environment {
  /** Game hours, 0..24. */
  time = 10;
  /** Real seconds per game hour. */
  secondsPerHour = 60;
  weather: Weather = 'limpo';
  private rain = 0;     // smoothed 0..1
  private cloud = 0;    // smoothed 0..1
  private nextWeatherChange = 240;
  night = 0;
  /** Inside a building: no rain particles. */
  indoor = false;
  flash = 0;

  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private rainMesh: THREE.LineSegments;
  private rainPos: Float32Array;
  readonly fog: THREE.Fog;
  private clouds: THREE.Sprite[] = [];
  private cloudMat: THREE.SpriteMaterial;
  private sunColor = new THREE.Color();
  private top = new THREE.Color();
  private hor = new THREE.Color();

  constructor(scene: THREE.Scene, shadows: boolean, shadowMap: number, rainDrops: number, private drawDistance: number) {
    this.hemi = new THREE.HemisphereLight(0xdff3ff, 0x8a7350, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = shadows;
    this.sun.shadow.mapSize.set(shadowMap, shadowMap);
    const s = this.sun.shadow.camera;
    s.left = -90; s.right = 90; s.top = 90; s.bottom = -90; s.near = 1; s.far = 600;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, 0.0, 1.0); vec3 c = mix(hor, top, pow(h, 0.55));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += sunCol * (pow(s, 600.0) * 2.0 + pow(s, 8.0) * 0.25);
          if (vDir.y < 0.0) c = hor; gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), this.skyMat);
    this.sky.scale.setScalar(2500);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    const starPos = new Float32Array(1200 * 3);
    for (let i = 0; i < 1200; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.08;
      starPos.set([Math.cos(u) * Math.cos(Math.asin(v)) * 2000, v * 2000, Math.sin(u) * Math.cos(Math.asin(v)) * 2000], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    this.rainPos = new Float32Array(rainDrops * 6);
    for (let i = 0; i < rainDrops; i++) this.resetDrop(i, 0, 0, 0, true);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.45 }));
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    scene.add(this.rainMesh);

    this.cloudMat = new THREE.SpriteMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, fog: false, opacity: 0.6 });
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Sprite(this.cloudMat);
      const sc = 180 + Math.random() * 260;
      s.scale.set(sc, sc * 0.45, 1);
      s.position.set((Math.random() - 0.5) * 2400, 260 + Math.random() * 140, (Math.random() - 0.5) * 2400);
      s.renderOrder = -0.5;
      this.clouds.push(s);
      scene.add(s);
    }
    this.fog = new THREE.Fog(0xbfe0f0, drawDistance * 0.3, drawDistance);
    scene.fog = this.fog;
  }

  private resetDrop(i: number, cx: number, cy: number, cz: number, anyHeight = false) {
    const x = cx + (Math.random() - 0.5) * 70, z = cz + (Math.random() - 0.5) * 70;
    const y = cy + (anyHeight ? Math.random() * 40 - 10 : 30);
    this.rainPos.set([x, y, z, x + 0.05, y - 0.7, z], i * 6);
  }

  setWeather(w: Weather) { this.weather = w; this.nextWeatherChange = 180 + Math.random() * 300; }
  setDrawDistance(d: number) { this.drawDistance = d; }

  get clock(): string {
    const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  get raining() { return this.rain > 0.3; }

  update(dt: number, focus: THREE.Vector3, camera: THREE.Camera) {
    this.time = (this.time + dt / this.secondsPerHour) % 24;

    // Random weather changes. December is the rainy season in Luanda: short, heavy showers.
    this.nextWeatherChange -= dt;
    if (this.nextWeatherChange <= 0) {
      const r = Math.random();
      this.setWeather(r < 0.5 ? 'limpo' : r < 0.78 ? 'nublado' : 'chuva');
    }
    const targetRain = this.weather === 'chuva' ? 1 : 0;
    const targetCloud = this.weather === 'limpo' ? 0 : this.weather === 'nublado' ? 0.6 : 1;
    this.rain += (targetRain - this.rain) * Math.min(1, dt * 0.25);
    this.cloud += (targetCloud - this.cloud) * Math.min(1, dt * 0.2);

    // Interpolate sky keyframes.
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= this.time) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = clamp((this.time - a.h) / (b.h - a.h), 0, 1);
    lerpHex(a.top, b.top, t, this.top);
    lerpHex(a.hor, b.hor, t, this.hor);
    lerpHex(a.sun, b.sun, t, this.sunColor);
    const grey = new THREE.Color(0x8a9096).multiplyScalar(lerp(1, 0.25, clamp(1 - lerp(a.sunI, b.sunI, t) / 2.2, 0, 1)));
    this.top.lerp(grey, this.cloud * 0.7);
    this.hor.lerp(grey, this.cloud * 0.6);

    const sunI = lerp(a.sunI, b.sunI, t) * (1 - this.cloud * 0.65);
    const hemiI = lerp(a.hemiI, b.hemiI, t) * (1 - this.cloud * 0.25) * 1.45;
    this.night = clamp(1 - (lerp(a.sunI, b.sunI, t) - 0.12) / 1.0, 0, 1);

    // Sun path: rises in the east (+x), sets in the west, slightly to the north (southern hemisphere).
    const ang = ((this.time - 6) / 12) * Math.PI;
    const dir = new THREE.Vector3(Math.cos(ang), Math.max(Math.sin(ang), -0.3), -0.35).normalize();
    const lightDir = dir.y > 0.05 ? dir : new THREE.Vector3(-0.3, 0.8, 0.4).normalize(); // moonlight at night
    this.sun.position.copy(focus).addScaledVector(lightDir, 250);
    this.sun.target.position.copy(focus);
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = sunI + this.flash * 3;
    this.hemi.intensity = hemiI + this.flash;
    this.hemi.color.copy(this.top).lerp(new THREE.Color(0xffffff), 0.5);

    this.skyMat.uniforms.top.value.copy(this.top);
    this.skyMat.uniforms.hor.value.copy(this.hor);
    this.skyMat.uniforms.sunDir.value.copy(dir);
    this.skyMat.uniforms.sunCol.value.copy(this.sunColor).multiplyScalar(dir.y > -0.05 ? 1 - this.cloud : 0);
    this.sky.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    (this.stars.material as THREE.PointsMaterial).opacity = this.night * (1 - this.cloud);

    this.fog.color.copy(this.hor);
    // Clouds drift with the trade wind and thicken with bad weather.
    this.cloudMat.opacity = 0.35 + this.cloud * 0.55;
    this.cloudMat.color.copy(this.hor).lerp(new THREE.Color(0xffffff), 0.55 * (1 - this.night)).multiplyScalar(1 - this.cloud * 0.35);
    for (const c of this.clouds) {
      c.position.x += dt * 4;
      if (c.position.x - camera.position.x > 1300) c.position.x -= 2600;
      if (c.position.z - camera.position.z > 1300) c.position.z -= 2600;
      if (camera.position.z - c.position.z > 1300) c.position.z += 2600;
      if (camera.position.x - c.position.x > 1300) c.position.x += 2600;
    }
    this.fog.near = this.drawDistance * lerp(0.35, 0.05, this.rain);
    this.fog.far = this.drawDistance * lerp(1, 0.45, this.rain);

    // Lightning during heavy rain.
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.rain > 0.8 && Math.random() < dt * 0.06) this.flash = 1;

    // Rain particles around the camera.
    this.rainMesh.visible = this.rain > 0.05 && !this.indoor;
    if (this.rainMesh.visible) {
      (this.rainMesh.material as THREE.LineBasicMaterial).opacity = 0.45 * this.rain;
      const p = camera.position;
      const n = this.rainPos.length / 6;
      const active = Math.floor(n * this.rain);
      for (let k = 0; k < n; k++) {
        const o = k * 6;
        if (k >= active) { this.rainPos[o + 1] = -100; this.rainPos[o + 4] = -100; continue; }
        const fall = 32 * dt;
        this.rainPos[o + 1] -= fall; this.rainPos[o + 4] -= fall;
        if (this.rainPos[o + 1] < p.y - 12 || Math.abs(this.rainPos[o] - p.x) > 40 || Math.abs(this.rainPos[o + 2] - p.z) > 40) this.resetDrop(k, p.x, p.y, p.z);
      }
      this.rainMesh.geometry.attributes.position.needsUpdate = true;
    }
  }

  get rainAmount() { return this.rain; }
}
