import * as THREE from 'three';
import { BOTTOM_STYLES, CLOTH_COLORS, HATS, TOP_STYLES, placeById, type CharacterLook } from '@mangole/shared';
import { GeoBuilder } from '../world/GeoBuilder.ts';
import { angolaFlagTexture, waxPrintTexture } from '../world/textures.ts';
import type { Game } from '../core/Game.ts';
import { el } from '../ui/dom.ts';

type Furniture = 'cama' | 'chuveiro' | 'fogao' | 'frigorifico' | 'tv' | 'roupeiro' | 'sofa' | 'porta' | 'mesa';
interface Spot { kind: Furniture; x: number; z: number; label: string }
interface Layout { id: string; label: string; w: number; d: number; ox: number; oz: number; spots: Spot[]; group: THREE.Group; tv: THREE.MeshBasicMaterial; light: THREE.PointLight }

const LABEL: Record<Furniture, string> = {
  cama: 'Dormir', chuveiro: 'Tomar banho', fogao: 'Cozinhar (mantimentos + gás)', frigorifico: 'Abrir o frigorífico (comida)',
  tv: 'Ligar/desligar a televisão', roupeiro: 'Guarda-roupa (mudar de roupa)', sofa: 'Sentar no sofá', porta: 'Sair de casa', mesa: 'Sentar à mesa',
};

// Fictional TV channel and teams.
const NEWS = [
  'TV Banda: chuva forte prevista para Luanda esta tarde.',
  'Desporto: o Kianda Basket vence mais um jogo do campeonato.',
  'Cultura: festival de kizomba na Ilha este fim de semana.',
  'Economia: o preço do peixe sobe no mercado do Kinaxixi.',
  'Trânsito: engarrafamento na Marginal devido a obras.',
  'Novela: "Amor na Banda", episódio 42 — esta noite às 20h.',
];

/**
 * Walkable house interiors (one per house type), placed outside the city and registered as
 * floors in the World. Furniture is interactive: sleep, shower, cook, fridge, TV, wardrobe,
 * sofa and the front door. Actions go through `Life` so the server validates them online.
 */
export class Interiors {
  private layouts = new Map<string, Layout>();
  current: Layout | null = null;
  private houseId = '';
  private panel: HTMLElement;
  private tvOn = false;
  private tvT = 0;
  onAction: (houseId: string, action: string, args?: { look?: unknown }) => Promise<boolean> = async () => false;
  openBag: () => void = () => {};
  sit: () => void = () => {};

  constructor(private game: Game, uiRoot: HTMLElement) {
    this.build('casa_rangel', 'Casa no Rangel', 10, 8, 0xb08a63, 0xe7d2b0, 3000, 3000);
    this.build('casa_baixa', 'Apartamento na Baixa', 14, 10, 0x8d6e4a, 0xf1e6d2, 3100, 3000);
    this.build('casa_marginal', 'Penthouse na Marginal', 20, 14, 0xd8d4cc, 0xf7f5f0, 3220, 3000);
    this.panel = el('div', { class: 'life-panel hidden' });
    uiRoot.appendChild(this.panel);
  }

  get inside() { return this.current !== null; }

