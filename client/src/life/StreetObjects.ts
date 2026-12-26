import * as THREE from 'three';
import {
  FOOTBALL, HAIR_COLORS, HAIR_STYLES, LUANDA, STREET_INFO, generateStreetObjects, performStreetAction, randomLook, rng, streetActions,
  type ActionResult, type CharacterLook, type StreetEffect, type StreetObject,
} from '@mangole/shared';
import { GeoBuilder } from '../world/GeoBuilder.ts';
import { CharacterModel } from '../player/CharacterModel.ts';
import type { Game } from '../core/Game.ts';
import type { Session } from '../core/Session.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { Particles } from '../world/Particles.ts';
import { el } from '../ui/dom.ts';

const TALK: Record<string, string[]> = {
  kinguila: ['Dólar, euro, troca aqui! Câmbio bom, kamba.', 'Tens dólar? Eu pago melhor que o banco.'],
  roboteiro: ['Precisas de carregar alguma coisa? O meu carrinho aguenta tudo!', 'Do mercado até ao candongueiro, é comigo.'],
  banco: ['Sentaste-te a ver a banda passar.'],
  engraxador: ['Graxa, graxa! Sapato a brilhar por duzentos.'],
  lavador: ['Lava-se carro! Fica a brilhar, mais-velho.'],
};

/**
 * Builds and runs Luanda's interactive street life. One merged mesh for all props, vendor NPCs
 * spawned only near the player, E to interact. Purchases go through the server online.
 */
export class StreetObjects {
  readonly objects: StreetObject[];
  private vendors = new Map<string, CharacterModel>();
  private panel: HTMLElement;
  private ball: THREE.Mesh;
  private ballV = new THREE.Vector3();
  private hazards: StreetObject[];
  private bumpCd = 0;
  private forced = 0;
  private holeWarned = false;
  private genT = 0;
  /** Online: send the street action to the server; return false when offline. */
  send: (id: string, action: string, args: { look?: unknown }) => boolean = () => false;
  run: (send: () => boolean, local: () => ActionResult) => Promise<ActionResult & { streetEffect?: StreetEffect }> = async (_s, l) => l();
  onEat: (food: string) => void = () => {};

  constructor(private game: Game, private vm: VehicleManager, private session: Session, private fx: Particles, uiRoot: HTMLElement) {
    this.objects = generateStreetObjects(LUANDA);
    this.hazards = this.objects.filter(o => o.type === 'lomba' || o.type === 'buraco');
    this.buildMeshes();
    this.panel = el('div', { class: 'life-panel hidden' });
    uiRoot.appendChild(this.panel);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.ball.castShadow = true;
    this.resetBall();
    game.scene.add(this.ball);
  }

  private resetBall() {
    this.ball.position.set(FOOTBALL.ballStart.x, this.game.world.groundY(FOOTBALL.ballStart.x, FOOTBALL.ballStart.z) + 0.22, FOOTBALL.ballStart.z);
    this.ballV.set(0, 0, 0);
  }

