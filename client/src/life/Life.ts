import {
  CLOTH_COLORS, FOODS, HAIR_COLORS, HAIR_STYLES, HATS, PLACES, TANK_LITRES, TOP_STYLES, BOTTOM_STYLES,
  actionsFor, performAction, placeById, type ActionEffect, type ActionResult, type StreetEffect, type CharacterLook, type Place, type Profile,
} from '@mangole/shared';
import * as THREE from 'three';
import type { Game } from '../core/Game.ts';
import type { Session } from '../core/Session.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import { buildPlaceProps } from './PlaceProps.ts';
import { Police } from './Police.ts';
import { Jobs } from './Jobs.ts';
import { Interiors } from './Interiors.ts';
import { registerSheet } from '../ui/sheets.ts';
import { StreetObjects } from './StreetObjects.ts';
import type { Particles } from '../world/Particles.ts';
import { el } from '../ui/dom.ts';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/**
 * Everyday life: places you can use (bank, fuel, hospital, dealer, clothes, food, houses, jobs,
 * police), needs (hunger, energy), death → hospital, arrests, and applying the results of
 * actions — locally offline, or as confirmed by the authoritative server online.
 */
export class Life {
  readonly police: Police;
  readonly jobs: Jobs;
  readonly interiors: Interiors;
  readonly street: StreetObjects;
  private sitting = false;
  private smellCd = 20;
  private labels: { sprite: THREE.Sprite; place: Place }[];
  private panel: HTMLElement;
  private fade: HTMLElement;
  private pending: ((r: ActionResult & { streetEffect?: StreetEffect }) => void) | null = null;
  private needsSync = 0;
  private reviving = false;
  /** Online: send an action to the server (returns false when offline). */
  sendAct: (place: string, action: string, args: { amount?: number; look?: unknown }) => boolean = () => false;
  sendNeeds: (h: number, e: number, y: number) => void = () => {};

  constructor(private game: Game, private vm: VehicleManager, private session: Session, fx: Particles, uiRoot: HTMLElement) {
    const props = buildPlaceProps(game.world, game.renderer.shadowMap.enabled);
    game.scene.add(props.group);
    this.labels = props.labels;
    this.police = new Police(game, vm, fx);
    this.jobs = new Jobs(game, vm);
    this.panel = el('div', { class: 'life-panel hidden' });
    registerSheet(this.panel, () => { const p = this.session.profile; if (p) this.game.player.model.setLook(p.look); this.close(); });
    this.fade = el('div', { class: 'fade' });
    uiRoot.append(this.panel, this.fade);
    this.police.onArrest = () => void this.arrest();
    this.interiors = new Interiors(game, uiRoot);
    this.interiors.onAction = async (house, action, args) => (await this.act(house, action, args ?? {})).ok;
    this.interiors.sit = () => { game.player.forcedAnim = 'sit'; this.sitting = true; };
    this.street = new StreetObjects(game, vm, session, fx, uiRoot);
    this.street.run = (send, local) => this.run(send, local);
    this.street.onEat = id => this.eat(id, false);
    game.events.on('ate', (id: string) => this.eat(id));
  }

  /** Server reply for an action (online mode). */
  onServerResult(r: ActionResult & { profile: Profile }) {
    if (this.session.profile) Object.assign(this.session.profile, r.profile);
    this.session.setMoney(r.profile.money);
    if (this.pending) { const p = this.pending; this.pending = null; p(r); }
    else if (r.msg) this.game.hud.toast(r.msg, r.ok ? 'good' : 'bad');
  }

  /** Run an action: server-authoritative online (await its reply), local rules offline. */
  async run<T extends ActionResult>(send: () => boolean, local: () => T): Promise<T & { streetEffect?: StreetEffect }> {
    if (send()) {
      return await new Promise(res => {
        const done = res as (r: ActionResult & { streetEffect?: StreetEffect }) => void;
        this.pending = done;
        setTimeout(() => { if (this.pending === done) { this.pending = null; done({ ok: false, msg: 'O servidor não respondeu.' }); } }, 5000);
      });
    }
    const r = local();
    if (r.ok) { this.session.setMoney(this.session.profile!.money); this.session.save(); }
    return r;
  }