  private build(id: string, label: string, w: number, d: number, floor: number, wall: number, ox: number, oz: number) {
    const g = new GeoBuilder();
    const group = new THREE.Group();
    const y = 0.2, H = 2.9, T = 0.15;
    const solid = (x: number, z: number, sw: number, sd: number, h = H) =>
      this.game.world.colliders.add({ x0: ox + x - sw / 2, z0: oz + z - sd / 2, x1: ox + x + sw / 2, z1: oz + z + sd / 2, h: y + h });
    g.box(ox, 0, oz, w + 1, y, d + 1, floor);
    // Walls (no ceiling — the camera looks in from above), door gap on the south wall.
    const door = 1.4;
    // The front (door) wall is a low cut-away so the camera always sees inside.
    for (const [x, z, sw, sd, h] of [[0, -d / 2, w, T, H], [-w / 2, 0, T, d, H], [w / 2, 0, T, d, H], [-(w + door) / 4, d / 2, (w - door) / 2, T, 0.9], [(w + door) / 4, d / 2, (w - door) / 2, T, 0.9]] as const) {
      g.box(ox + x, y, oz + z, sw, h, sd, wall);
      g.box(ox + x, y, oz + z, sw + 0.02, 0.12, sd + 0.02, 0x6d4c41); // skirting
      solid(x, z, sw, sd, h);
    }
    // Window on the north wall — the penthouse gets a wide bay window.
    g.box(ox, y + 1.0, oz - d / 2 + 0.09, Math.min(w * 0.7, id === 'casa_marginal' ? 16 : 3), 1.3, 0.04, 0x9fd8ff);

    const spots: Spot[] = [];
    const spot = (kind: Furniture, x: number, z: number) => spots.push({ kind, x, z, label: LABEL[kind] });
    const L = -w / 2 + 1.3, R = w / 2 - 1.3, N = -d / 2 + 1.0, S = d / 2 - 1.2;
    // Bed with pillow and sheet.
    g.box(ox + L + 0.4, y, oz + N + 0.8, 1.6, 0.45, 2.1, 0x5d4037);
    g.box(ox + L + 0.4, y + 0.45, oz + N + 0.8, 1.5, 0.18, 2.0, 0xf5f5f5);
    g.box(ox + L + 0.4, y + 0.63, oz + N + 0.05, 1.2, 0.12, 0.4, 0xffffff);
    solid(L + 0.4, N + 0.8, 1.6, 2.1, 0.6); spot('cama', L + 0.4, N + 2.2);
    // Wardrobe.
    g.box(ox + L - 0.5, y, oz + S - 1.6, 0.6, 2.1, 1.6, 0x795548);
    solid(L - 0.5, S - 1.6, 0.6, 1.6); spot('roupeiro', L + 0.4, S - 1.6);
    // Kitchen: counter with stove top, gas bottle, fridge.
    g.box(ox + R - 0.2, y, oz + N + 0.2, 0.7, 0.9, 2.4, 0xeceff1);
    g.box(ox + R - 0.2, y + 0.9, oz + N - 0.3, 0.55, 0.05, 0.55, 0x263238);
    g.box(ox + R + 0.35, y, oz + N + 1.1, 0.35, 0.55, 0.35, 0x1565c0);
    g.box(ox + R - 0.2, y, oz + N + 2.0, 0.7, 1.8, 0.7, 0xf5f5f5);
    solid(R - 0.2, N + 1.0, 0.8, 3.0, 1.8);
    spot('fogao', R - 1.2, N + 0.3); spot('frigorifico', R - 1.2, N + 2.0);
    // Shower cubicle.
    g.box(ox + R - 0.3, y, oz + S - 0.4, 1.1, 0.08, 1.1, 0xb0bec5);
    g.box(ox + R - 0.3, y, oz + S - 0.95, 1.1, 2.0, 0.04, 0xcfe8f3);
    spot('chuveiro', R - 0.3, S - 0.4);
    // Living room: sofa facing a TV, coffee table, rug.
    const cx = 0.6, cz = 0.4;
    g.box(ox + cx, y, oz + cz + 1.3, 2.2, 0.45, 0.8, 0x6a1b9a);
    g.box(ox + cx, y + 0.45, oz + cz + 1.65, 2.2, 0.5, 0.15, 0x6a1b9a);
    solid(cx, cz + 1.3, 2.2, 0.8, 0.5); spot('sofa', cx, cz + 0.6);
    g.box(ox + cx, y, oz + cz - 1.6, 1.4, 0.5, 0.4, 0x3e2723);
    g.box(ox + cx, y + 0.5, oz + cz - 1.65, 1.2, 0.7, 0.06, 0x111111);
    solid(cx, cz - 1.6, 1.4, 0.45, 1.2); spot('tv', cx, cz - 0.9);
    g.box(ox + cx, y, oz + cz - 0.2, 0.9, 0.35, 0.6, 0x8d6e63);
    solid(cx, cz - 0.2, 0.9, 0.6, 0.35);
    // Dining table with chairs (bigger homes).
    if (w >= 14) {
      g.box(ox - 2.5, y, oz + 1.5, 1.6, 0.75, 1.0, 0x6d4c41);
      for (const dx of [-0.5, 0.5]) for (const dz of [-0.75, 0.75]) g.box(ox - 2.5 + dx, y, oz + 1.5 + dz, 0.4, 0.45, 0.4, 0x4e342e);
      solid(-2.5, 1.5, 1.6, 1.0, 0.75); spot('mesa', -2.5, 2.5);
    }
    spot('porta', 0, d / 2 - 0.6);
    const mesh = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.receiveShadow = true;
    group.add(mesh);
    const tv = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.6), tv);
    screen.position.set(ox + cx, y + 0.85, oz + cz - 1.61);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3, 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: waxPrintTexture(1) }));
    rug.position.set(ox + cx, y + 0.01, oz + cz);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshLambertMaterial({ map: angolaFlagTexture() }));
    flag.position.set(ox - w / 2 + 0.09, y + 1.8, oz + 0.5);
    flag.rotation.y = Math.PI / 2;
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), new THREE.MeshLambertMaterial({ color: 0x2e7d32 }));
    plant.position.set(ox + R - 0.4, y + 0.7, oz + 1.5);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.5, 8), new THREE.MeshLambertMaterial({ color: 0xb5523b }));
    pot.position.set(ox + R - 0.4, y + 0.25, oz + 1.5);
    const light = new THREE.PointLight(0xfff1d6, 0, Math.max(w, d) * 1.6, 1.4);
    light.position.set(ox, y + 2.6, oz);
    group.add(screen, rug, flag, plant, pot, light);
    group.visible = false;
    this.game.scene.add(group);
    this.game.world.addFloor({ x0: ox - w / 2, z0: oz - d / 2, x1: ox + w / 2, z1: oz + d / 2 + 0.6 }, y, label);
    this.layouts.set(id, { id, label, w, d, ox, oz, spots, group, tv, light });
  }

  enter(houseId: string) {
    const l = this.layouts.get(houseId);
    const place = placeById(houseId);
    if (!l || !place) return;
    this.houseId = houseId;
    this.current = l;
    l.group.visible = true;
    l.light.intensity = 9;
    this.game.interiorDoor = new THREE.Vector3(place.x, 0, place.z);
    this.game.env.indoor = true;
    this.game.player.teleport(l.ox, l.oz + l.d / 2 - 1.2, this.game.world, Math.PI);
    this.game.rig.yaw = 0;
    this.game.rig.pitch = 0.75;
    this.game.hud.toast(`Bem-vindo a casa — ${l.label}`, 'good');
  }

  exit() {
    const l = this.current;
    if (!l) return;
    const door = this.game.interiorDoor!;
    l.group.visible = false;
    l.light.intensity = 0;
    this.current = null;
    this.game.interiorDoor = null;
    this.game.env.indoor = false;
    this.tvOn = false;
    l.tv.color.setHex(0x050505);
    this.panel.classList.add('hidden');
    this.game.player.teleport(door.x, door.z - 1.5, this.game.world, Math.PI);
    this.game.rig.pitch = 0.28;
  }

  private wardrobe() {
    const before = { ...this.game.player.model.look };
    const look: CharacterLook = { ...before };
    const preview = () => this.game.player.model.setLook(look);
    const render = () => {
      const chips = (label: string, key: keyof CharacterLook, names: string[]) => el('div', { class: 'cc-field' }, el('label', {}, label),
        el('div', { class: 'chips' }, ...names.map((n, i) => { const b = el('button', { class: `chip ${look[key] === i ? 'on' : ''}`, type: 'button' }, n); b.onclick = () => { (look as unknown as Record<string, number>)[key] = i; preview(); render(); }; return b; })));
      const sw = (label: string, key: keyof CharacterLook) => el('div', { class: 'cc-field' }, el('label', {}, label),
        el('div', { class: 'swatches' }, ...CLOTH_COLORS.map((c, i) => { const b = el('button', { class: `sw ${look[key] === i ? 'on' : ''}`, type: 'button', style: `background:#${c.toString(16).padStart(6, '0')}` }); b.onclick = () => { (look as unknown as Record<string, number>)[key] = i; preview(); render(); }; return b; })));
      const ok = el('button', { class: 'mbtn primary', type: 'button' }, el('span', {}, 'Vestir'));
      ok.onclick = async () => { if (!(await this.onAction(this.houseId, 'wardrobe', { look }))) this.game.player.model.setLook(before); this.panel.classList.add('hidden'); };
      const no = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, 'Cancelar'));
      no.onclick = () => { this.game.player.model.setLook(before); this.panel.classList.add('hidden'); };
      this.panel.replaceChildren(el('h3', {}, '👔 Guarda-roupa'), el('p', { class: 'muted' }, 'Mudar de roupa em casa é grátis. Para o cabelo, vai ao barbeiro.'),
        chips('Parte de cima', 'top', TOP_STYLES), sw('Cor', 'topColor'), chips('Padrão', 'pattern', ['Sol de Benguela', 'Kianda', 'Mussulo', 'Welwitschia']),
        chips('Parte de baixo', 'bottom', BOTTOM_STYLES), sw('Cor de baixo', 'bottomColor'), chips('Chapéu', 'hat', HATS), el('div', { class: 'cc-actions' }, no, ok));
    };
    render();
    this.game.input.unlock();
    this.panel.classList.remove('hidden');
  }

  update(dt: number) {
    const l = this.current, g = this.game;
    if (!l) return;
    if (this.tvOn) {
      this.tvT += dt;
      if (this.tvT > 0.15) { this.tvT = 0; l.tv.color.setHSL(Math.random(), 0.5, 0.35 + Math.random() * 0.3); }
    }
    const p = g.player.pos;
    let best: Spot | null = null, bd = 1.6;
    for (const s of l.spots) {
      const d = Math.hypot(l.ox + s.x - p.x, l.oz + s.z - p.z);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best || !this.panel.classList.contains('hidden')) return;
    g.hud.setPrompt(`E — ${best.label}`);
    if (!g.input.wasPressed('KeyE')) return;
    switch (best.kind) {
      case 'porta': this.exit(); break;
      case 'cama': void this.onAction(this.houseId, 'sleep'); break;
      case 'chuveiro': void this.onAction(this.houseId, 'shower'); break;
      case 'fogao': void this.onAction(this.houseId, 'cook'); break;
      case 'frigorifico': this.openBag(); break;
      case 'roupeiro': this.wardrobe(); break;
      case 'sofa': case 'mesa': this.sit(); break;
      case 'tv':
        this.tvOn = !this.tvOn;
        if (!this.tvOn) l.tv.color.setHex(0x050505);
        else g.hud.say('TV', NEWS[Math.floor(Math.random() * NEWS.length)], 5);
        break;
    }
  }
}