  /** All props in one mesh (vertex colours) — one draw call for the whole city. */
  private buildMeshes() {
    const g = new GeoBuilder();
    const w = this.game.world;
    const rand = rng(77);
    for (const o of this.objects) {
      const y = w.groundY(o.x, o.z);
      const c = Math.cos(o.rot), s = Math.sin(o.rot);
      // Local (lx forward-to-road, lz along the road) → world, all boxes axis-aligned after rotation snap.
      const at = (lx: number, lz: number) => [o.x + lx * s + lz * c, o.z + lx * c - lz * s] as const;
      const box = (lx: number, lz: number, by: number, bw: number, bh: number, bd: number, col: number) => {
        const [x, z] = at(lx, lz);
        const swap = Math.abs(s) > 0.7; // rotated by ±90°: swap footprint
        g.box(x, y + by, z, swap ? bd : bw, bh, swap ? bw : bd, col);
      };
      const umbrella = (col: number) => { box(0, 0, 0, 0.06, 2.1, 0.06, 0x555555); box(0, 0, 2.1, 2.2, 0.1, 2.2, col); };
      switch (o.type) {
        case 'grelha':
          box(0, 0, 0, 1.4, 0.8, 0.6, 0x333333); box(0, 0, 0.8, 1.3, 0.06, 0.5, 0xd84315); umbrella(0xcc092f);
          box(-0.9, 1, 0, 0.45, 0.45, 0.45, 0xfbc02d); break;
        case 'coco':
          for (let i = 0; i < 6; i++) box(-0.3 + (i % 3) * 0.3, (i < 3 ? 0 : 0.3), 0.15, 0.28, 0.28, 0.28, 0x6b8e23);
          box(0.4, 0.6, 0, 0.6, 0.5, 0.6, 0x8d6e63); break;
        case 'agua':
          box(0, 0, 0, 0.7, 0.55, 0.5, 0x1565c0); box(0, 0, 0.55, 0.72, 0.05, 0.52, 0xffffff); break;
        case 'kitanda':
          box(0, 0, 0, 1.8, 0.85, 0.8, 0x8b6b47);
          for (let i = 0; i < 5; i++) box(-0.7 + i * 0.35, 0, 0.85, 0.3, 0.18, 0.6, [0xf6a623, 0x7ed321, 0xd0021b, 0xf8e71c, 0x8b572a][i]);
          umbrella(0x1e8449); break;
        case 'recargas':
          box(0, 0, 0, 0.8, 1.0, 0.5, 0xffcb00); box(0, 0, 1.0, 0.85, 0.35, 0.55, 0xcc092f); umbrella(0xffcb00); break;
        case 'engraxador':
          box(0, 0, 0, 0.5, 0.35, 0.4, 0x5d4037); box(0, 0.8, 0, 0.45, 0.45, 0.45, 0x1565c0); break;
        case 'lavador':
          box(0, 0, 0, 0.5, 0.6, 0.5, 0x0288d1); box(0.7, 0, 0, 0.4, 0.4, 0.4, 0xffeb3b); box(0, 0, 0.62, 0.45, 0.04, 0.45, 0x81d4fa); break;
        case 'oficina':
          box(0, 0, 0, 2.2, 0.9, 0.8, 0x424242); box(0, 0, 2.2, 3, 0.08, 2.4, 0x9aa3a8);
          box(-1.3, 0, 0, 0.08, 2.2, 0.08, 0x555555); box(1.3, 0, 0, 0.08, 2.2, 0.08, 0x555555);
          box(0.8, 0.8, 0, 0.6, 0.6, 0.25, 0x111111); break; // a spare tyre
        case 'barbeiro':
          box(0, 0, 0, 0.6, 0.5, 0.6, 0x6d4c41); box(0, 0.2, 0.5, 0.5, 0.6, 0.08, 0x6d4c41); box(0.9, 0, 1.2, 0.5, 0.7, 0.04, 0xbfe3ff); umbrella(0x8e24aa); break;
        case 'domino':
          box(0, 0, 0, 1.0, 0.75, 1.0, 0x6d4c41); box(0, 0, 0.75, 1.0, 0.03, 1.0, 0x2e7d32);
          for (const [dx, dz] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) box(dx, dz, 0, 0.4, 0.45, 0.4, 0xd32f2f); break;
        case 'chafariz':
          box(0, 0, 0, 1.2, 0.3, 1.2, 0x9e9e9e); box(0, 0, 0.3, 0.15, 1.1, 0.15, 0x607d8b); box(0, 0.15, 1.3, 0.1, 0.1, 0.35, 0x607d8b);
          for (let i = 0; i < 3; i++) box(-0.9, -0.5 + i * 0.5, 0, 0.35, 0.55, 0.35, [0xffeb3b, 0x2196f3, 0xf44336][i]); break; // bidons waiting
        case 'botijas':
          for (let i = 0; i < 6; i++) box(-0.6 + (i % 3) * 0.5, (i < 3 ? 0 : 0.5), 0, 0.38, 0.6, 0.38, i % 2 ? 0x1565c0 : 0xef6c00); break;
        case 'mercearia':
          box(0, 0, 0, 2.0, 1.0, 0.9, 0xeceff1); box(0, 0, 1.0, 2.0, 0.6, 0.3, 0x8d6e63); box(0, 0, 2.3, 2.6, 0.1, 1.6, 0x1f6fc5);
          box(-1.0, 0, 0, 0.06, 2.3, 0.06, 0x555555); box(1.0, 0, 0, 0.06, 2.3, 0.06, 0x555555); break;
        case 'roboteiro':
          box(0, 0.4, 0, 0.7, 0.35, 1.1, 0x546e7a); box(0, -0.25, 0, 0.12, 0.35, 0.12, 0x222222); break; // cart
        case 'gerador':
          box(0, 0, 0, 1.0, 0.7, 0.6, 0xff8f00); box(0, 0, 0.7, 0.9, 0.05, 0.5, 0x333333); break;
        case 'banco':
          box(0, 0, 0.42, 1.8, 0.08, 0.5, 0x8d6e4a); box(0, 0.22, 0.75, 1.8, 0.5, 0.06, 0x8d6e4a);
          box(-0.8, 0, 0, 0.08, 0.42, 0.45, 0x444444); box(0.8, 0, 0, 0.08, 0.42, 0.45, 0x444444); break;
        case 'ginasio':
          box(-0.8, 0, 0, 0.1, 2.2, 0.1, 0x37474f); box(0.8, 0, 0, 0.1, 2.2, 0.1, 0x37474f); box(0, 0, 2.15, 1.7, 0.08, 0.08, 0x90a4ae); break;
        case 'canoa':
          box(0, 0, 0.05, 0.9, 0.45, 5.0, rand() < 0.5 ? 0x1f6fc5 : 0xc62828); box(0, 0, 0.5, 0.95, 0.06, 5.05, 0xf5f5f5);
          box(1.2, 0.8, 0, 0.8, 0.15, 0.8, 0x6d6d4a); break; // fishing net
        case 'baliza': {
          const hw = FOOTBALL.halfWidth;
          box(0, -hw, 0, 0.12, 2.2, 0.12, 0xffffff); box(0, hw, 0, 0.12, 2.2, 0.12, 0xffffff); box(0, 0, 2.1, 0.12, 0.12, hw * 2, 0xffffff);
          break;
        }
        case 'lomba': {
          // Painted yellow/black across the full lane width.
          for (let i = -3; i <= 3; i++) box(0, i * 0.9, 0, 0.9, 0.1, 0.85, i % 2 ? 0x111111 : 0xffcb00);
          break;
        }
        case 'buraco':
          g.flat(o.x - 0.7, o.z - 0.55, o.x + 0.7, o.z + 0.55, y + 0.012, 0x1b1b1b);
          g.flat(o.x - 0.45, o.z - 0.35, o.x + 0.45, o.z + 0.35, y + 0.016, 0x3e3226);
          break;
      }
      // Solid props block the way (vendors' stalls, canoes, goal posts are thin so skipped).
      if (!['lomba', 'buraco', 'baliza', 'banco', 'engraxador', 'lavador', 'agua'].includes(o.type)) {
        w.colliders.add({ x0: o.x - 0.7, z0: o.z - 0.7, x1: o.x + 0.7, z1: o.z + 0.7, h: 1.2 });
      }
    }
    const mesh = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = this.game.renderer.shadowMap.enabled;
    mesh.receiveShadow = true;
    this.game.scene.add(mesh);
  }