  /** Perform a place action (bank, house, dealer…). */
  async act(placeId: string, action: string, args: { amount?: number; look?: unknown } = {}): Promise<ActionResult> {
    const r = await this.run(() => this.sendAct(placeId, action, args), () => performAction(this.session.profile!, placeId, action, args, Date.now()));
    this.game.hud.toast(r.msg, r.ok ? 'good' : 'bad');
    if (r.ok && r.effect) this.apply(r.effect, placeId);
    return r;
  }

  private apply(e: ActionEffect, placeId: string) {
    const g = this.game, p = this.session.profile!;
    switch (e.kind) {
      case 'heal': g.player.health = 100; break;
      case 'eat': this.eat(e.food, false); break;
      case 'refuel': if (this.vm.driving) this.vm.driving.fuel = Math.min(TANK_LITRES, this.vm.driving.fuel + e.litres); break;
      case 'look': g.player.model.setLook(e.look); break;
      case 'clearWanted': this.police.clear(); break;
      case 'startJob': this.jobs.start(e.job); break;
      case 'shower': p.needs.hygiene = 100; break;
      case 'cook': break;
      case 'sleep':
        this.fade.classList.add('on');
        setTimeout(() => {
          g.env.time = (g.env.time + 8) % 24;
          p.needs.energy = 100;
          g.player.health = Math.min(100, g.player.health + 40);
          this.session.save();
          this.fade.classList.remove('on');
        }, 900);
        break;
      case 'spawnVehicle': {
        const place = placeById(placeId)!;
        const at = place.type === 'dealer' ? { x: 525, z: 40, h: 0 } : { x: place.x + 8, z: place.z - 4.5, h: Math.PI / 2 };
        const v = this.vm.spawn(e.vehicle, at.x, at.z, at.h, 0);
        v.owned = true;
        v.fuel = TANK_LITRES;
        break;
      }
    }
  }

  /** Food restores hunger and some health (from the backpack or a restaurant). */
  eat(id: string, fromBag = true) {
    const f = FOODS.find(x => x.id === id);
    const p = this.session.profile;
    if (!f || !p) return;
    p.needs.hunger = Math.min(100, p.needs.hunger + f.heal * 1.4);
    if (!fromBag) this.game.player.health = Math.min(100, this.game.player.health + f.heal);
  }

  private async arrest() {
    const g = this.game;
    this.vm.ejectNow();
    this.jobs.stop(false);
    const busted = el('div', { class: 'busted' }, 'PRESO!');
    document.body.appendChild(busted);
    this.fade.classList.add('on');
    await new Promise(r => setTimeout(r, 1200));
    const st = placeById('esquadra')!;
    g.player.teleport(st.x, st.z - 2, g.world);
    await this.act('esquadra', 'arrest');
    this.police.clear();
    this.fade.classList.remove('on');
    setTimeout(() => busted.remove(), 1500);
  }

  private async revive() {
    if (this.reviving) return;
    this.reviving = true;
    const g = this.game;
    this.vm.ejectNow();
    this.jobs.stop(false);
    this.police.clear();
    g.hud.say('', '💀 Desmaiaste…', 2);
    this.fade.classList.add('on');
    await new Promise(r => setTimeout(r, 1400));
    const h = placeById('hospital')!;
    g.player.teleport(h.x, h.z - 2, g.world);
    g.player.health = 100;
    const p = this.session.profile!;
    p.needs.hunger = Math.max(p.needs.hunger, 40);
    p.needs.energy = Math.max(p.needs.energy, 40);
    await this.act('hospital', 'revive');
    this.fade.classList.remove('on');
    this.reviving = false;
  }

  // ------------------------------------------------------------------ panels
  private close() { this.panel.classList.add('hidden'); }

