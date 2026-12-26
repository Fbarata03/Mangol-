import * as THREE from 'three';
import { LUANDA, type CharacterLook } from '@mangole/shared';
import { Input } from './Input.ts';
import { CameraRig } from './CameraRig.ts';
import { PRESETS, type Settings } from './Settings.ts';
import { World } from '../world/World.ts';
import { buildStaticWorld, type StaticWorld } from '../world/WorldBuilder.ts';
import { CityChunks } from '../world/CityChunks.ts';
import { buildLandmarks, animateFlags } from '../world/Landmarks.ts';
import { Environment, WEATHER_LABEL } from '../world/Environment.ts';
import { Player } from '../player/Player.ts';
import { Hud } from '../ui/Hud.ts';
import { MapOverlay } from '../ui/Map.ts';
import { Events } from './Events.ts';

export interface GameSystem {
  update(dt: number): void;
}

/**
 * Owns the renderer, the scene and the main loop. Gameplay systems (vehicles, NPCs, missions,
 * network…) register themselves and are updated every frame.
 */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly input: Input;
  readonly rig: CameraRig;
  readonly world: World;
  readonly env: Environment;
  readonly city: CityChunks;
  readonly player: Player;
  readonly hud: Hud;
  readonly map: MapOverlay;
  readonly events = new Events();
  /** Positions NPC drivers should brake for (filled each frame by the pedestrian system). */
  readonly obstacles: { x: number; z: number }[] = [];
  private staticWorld: StaticWorld;
  private flags: THREE.Mesh[];
  private systems: GameSystem[] = [];
  private clock = new THREE.Clock();
  private elapsed = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fps = 60;
  private dynamicScale = 1;
  paused = false;
  /** Set while inside a house: where the front door is in the city (used for networking). */
  interiorDoor: THREE.Vector3 | null = null;
  /** menu: cinematic fly-over; creator: character turntable; play: normal gameplay. */
  mode: 'menu' | 'creator' | 'play' = 'menu';
  private cineT = 0;
  /** Soft light from the camera so characters never become black silhouettes against the sun. */
  private fill = new THREE.DirectionalLight(0xfff4e6, 0.55);
  /** Called every frame after systems; used by the camera target override (e.g. vehicles). */
  cameraTarget: () => { pos: THREE.Vector3; vehicleYaw?: number; vehicleSpeed?: number; height?: number; baseDistance?: number; followYaw?: number; followSpeed?: number };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, public settings: Settings, look: CharacterLook) {
    const q = PRESETS[settings.quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.3, 3000);
    this.input = new Input(canvas);
    this.rig = new CameraRig(this.camera);
    this.rig.sensitivity = settings.mouseSensitivity;
    this.rig.invertY = settings.invertY;

    this.world = new World(LUANDA);
    this.env = new Environment(this.scene, q.shadows, q.shadowMap, q.rainDrops, q.drawDistance);
    this.camera.far = q.drawDistance * 1.6;
    this.camera.updateProjectionMatrix();

    this.staticWorld = buildStaticWorld(LUANDA, this.world.graph, q.shadows,
      (x, z) => this.world.isLand(x, z) && !this.world.blocked(x, z, 1) && !this.world.blocked(x + 2.5, z, 1) && !this.world.blocked(x - 2.5, z, 1));
    this.scene.add(this.staticWorld.group);
    for (const t of this.staticWorld.solids) this.world.colliders.add({ x0: t.x - t.r, z0: t.z - t.r, x1: t.x + t.r, z1: t.z + t.r, h: 8 });
    this.city = new CityChunks(this.world.buildings, LUANDA.roads);
    this.city.range = q.drawDistance;
    this.city.detailRange = q.detailDistance;
    this.city.shadows = q.shadows;
    this.scene.add(this.city.group);
    const lm = buildLandmarks(LUANDA, q.shadows);
    this.flags = lm.flags;
    this.scene.add(lm.group);

    this.player = new Player(look, q.shadows);
    this.scene.add(this.player.model.root);
    const s = LUANDA.spawn;
    this.player.teleport(s.x, s.z, this.world, s.yaw);
    this.rig.yaw = s.yaw;

    this.scene.add(this.fill, this.fill.target);
    this.hud = new Hud(uiRoot);
    this.input.onPadChange = name => this.hud.toast(name ? `🎮 ${name} ligado` : '🎮 Comando desligado', name ? 'good' : 'bad');
    this.map = new MapOverlay(uiRoot);
    this.cameraTarget = () => ({ pos: this.player.pos, followYaw: this.player.yaw, followSpeed: this.player.speed });

    addEventListener('resize', () => this.resize());
  }

  addSystem(s: GameSystem) { this.systems.push(s); }

  /** Pre-build the chunks around the spawn so the first frame isn't empty. */
  warmup() { this.city.update(this.player.pos.x, this.player.pos.z, 999); }

  start() {
    this.clock.start();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  stop() { this.renderer.setAnimationLoop(null); }

  get time() { return this.elapsed; }

  private resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }

  applySettings(s: Settings) {
    this.settings = s;
    const q = PRESETS[s.quality];
    this.dynamicScale = 1;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.env.sun.castShadow = q.shadows;
    this.city.range = q.drawDistance;
    this.city.detailRange = q.detailDistance;
    this.env.setDrawDistance(q.drawDistance);
    this.camera.far = q.drawDistance * 1.6;
    this.camera.updateProjectionMatrix();
    this.rig.sensitivity = s.mouseSensitivity;
    this.rig.invertY = s.invertY;
    this.scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.trackFps(dt);
    this.input.poll(dt);
    const playing = this.mode === 'play';
    this.input.enabled = playing && !this.paused;
    if (playing) {
      if (this.input.wasPressed('KeyM')) {
        this.map.toggle();
        if (this.map.isOpen()) this.input.unlock();
      } else if (this.map.isOpen() && this.input.wasPressed('Escape')) {
        this.map.hide();
      }
      if (this.map.isOpen()) this.map.draw(this.player.pos.x, this.player.pos.z);
    }
    const frozen = this.paused || (playing && this.map.isOpen());

    if (!frozen) {
      this.elapsed += dt;
      if (playing) this.player.update(dt, this.input, this.rig.yaw, this.world);
      for (const s of this.systems) s.update(dt);
    }
    const tgt = this.cameraTarget();
    this.hud.device = this.input.lastDevice;
    if (playing) this.rig.update(dt, this.input, tgt.pos, this.world, tgt);
    else this.cinematic(dt);
    this.env.update(frozen ? 0 : dt, playing ? tgt.pos : this.camera.position, this.camera);
    this.city.update(this.camera.position.x, this.camera.position.z, playing ? 2 : 4);

    this.fill.position.copy(this.camera.position);
    this.fill.target.position.copy(playing ? tgt.pos : this.player.pos);
    this.fill.intensity = (this.mode === 'creator' ? 1.4 : 0.55) * (1 - this.env.night * 0.6);
    const night = this.env.night;
    this.city.material.emissiveIntensity = night * 0.9;
    this.city.signMaterial.emissiveIntensity = 0.15 + night * 0.85;
    this.staticWorld.lampMaterial.color.setHex(night > 0.35 ? 0xfff2c4 : 0x777777);
    this.staticWorld.waterNormal.offset.set(this.elapsed * 0.01, this.elapsed * 0.006);
    animateFlags(this.flags, this.elapsed);

    this.hud.show(playing);
    if (playing) {
      const p = tgt.pos;
      this.hud.setLocation(this.world.districtName(p.x, p.z), this.world.roadName(p.x, p.z));
      this.hud.setClock(this.env.clock, WEATHER_LABEL[this.env.weather]);
      this.hud.setBars(this.player.health, this.player.stamina);
      this.hud.update(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  /** Menu fly-over along the Marginal, or a turntable around the character in the creator. */
  private cinematic(dt: number) {
    this.cineT += dt;
    const p = this.player;
    if (this.mode === 'creator') {
      const sx = -51, sz = -172;
      p.pos.set(sx, this.world.groundY(sx, sz), sz);
      p.model.root.visible = true;
      p.model.state = 'idle';
      p.model.animate(dt, 0);
      p.model.root.position.copy(p.pos);
      p.model.root.rotation.y = Math.sin(this.cineT * 0.6) * 0.9; // facing the camera (+z)
      // Character on the right third of the screen, the bay behind.
      // Centre stage between the headline (left) and the options panel (right).
      if (innerHeight > innerWidth) {
        this.camera.position.set(sx, p.pos.y + 1.0, sz + 4.4);
        this.camera.lookAt(sx, p.pos.y - 0.35, sz);
      } else {
        this.camera.position.set(sx + 0.15, p.pos.y + 1.25, sz + 3.3);
        this.camera.lookAt(sx + 0.15, p.pos.y + 0.98, sz);
      }
      return;
    }
    // Slow aerial glide over the bay looking at the Marginal skyline.
    const t = this.cineT * 0.025;
    const x = -250 + ((t * 120) % 700);
    const focus = { x: x + 60, z: -120 };
    p.model.root.visible = false;
    p.pos.set(focus.x, 0, focus.z); // keeps NPC streaming around the view
    this.camera.position.set(x, 38 + Math.sin(t * 3) * 6, -330);
    this.camera.lookAt(focus.x, 18, focus.z);
  }

  private trackFps(dt: number) {
    this.fpsAcc += dt; this.fpsFrames++;
    if (this.fpsAcc < 1) return;
    this.fps = this.fpsFrames / this.fpsAcc;
    this.fpsAcc = 0; this.fpsFrames = 0;
    // Adaptive rendering: lower the internal resolution when the frame rate drops.
    if (this.settings.adaptive) {
      const q = PRESETS[this.settings.quality];
      if (this.fps < 40 && this.dynamicScale > 0.6) this.dynamicScale -= 0.1;
      else if (this.fps > 57 && this.dynamicScale < 1) this.dynamicScale += 0.05;
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio) * this.dynamicScale);
    }
    const info = this.renderer.info.render;
    this.hud.setFps(this.settings.showFps ? this.fps : null, `· ${info.calls} draws · ${(info.triangles / 1000).toFixed(0)}k tris · res ${(this.dynamicScale * 100).toFixed(0)}%`);
  }
}