  private interactive(o: StreetObject) { return streetActions(o).length > 0; }

  /** Vendors appear only near the player (cheap), standing behind their stall. */
  private updateVendors(px: number, pz: number) {
    for (const o of this.objects) {
      if (!STREET_INFO[o.type].vendor) continue;
      const d = Math.hypot(o.x - px, o.z - pz);
      let v = this.vendors.get(o.id);
      if (d < 45 && !v && this.vendors.size < 18) {
        v = new CharacterModel(randomLook(rng(o.x * 31 + o.z)), false);
        const back = o.type === 'roboteiro' || o.type === 'kinguila' ? 0 : 1.0;
        v.root.position.set(o.x - Math.sin(o.rot) * back, this.game.world.groundY(o.x, o.z), o.z - Math.cos(o.rot) * back);
        v.root.rotation.y = o.rot;
        if (o.type === 'domino') v.state = 'sit';
        this.game.scene.add(v.root);
        this.vendors.set(o.id, v);
      } else if (v && d > 60) {
        this.game.scene.remove(v.root);
        this.vendors.delete(o.id);
      }
    }
  }

  private close() { this.panel.classList.add('hidden'); }

  private open(o: StreetObject) {
    const p = this.session.profile!;
    this.game.input.unlock();
    const talk = TALK[o.type];
    const head = [el('h3', {}, STREET_INFO[o.type].name), el('div', { class: 'money-line' }, el('span', {}, 'Bolso: ', el('b', {}, `Kz ${p.money.toLocaleString('pt-PT')}`)))];
    if (talk) head.push(el('p', {}, `"${talk[Math.floor(Math.random() * talk.length)]}"`));
    if (o.type === 'barbeiro') { this.barber(o, head); return; }
    const acts = streetActions(o).filter(a => a.id !== 'talk');
    const buttons = acts.map(a => {
      const b = el('button', { class: 'mbtn act', type: 'button' }, el('span', {}, a.label), el('small', {}, a.price ? `Kz ${a.price.toLocaleString('pt-PT')}` : a.earn ? `+Kz ${a.earn}` : 'grátis'));
      b.onclick = () => { this.close(); void this.doAction(o, a.id, {}); };
      return b;
    });
    const close = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, 'Fechar'));
    close.onclick = () => this.close();
    this.panel.replaceChildren(...head, ...buttons, close);
    this.panel.classList.remove('hidden');
  }

  private barber(o: StreetObject, head: HTMLElement[]) {
    const p = this.session.profile!;
    const look: CharacterLook = { ...p.look };
    const render = () => {
      const chips = el('div', { class: 'chips' }, ...HAIR_STYLES.map((n, i) => { const b = el('button', { class: `chip ${look.hair === i ? 'on' : ''}`, type: 'button' }, n); b.onclick = () => { look.hair = i; this.game.player.model.setLook(look); render(); }; return b; }));
      const sw = el('div', { class: 'swatches' }, ...HAIR_COLORS.map((c, i) => { const b = el('button', { class: `sw ${look.hairColor === i ? 'on' : ''}`, type: 'button', style: `background:#${c.toString(16).padStart(6, '0')}` }); b.onclick = () => { look.hairColor = i; this.game.player.model.setLook(look); render(); }; return b; }));
      const ok = el('button', { class: 'mbtn primary', type: 'button' }, el('span', {}, 'Cortar'), el('small', {}, 'Kz 1 000'));
      ok.onclick = () => { this.close(); void this.doAction(o, 'haircut', { look }); };
      const no = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, 'Desistir'));
      no.onclick = () => { this.game.player.model.setLook(p.look); this.close(); };
      this.panel.replaceChildren(...head, el('div', { class: 'cc-field' }, el('label', {}, 'Estilo'), chips), el('div', { class: 'cc-field' }, el('label', {}, 'Cor'), sw), el('div', { class: 'cc-actions' }, no, ok));
    };
    render();
    this.panel.classList.remove('hidden');
  }

  private async doAction(o: StreetObject, action: string, args: { look?: unknown }) {
    const g = this.game;
    if (action === 'fish') {
      g.player.forcedAnim = 'sit';
      g.hud.setPrompt('🎣 A pescar… espera um bocadinho');
      await new Promise(r => setTimeout(r, 5500));
      g.player.forcedAnim = null;
    }
    if (action === 'train') { g.player.forcedAnim = 'run'; setTimeout(() => { if (g.player.forcedAnim === 'run') g.player.forcedAnim = null; }, 3500); }
    if (action === 'sit') { g.player.forcedAnim = 'sit'; this.forced = 30; }
    if (action === 'play') { g.player.forcedAnim = 'sit'; this.forced = 4; }
    const r = await this.run(() => this.send(o.id, action, args), () => performStreetAction(this.session.profile!, o, action, args, Math.random));
    if (r.msg) g.hud.toast(r.msg, r.ok ? 'good' : 'bad');
    if (!r.ok) { if (action === 'haircut') g.player.model.setLook(this.session.profile!.look); return; }
    const e = r.streetEffect;
    const v = this.vm.driving ?? this.nearestCar(o);
    switch (e?.kind) {
      case 'eat': this.onEat(e.food); break;
      case 'look': g.player.model.setLook(this.session.profile!.look); break;
      case 'wash': if (v) { v.damage = Math.max(0, v.damage - 5); v.addDamage(0); } break;
      case 'repair': if (v) v.repair(); break;
      case 'drink': case 'washself': break;
    }
  }

  private nearestCar(o: StreetObject) {
    let best = null, bd = 10;
    for (const v of this.vm.vehicles) { const d = Math.hypot(v.pos.x - o.x, v.pos.z - o.z); if (d < bd && !v.driver) { bd = d; best = v; } }
    return best;
  }

  update(dt: number) {
    const g = this.game;
    if (g.mode !== 'play' || g.interiorDoor) { this.close(); return; }
    const driving = this.vm.driving;
    const pos = driving ? driving.pos : g.player.pos;
    this.updateVendors(pos.x, pos.z);
    for (const v of this.vendors.values()) { v.animate(dt, 0); }
    if (this.forced > 0) {
      this.forced -= dt;
      const moving = g.input.axis(['KeyS'], ['KeyW']) !== 0 || g.input.axis(['KeyA'], ['KeyD']) !== 0;
      if (this.forced <= 0 || moving) { this.forced = 0; if (g.player.forcedAnim === 'sit') g.player.forcedAnim = null; }
    }

    // Generators puff exhaust now and then.
    this.genT += dt;
    if (this.genT > 0.6) {
      this.genT = 0;
      for (const o of this.objects) if (o.type === 'gerador' && Math.hypot(o.x - pos.x, o.z - pos.z) < 40) this.fx.emit(o.x + 0.4, g.world.groundY(o.x, o.z) + 0.9, o.z, 0x666666, 0, 1, 0, 1.4, 0.2);
    }

    // Interaction: nearest object (car services work from inside the car).
    let best: StreetObject | null = null, bd = Infinity;
    for (const o of this.objects) {
      if (!this.interactive(o)) continue;
      const d = Math.hypot(o.x - pos.x, o.z - pos.z);
      const carService = o.type === 'lavador' || o.type === 'oficina';
      const range = driving ? (carService ? 7 : 0) : o.type === 'canoa' ? 3.5 : 2.6;
      if (d < range && d < bd) { bd = d; best = o; }
    }
    if (best && this.panel.classList.contains('hidden')) {
      g.hud.setPrompt(`E — ${STREET_INFO[best.type].name}`);
      if (g.input.wasPressed('KeyE')) this.open(best);
    } else if (!best) this.close();

    this.updateHazards(dt);
    this.updateBall(dt);
  }

  /** Speed bumps jolt the car; potholes jolt and damage it at speed — very Luanda. */
  private updateHazards(dt: number) {
    const v = this.vm.driving;
    this.bumpCd -= dt;
    if (!v || this.bumpCd > 0) return;
    for (const h of this.hazards) {
      if (Math.abs(h.x - v.pos.x) > 5 || Math.abs(h.z - v.pos.z) > 5) continue;
      const d = Math.hypot(h.x - v.pos.x, h.z - v.pos.z);
      const sp = v.speed;
      if (h.type === 'lomba' && d < 3.4 && sp > 5) {
        v.bump(Math.min(0.35, sp / 40));
        if (sp > 15) { v.addDamage(2); this.game.hud.toast('Passaste a lomba depressa demais!', 'bad'); }
        this.game.input.rumble(Math.min(1, sp / 20), 150);
        this.bumpCd = 0.8;
      } else if (h.type === 'buraco' && d < 1.1 && sp > 4) {
        v.bump(Math.min(0.25, sp / 50));
        if (sp > 11) v.addDamage(3);
        this.game.input.rumble(Math.min(1, sp / 15), 120);
        if (!this.holeWarned) { this.holeWarned = true; this.game.hud.toast('Cuidado com os buracos na estrada!', 'info'); }
        this.bumpCd = 0.5;
      }
    }
  }

  /** Beach football on the Ilha: kick by running into the ball, score between the posts. */
  private updateBall(dt: number) {
    const b = this.ball, g = this.game;
    const p = g.player;
    if (Math.abs(b.position.x - p.pos.x) > 80 || Math.abs(b.position.z - p.pos.z) > 80) return;
    const dx = b.position.x - p.pos.x, dz = b.position.z - p.pos.z, d = Math.hypot(dx, dz);
    if (!p.driving && d < 0.7 && d > 0.01) {
      const power = 3 + p.speed * 1.7;
      this.ballV.set((dx / d) * power, 1.5 + p.speed * 0.25, (dz / d) * power);
    }
    // Cars hit the ball too.
    for (const v of this.vm.vehicles) {
      const vx = b.position.x - v.pos.x, vz = b.position.z - v.pos.z, vd = Math.hypot(vx, vz);
      if (vd < v.spec.length / 2 && v.speed > 1) this.ballV.set((vx / vd) * v.speed * 1.2, 3, (vz / vd) * v.speed * 1.2);
    }
    this.ballV.y -= 18 * dt;
    b.position.addScaledVector(this.ballV, dt);
    const ground = g.world.groundY(b.position.x, b.position.z) + 0.22;
    if (b.position.y < ground) { b.position.y = ground; this.ballV.y = Math.abs(this.ballV.y) * 0.45; if (this.ballV.y < 0.6) this.ballV.y = 0; }
    const f = Math.max(0, 1 - dt * (b.position.y <= ground + 0.01 ? 1.4 : 0.2));
    this.ballV.x *= f; this.ballV.z *= f;
    const res = g.world.colliders.resolveCircle(b.position.x, b.position.z, 0.22, b.position.y);
    if (res.hit) { b.position.x = res.x; b.position.z = res.z; const dot = this.ballV.x * res.nx + this.ballV.z * res.nz; if (dot < 0) { this.ballV.x -= 1.6 * dot * res.nx; this.ballV.z -= 1.6 * dot * res.nz; } }
    b.rotation.x += this.ballV.z * dt * 4; b.rotation.z -= this.ballV.x * dt * 4;
    for (const goal of FOOTBALL.goals) {
      if (Math.abs(b.position.z - goal.z) < FOOTBALL.halfWidth && Math.abs(b.position.x - goal.x) < 0.4 && b.position.y < 2.1 && Math.sign(-this.ballV.x) === goal.dir) {
        g.hud.say('', '⚽ GOLOOOO! A praia toda a festejar!', 3);
        g.events.emit('goal');
        this.resetBall();
      }
    }
    if (!g.world.isLand(b.position.x, b.position.z)) this.resetBall();
  }
}