  private open(place: Place) {
    const p = this.session.profile!;
    this.game.input.unlock();
    const now = Date.now();
    const money = el('div', { class: 'money-line' }, el('span', {}, 'Bolso: ', el('b', {}, `Kz ${p.money.toLocaleString('pt-PT')}`)), el('span', {}, 'Banco: ', el('b', {}, `Kz ${p.bank.toLocaleString('pt-PT')}`)));
    const head = [el('h3', {}, place.name), money];
    if (place.house) {
      const owned = p.houses.includes(place.id), until = p.rentals[place.id] ?? 0;
      head.push(el('p', { class: 'muted' }, `${place.house.label}. ${owned ? 'É tua.' : until > now ? `Arrendada até ${new Date(until).toLocaleString('pt-PT')}.` : `Renda Kz ${place.house.rentPerWeek.toLocaleString('pt-PT')}/semana · venda Kz ${place.house.price.toLocaleString('pt-PT')}`}`));
    }
    const buttons: HTMLElement[] = [];
    if (place.house && (p.houses.includes(place.id) || (p.rentals[place.id] ?? 0) > now)) {
      const enter = el('button', { class: 'mbtn primary act', type: 'button' }, el('span', {}, '🚪 Entrar em casa'));
      enter.onclick = () => { this.close(); this.interiors.enter(place.id); };
      buttons.push(enter);
    }
    if (place.type === 'atm') {
      for (const action of ['deposit', 'withdraw'] as const) {
        const row = el('div', { class: 'chips' });
        for (const amt of [1000, 5000, 20000]) {
          const b = el('button', { class: 'chip', type: 'button' }, `${action === 'deposit' ? 'Depositar' : 'Levantar'} ${amt.toLocaleString('pt-PT')}`);
          b.onclick = async () => { await this.act(place.id, action, { amount: amt }); this.open(place); };
          row.append(b);
        }
        const all = el('button', { class: 'chip', type: 'button' }, action === 'deposit' ? 'Depositar tudo' : 'Levantar tudo');
        all.onclick = async () => { const n = action === 'deposit' ? p.money : p.bank; if (n > 0) await this.act(place.id, action, { amount: n }); this.open(place); };
        row.append(all);
        buttons.push(row);
      }
    } else if (place.type === 'clothes') {
      buttons.push(this.restylePanel(place));
    } else if (place.type === 'fuel') {
      const v = this.vm.driving;
      const missing = v ? TANK_LITRES - v.fuel : 0;
      const b = el('button', { class: 'mbtn act', type: 'button' }, el('span', {}, v ? `Encher o depósito (${missing.toFixed(0)} L)` : 'Entra num veículo para abastecer'), el('small', {}, v ? `Kz ${Math.ceil(missing * 300).toLocaleString('pt-PT')}` : ''));
      b.onclick = async () => { if (v) { await this.act(place.id, 'refuel', { amount: missing }); this.close(); } };
      buttons.push(b);
    } else {
      for (const a of actionsFor(place, p, now)) {
        const b = el('button', { class: 'mbtn act', type: 'button' }, el('span', {}, a.label), el('small', {}, a.price !== undefined ? `Kz ${a.price.toLocaleString('pt-PT')}` : ''));
        b.onclick = async () => {
          const r = await this.act(place.id, a.id);
          if (r.ok && (a.id === 'sleep' || a.id.startsWith('job:') || a.id.startsWith('garage:') || a.id.startsWith('buy:'))) this.close();
          else this.open(place);
        };
        buttons.push(b);
      }
      if (place.type === 'jobs' && this.jobs.job) {
        const stop = el('button', { class: 'mbtn act', type: 'button' }, el('span', {}, 'Terminar o turno atual'));
        stop.onclick = () => { this.jobs.stop(); this.close(); };
        buttons.unshift(stop);
      }
    }
    const close = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, 'Fechar'));
    close.onclick = () => this.close();
    this.panel.replaceChildren(...head, ...buttons, close);
    this.panel.classList.remove('hidden');
  }

  /** Barber + clothes shop: preview on your character, pay to keep it. */
  private restylePanel(place: Place) {
    const p = this.session.profile!;
    const look: CharacterLook = { ...p.look };
    const wrap = el('div');
    const preview = () => this.game.player.model.setLook(look);
    const chips = (label: string, key: keyof CharacterLook, names: string[]) => el('div', { class: 'cc-field' }, el('label', {}, label),
      el('div', { class: 'chips' }, ...names.map((n, i) => { const b = el('button', { class: `chip ${look[key] === i ? 'on' : ''}`, type: 'button' }, n); b.onclick = () => { (look as unknown as Record<string, number>)[key] = i; preview(); render(); }; return b; })));
    const sw = (label: string, key: keyof CharacterLook, colors: number[]) => el('div', { class: 'cc-field' }, el('label', {}, label),
      el('div', { class: 'swatches' }, ...colors.map((c, i) => { const b = el('button', { class: `sw ${look[key] === i ? 'on' : ''}`, type: 'button', style: `background:${hex(c)}` }); b.onclick = () => { (look as unknown as Record<string, number>)[key] = i; preview(); render(); }; return b; })));
    const render = () => {
      const buy = el('button', { class: 'mbtn primary', type: 'button' }, el('span', {}, 'Comprar visual'), el('small', {}, 'Kz 3 500'));
      buy.onclick = async () => { const r = await this.act(place.id, 'restyle', { look }); if (!r.ok) this.game.player.model.setLook(p.look); this.close(); };
      const cancel = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, 'Desistir'));
      cancel.onclick = () => { this.game.player.model.setLook(p.look); this.close(); };
      wrap.replaceChildren(chips('Cabelo', 'hair', HAIR_STYLES), sw('Cor do cabelo', 'hairColor', HAIR_COLORS), chips('Chapéu', 'hat', HATS),
        chips('Parte de cima', 'top', TOP_STYLES), sw('Cor', 'topColor', CLOTH_COLORS), chips('Padrão', 'pattern', ['Sol de Benguela', 'Kianda', 'Mussulo', 'Welwitschia']),
        chips('Parte de baixo', 'bottom', BOTTOM_STYLES), sw('Cor de baixo', 'bottomColor', CLOTH_COLORS), el('div', { class: 'cc-actions' }, cancel, buy));
    };
    render();
    return wrap;
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number) {
    const g = this.game, p = this.session.profile;
    this.police.update(dt);
    this.jobs.update(dt);
    this.street.update(dt);
    if (g.mode !== 'play' || !p) { this.close(); return; }

    // Needs: hunger empties in ~2 game days, energy in ~3 (faster when running).
    const running = g.player.speed > 4 && !g.player.driving;
    p.needs.hunger = Math.max(0, p.needs.hunger - dt * 0.035);
    p.needs.energy = Math.max(0, p.needs.energy - dt * (running ? 0.06 : 0.023));
    p.needs.hygiene = Math.max(0, p.needs.hygiene - dt * (running ? 0.04 : 0.02));
    if (p.needs.hunger < 12) g.player.health -= dt * 0.35;
    if (p.needs.hygiene < 20) {
      this.smellCd -= dt;
      if (this.smellCd <= 0 && g.obstacles.some(o => Math.hypot(o.x - g.player.pos.x, o.z - g.player.pos.z) < 5)) {
        this.smellCd = 45;
        g.hud.say('Peão', ['Xé, estás a cheirar mal, kamba!', 'Epá, vai tomar banho!', 'Hum… que cheiro é esse?'][Math.floor(Math.random() * 3)], 3);
      }
    }
    if (this.sitting && (g.input.axis(['KeyS'], ['KeyW']) !== 0 || g.input.axis(['KeyA'], ['KeyD']) !== 0)) { this.sitting = false; g.player.forcedAnim = null; }
    if (p.needs.energy < 10) g.player.stamina = Math.min(g.player.stamina, 0.15);
    g.hud.setNeeds(p.needs.hunger, p.needs.energy, p.needs.hygiene);
    // Fitter characters tire less when running.
    if (running) g.player.stamina = Math.min(1, g.player.stamina + dt * 0.04 * (p.stats.fitness / 100));
    g.hud.setBank(p.bank);
    if (g.player.health <= 0) void this.revive();
    this.needsSync += dt;
    if (this.needsSync > 30) { this.needsSync = 0; this.sendNeeds(p.needs.hunger, p.needs.energy, p.needs.hygiene); }

    if (this.interiors.inside) { this.interiors.update(dt); this.close(); return; }
    // Labels only near, interaction with the closest place.
    const pos = this.vm.driving ? this.vm.driving.pos : g.player.pos;
    let best: Place | null = null, bd = Infinity;
    for (const l of this.labels) {
      const d = Math.hypot(l.place.x - pos.x, l.place.z - pos.z);
      l.sprite.visible = d < 70 && d > 6; // up close the panel/prompt already names the place
      const range = l.place.type === 'fuel' ? 12 : l.place.type === 'hospital' || l.place.type === 'dealer' ? 6 : 3.2;
      const allowed = l.place.type === 'fuel' ? !!this.vm.driving : !this.vm.driving;
      if (allowed && d < range && d < bd) { bd = d; best = l.place; }
    }
    if (best && this.panel.classList.contains('hidden')) {
      g.hud.setPrompt(`E — ${best.name}`);
      if (g.input.wasPressed('KeyE')) this.open(best);
    } else if (!best) this.close();
  }

  get places() { return PLACES; }
}
