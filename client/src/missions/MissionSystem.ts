import * as THREE from 'three';
import { registerSheet } from '../ui/sheets.ts';
import {
  DISCOVERY_REWARD, FOODS, MISSIONS, STORY_NPCS, randomLook, rng,
  type Line, type Mission, type Step, type StoryNpc,
} from '@mangole/shared';
import type { Game } from '../core/Game.ts';
import type { Session } from '../core/Session.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import { CharacterModel } from '../player/CharacterModel.ts';
import { Marker, makeLabel } from './Markers.ts';
import { el } from '../ui/dom.ts';

interface NpcView { npc: StoryNpc; model: CharacterModel; label: THREE.Sprite; marker: Marker }

interface Racer { v: Vehicle; idx: number; t: number; speed: number; done: boolean }

interface Active {
  m: Mission;
  step: number;
  startedAt: number;
  timer: number;           // remaining seconds for timed steps (or Infinity)
  vehicle: Vehicle | null; // the mission vehicle
  marker: Marker | null;
  stops: [number, number][];
  stopIdx: number;
  waiting: CharacterModel | null;
  racers: Racer[];
  cp: number;
  countdown: number;
  target: Racer | null;    // follow step
  tooClose: number; tooFar: number;
  dance: number;
}

/**
 * Runs data-driven missions (shared/missions.ts): story characters in the world, dialogue,
 * objectives with markers and timers, pickups, deliveries, races and tailing missions.
 * Online, the reward is requested from the server (authoritative); offline it is applied locally.
 */
export class MissionSystem {
  private npcs: NpcView[] = [];
  active: Active | null = null;
  private dialogue: { lines: Line[]; i: number; done: () => void } | null = null;
  private box: HTMLElement;
  private offer: HTMLElement;
  private banner: HTMLElement;
  private rand = rng(Date.now() & 0xffff);
  /** Hook for the network layer: return true if the server will handle the reward. */
  requestReward: (missionId: string, seconds: number) => boolean = () => false;
  onFlash: (good: boolean) => void = () => {};
  onBuy: (item: string) => void = () => {};

  constructor(private game: Game, private vm: VehicleManager, private session: Session, uiRoot: HTMLElement) {
    for (const npc of STORY_NPCS) {
      const model = new CharacterModel(npc.look, true);
      model.root.position.set(npc.x, game.world.groundY(npc.x, npc.z), npc.z);
      model.root.rotation.y = npc.yaw;
      const label = makeLabel(npc.name, npc.role.length > 34 ? npc.role.slice(0, 32) + '…' : npc.role);
      label.position.set(0, 2.45, 0);
      model.root.add(label);
      const marker = new Marker(0xffcb00, 1.6, 14).at(npc.x, model.root.position.y, npc.z);
      game.scene.add(model.root, marker.group);
      this.npcs.push({ npc, model, label, marker });
    }
    this.box = el('div', { class: 'dlg-box hidden' });
    this.offer = el('div', { class: 'mission-offer hidden' });
    this.banner = el('div', { class: 'mission-banner hidden' });
    uiRoot.append(this.box, this.offer, this.banner);
    registerSheet(this.offer, () => { this.offer.classList.add('hidden'); this.game.paused = false; });
    registerSheet(() => this.journalEl, () => { this.journalEl?.remove(); this.journalEl = null; });
    addEventListener('keydown', e => {
      if (!this.dialogue) return;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); this.advanceDialogue(); }
    });
    this.box.addEventListener('click', () => this.advanceDialogue());
  }

  // ------------------------------------------------------------------ availability
  private done(id: string) { return this.session.profile?.completedMissions.includes(id) ?? false; }
  available(m: Mission) { return m.requires.every(r => this.done(r)) && (m.repeatable || !this.done(m.id)); }
  missionsFor(npcId: string) { return MISSIONS.filter(m => m.giver === npcId && this.available(m)); }
  /** The next story mission to point the player at. */
  nextStory() { return MISSIONS.find(m => m.category !== 'trabalho' && this.available(m)); }

  // ------------------------------------------------------------------ dialogue & offers
  private say(lines: Line[], done: () => void) {
    this.dialogue = { lines, i: 0, done };
    this.game.paused = true;
    this.game.input.unlock();
    this.renderDialogue();
  }
  private renderDialogue() {
    const d = this.dialogue!;
    const [who, text] = d.lines[d.i];
    this.box.replaceChildren(el('b', {}, who), el('p', {}, text), el('small', {}, `${d.i + 1}/${d.lines.length} · E / Espaço para continuar`));
    this.box.classList.remove('hidden');
  }
  private advanceDialogue() {
    const d = this.dialogue;
    if (!d) return;
    d.i++;
    if (d.i < d.lines.length) { this.renderDialogue(); return; }
    this.dialogue = null;
    this.box.classList.add('hidden');
    this.game.paused = false;
    d.done();
  }

  private showOffer(npc: StoryNpc) {
    const list = this.missionsFor(npc.id);
    this.game.paused = true;
    this.game.input.unlock();
    const close = () => { this.offer.classList.add('hidden'); this.game.paused = false; };
    const cards = list.map(m => {
      const b = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, m.title), el('small', {}, `Kz ${m.reward.toLocaleString('pt-PT')}${m.repeatable ? ' · repetível' : ''}`));
      b.onclick = () => { close(); this.start(m); };
      return el('div', { class: 'offer-item' }, b, el('p', {}, m.summary));
    });
    const menuItems: Record<string, string[]> = { esperanca: ['mufete', 'funge', 'muamba'], lurdes: ['banana', 'ginguba', 'kissangua'] };
    const shop = (menuItems[npc.id] ?? []).map(id => {
      const f = FOODS.find(x => x.id === id)!;
      const b = el('button', { class: 'chip', type: 'button' }, `${f.name} · Kz ${f.price.toLocaleString('pt-PT')}`);
      b.onclick = () => this.onBuy(id);
      return b;
    });
    if (shop.length) cards.push(el('div', { class: 'offer-item' }, el('h4', {}, npc.id === 'esperanca' ? 'Comer no restaurante' : 'Fruta e petiscos'), el('div', { class: 'chips' }, ...shop)));
    const no = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, 'Agora não'));
    no.onclick = close;
    this.offer.replaceChildren(el('h3', {}, npc.name), el('div', { class: 'muted' }, npc.role),
      ...(cards.length ? cards : [el('p', {}, 'Não há nada para ti agora. Volta mais tarde, kamba.')]), no);
    this.offer.classList.remove('hidden');
  }

  private flash(title: string, sub: string, good: boolean) {
    this.onFlash(good);
    this.banner.className = `mission-banner ${good ? 'good' : 'bad'}`;
    this.banner.replaceChildren(el('b', {}, title), el('span', {}, sub));
    setTimeout(() => this.banner.classList.add('hidden'), 4200);
  }

  // ------------------------------------------------------------------ lifecycle
  start(m: Mission) {
    this.cancel(false);
    this.active = {
      m, step: -1, startedAt: performance.now(), timer: Infinity, vehicle: null, marker: null, stops: [], stopIdx: 0, waiting: null,
      racers: [], cp: 0, countdown: 0, target: null, tooClose: 0, tooFar: 0, dance: 0,
    };
    this.game.hud.toast(`Missão: ${m.title}`, 'info');
    this.nextStep();
  }

  private get step(): Step | undefined { return this.active ? this.active.m.steps[this.active.step] : undefined; }

  private nextStep() {
    const a = this.active!;
    this.clearStepVisuals();
    a.step++;
    const s = this.step;
    if (!s) { this.complete(); return; }
    a.timer = 'timeLimit' in s && s.timeLimit ? s.timeLimit : Infinity;
    const scene = this.game.scene, w = this.game.world;
    switch (s.type) {
      case 'talk':
        this.game.hud.setObjective(null);
        this.say(s.lines, () => this.nextStep());
        return;
      case 'enter': {
        const v = this.vm.spawn(s.kind, s.spawn.x, s.spawn.z, s.spawn.heading, 0);
        v.repair();
        a.vehicle = v;
        a.marker = new Marker(0x4fc3f7, 2.5, 20).at(v.pos.x, v.pos.y, v.pos.z);
        scene.add(a.marker.group);
        break;
      }
      case 'goto': case 'deliver':
        a.marker = new Marker(0xffcb00, s.type === 'deliver' ? 5 : (s.r ?? 4)).at(s.x, w.groundY(s.x, s.z), s.z);
        scene.add(a.marker.group);
        break;
      case 'pickup': {
        a.stops = s.stops.length ? s.stops : this.randomStops(3);
        a.stopIdx = 0;
        this.placeStop();
        break;
      }
      case 'race': {
        a.cp = 0;
        a.countdown = 3.5;
        const start = a.vehicle?.pos ?? this.game.player.pos;
        a.racers = [];
        for (let i = 0; i < s.rivals; i++) {
          const v = this.vm.spawn('carro', start.x - 9 - i * 7, start.z + (i % 2 ? -3 : 3), Math.PI / 2, i + 2);
          v.driver = 'npc';
          a.racers.push({ v, idx: 0, t: 0, speed: 26 + this.rand() * 5, done: false });
        }
        this.placeCheckpoint();
        break;
      }
      case 'follow': {
        const p = s.path[0];
        const v = this.vm.spawn(s.kind, p[0], p[1], Math.PI / 2, 1);
        v.driver = 'npc';
        v.parts.bodyMat.color.setHex(0x111111);
        a.target = { v, idx: 0, t: 0, speed: s.speed, done: false };
        a.tooClose = 0; a.tooFar = 0;
        break;
      }
      case 'dance':
        a.dance = s.seconds;
        break;
    }
    this.game.hud.setObjective(`<b>${a.m.title}</b>${s.text}`);
  }

  private randomStops(n: number): [number, number][] {
    const nodes = this.game.world.graph.nodes.filter(nd => Math.hypot(nd.x - this.game.player.pos.x, nd.z - this.game.player.pos.z) < 600);
    const out: [number, number][] = [];
    for (let i = 0; i < n && nodes.length; i++) {
      const nd = nodes.splice(Math.floor(this.rand() * nodes.length), 1)[0];
      out.push([nd.x + 16, nd.z + 3]);
    }
    return out;
  }

  private placeStop() {
    const a = this.active!;
    const [x, z] = a.stops[a.stopIdx];
    const y = this.game.world.groundY(x, z);
    a.marker = new Marker(0x66bb6a, 4).at(x, y, z);
    a.waiting = new CharacterModel(randomLook(this.rand), false);
    a.waiting.root.position.set(x + 2.5, y, z + 2.5);
    this.game.scene.add(a.marker.group, a.waiting.root);
  }

  private placeCheckpoint() {
    const a = this.active!, s = this.step as Extract<Step, { type: 'race' }>;
    const [x, z] = s.points[a.cp];
    a.marker?.dispose(this.game.scene);
    const last = a.cp === s.points.length - 1;
    a.marker = new Marker(last ? 0xffffff : 0xcc092f, 7, 30).at(x, this.game.world.groundY(x, z), z);
    this.game.scene.add(a.marker.group);
  }

  private clearStepVisuals() {
    const a = this.active;
    if (!a) return;
    a.marker?.dispose(this.game.scene);
    a.marker = null;
    if (a.waiting) { this.game.scene.remove(a.waiting.root); a.waiting = null; }
    for (const r of a.racers) this.vm.remove(r.v);
    a.racers = [];
    if (a.target) { this.vm.remove(a.target.v); a.target = null; }
    this.game.player.forcedAnim = null;
  }

  fail(reason: string) {
    if (!this.active) return;
    const title = this.active.m.title;
    this.cancel(true);
    this.flash('MISSÃO FALHADA', `${title} — ${reason}`, false);
  }

  cancel(keepVehicle: boolean) {
    if (!this.active) return;
    this.clearStepVisuals();
    if (!keepVehicle && this.active.vehicle && this.vm.current !== this.active.vehicle) this.vm.remove(this.active.vehicle);
    this.active = null;
    this.game.hud.setObjective(null);
  }

  private complete() {
    const a = this.active!;
    const m = a.m;
    const seconds = (performance.now() - a.startedAt) / 1000;
    this.cancel(true);
    this.flash('MISSÃO CUMPRIDA', `${m.title}  +Kz ${m.reward.toLocaleString('pt-PT')}`, true);
    if (!this.requestReward(m.id, seconds)) this.applyReward(m.id, m.reward);
  }

  /** Apply a reward locally (offline) or as confirmed by the server (online). */
  applyReward(missionId: string, amount: number) {
    const p = this.session.profile;
    if (!p) return;
    if (!p.completedMissions.includes(missionId)) p.completedMissions.push(missionId);
    p.stats.missionsDone++;
    if (!this.session.online) this.session.addMoney(amount);
    this.session.save();
    const next = this.nextStory();
    if (next) setTimeout(() => this.game.hud.toast(`Próxima: fala com ${STORY_NPCS.find(n => n.id === next.giver)?.name} (${next.title})`, 'info'), 4500);
  }

  // ------------------------------------------------------------------ per-frame
  update(dt: number) {
    const g = this.game, p = g.player;
    // Story characters: idle animation, face the player when close, marker only if they have work.
    let nearNpc: NpcView | null = null;
    for (const v of this.npcs) {
      const d = Math.hypot(v.npc.x - p.pos.x, v.npc.z - p.pos.z);
      const has = !this.active && this.missionsFor(v.npc.id).length > 0;
      v.marker.group.visible = has;
      if (has) v.marker.update(dt);
      if (d < 60) {
        v.model.animate(dt, 0);
        if (d < 8) v.model.root.rotation.y = Math.atan2(p.pos.x - v.npc.x, p.pos.z - v.npc.z);
      }
      if (d < 2.8 && !p.driving) nearNpc = v;
    }
    if (nearNpc && !this.active) {
      g.hud.setPrompt(`E — Falar com ${nearNpc.npc.name}`);
      if (g.input.wasPressed('KeyE')) this.showOffer(nearNpc.npc);
    }

    this.discoveries();
    this.journal();

    const a = this.active, s = this.step;
    if (!a || !s) return;
    a.marker?.update(dt);
    if (a.timer !== Infinity) {
      a.timer -= dt;
      g.hud.setObjective(`<b>${a.m.title} · ${Math.max(0, Math.ceil(a.timer))} s</b>${s.type !== 'talk' ? s.text : ''}`);
      if (a.timer <= 0) { this.fail('Acabou o tempo.'); return; }
    }
    if (a.vehicle && a.vehicle.wrecked && s.type !== 'talk') { this.fail('O veículo ficou destruído.'); return; }
    const driving = this.vm.driving;
    const inMissionVehicle = !!a.vehicle && driving === a.vehicle;
    const pos = driving ? driving.pos : p.pos;
    const near = (x: number, z: number, r: number) => Math.hypot(pos.x - x, pos.z - z) < r;

    switch (s.type) {
      case 'enter':
        if (a.vehicle && a.marker) a.marker.at(a.vehicle.pos.x, a.vehicle.pos.y, a.vehicle.pos.z);
        if (inMissionVehicle) this.nextStep();
        break;
      case 'goto':
        if ((!s.inVehicle || driving) && near(s.x, s.z, s.r ?? 4)) this.nextStep();
        break;
      case 'deliver':
        if (s.maxDamage !== undefined && a.vehicle && a.vehicle.damage > s.maxDamage) { this.fail('A carga estragou-se (veículo muito danificado).'); return; }
        if (near(s.x, s.z, 6) && (!driving || driving.speed < 3)) this.nextStep();
        break;
      case 'pickup': {
        const [x, z] = a.stops[a.stopIdx];
        if (inMissionVehicle && near(x, z, 7) && driving!.speed < 2) {
          a.stopIdx++;
          g.hud.toast(`Passageiro entrou (${a.stopIdx}/${a.stops.length})`, 'good');
          a.marker?.dispose(g.scene); a.marker = null;
          if (a.waiting) { g.scene.remove(a.waiting.root); a.waiting = null; }
          if (a.stopIdx >= a.stops.length) this.nextStep(); else this.placeStop();
        } else if (a.waiting) {
          a.waiting.animate(dt, 0);
          a.waiting.root.rotation.y = Math.atan2(pos.x - a.waiting.root.position.x, pos.z - a.waiting.root.position.z);
        }
        break;
      }
      case 'race': this.updateRace(dt, s); break;
      case 'follow': this.updateFollow(dt, s); break;
      case 'dance':
        if (p.driving) { g.hud.setObjective(`<b>${a.m.title}</b>Sai do veículo (F) para dançar.`); break; }
        p.forcedAnim = 'dance';
        a.dance -= dt;
        g.hud.setObjective(`<b>${a.m.title}</b>Kuduro! ${Math.max(0, a.dance).toFixed(1)} s`);
        if (a.dance <= 0) { p.forcedAnim = null; this.nextStep(); }
        break;
    }
  }

  private moveAlong(r: Racer, path: [number, number][], dt: number) {
    if (r.done) return;
    let move = r.speed * dt;
    let x = r.v.pos.x, z = r.v.pos.z;
    while (move > 0 && r.idx < path.length) {
      const [tx, tz] = path[r.idx];
      const d = Math.hypot(tx - x, tz - z);
      if (d <= move) { x = tx; z = tz; move -= d; r.idx++; }
      else { x += ((tx - x) / d) * move; z += ((tz - z) / d) * move; move = 0; }
    }
    if (r.idx >= path.length) r.done = true;
    const [nx, nz] = path[Math.min(r.idx, path.length - 1)];
    const heading = Math.atan2(nx - x, nz - z);
    const h = Math.abs(nx - x) + Math.abs(nz - z) > 0.01 ? heading : r.v.heading;
    r.v.driveKinematic(x, z, h, dt, this.game.world, this.game.env.night);
  }

  private updateRace(dt: number, s: Extract<Step, { type: 'race' }>) {
    const a = this.active!, g = this.game;
    const pv = this.vm.driving;
    if (a.countdown > 0) {
      a.countdown -= dt;
      g.hud.setObjective(`<b>${a.m.title}</b><span class="countdown">${a.countdown > 0.5 ? Math.ceil(a.countdown - 0.5) : 'JÁ!'}</span>`);
      if (pv) { pv.vx = 0; pv.vz = 0; }
      for (const r of a.racers) r.v.driveKinematic(r.v.pos.x, r.v.pos.z, r.v.heading, dt, g.world, g.env.night);
      return;
    }
    // Rivals with light rubber-banding so races stay tense.
    for (const r of a.racers) {
      const lead = r.idx - a.cp;
      r.speed += ((lead > 1 ? 22 : lead < -1 ? 33 : 28) - r.speed) * dt * 0.3;
      const [tx, tz] = s.points[Math.min(r.idx, s.points.length - 1)];
      const turnSlow = Math.hypot(tx - r.v.pos.x, tz - r.v.pos.z) < 25 ? 0.7 : 1;
      const save = r.speed; r.speed *= turnSlow;
      this.moveAlong(r, s.points, dt);
      r.speed = save;
    }
    const [cx, cz] = s.points[a.cp];
    const pos = pv ? pv.pos : g.player.pos;
    if (Math.hypot(pos.x - cx, pos.z - cz) < 12) {
      a.cp++;
      if (a.cp >= s.points.length) {
        const ahead = a.racers.filter(r => r.done).length;
        if (ahead > 0) { this.fail(`Chegaste em ${ahead + 1}º lugar.`); return; }
        this.nextStep();
        return;
      }
      this.placeCheckpoint();
    }
    const place = 1 + a.racers.filter(r => r.idx > a.cp || r.done).length;
    g.hud.setObjective(`<b>${a.m.title} · ${place}º lugar</b>Ponto ${a.cp + 1}/${s.points.length}`);
  }

  private updateFollow(dt: number, s: Extract<Step, { type: 'follow' }>) {
    const a = this.active!, g = this.game, t = a.target!;
    this.moveAlong(t, s.path, dt);
    const pos = this.vm.driving ? this.vm.driving.pos : g.player.pos;
    const d = Math.hypot(pos.x - t.v.pos.x, pos.z - t.v.pos.z);
    a.tooClose = d < s.minDist ? a.tooClose + dt : 0;
    a.tooFar = d > s.maxDist ? a.tooFar + dt : 0;
    if (a.tooClose > 2) { this.fail('Foste visto! Chegaste perto demais.'); return; }
    if (a.tooFar > 6) { this.fail('Perdeste o jipe de vista.'); return; }
    const warn = d < s.minDist ? ' — <span class="warn">demasiado perto!</span>' : d > s.maxDist ? ' — <span class="warn">estás a perdê-lo!</span>' : '';
    g.hud.setObjective(`<b>${a.m.title}</b>Distância: ${d.toFixed(0)} m${warn}`);
    if (t.done && d < s.maxDist) this.nextStep();
  }

  // ------------------------------------------------------------------ exploration
  private discoveries() {
    const p = this.session.profile;
    if (!p) return;
    const pos = this.vm.driving ? this.vm.driving.pos : this.game.player.pos;
    for (const lm of this.game.world.map.landmarks) {
      const key = `disc:${lm.id}`;
      if (p.completedMissions.includes(key)) continue;
      if (Math.hypot(pos.x - lm.x, pos.z - lm.z) < 30) {
        p.completedMissions.push(key);
        this.flash('DESCOBERTA', `${lm.name} — ${lm.description}`, true);
        if (!this.requestReward(key, 0)) this.session.addMoney(DISCOVERY_REWARD);
        this.session.save();
      }
    }
  }

  /** J: journal panel with all missions and their status. */
  private journalEl: HTMLElement | null = null;
  private journal() {
    if (!this.game.input.wasPressed('KeyJ')) return;
    if (this.journalEl) { this.journalEl.remove(); this.journalEl = null; return; }
    const p = this.session.profile;
    const disc = this.game.world.map.landmarks.filter(l => p?.completedMissions.includes(`disc:${l.id}`)).length;
    const rows = MISSIONS.map(m => {
      const st = this.done(m.id) && !m.repeatable ? 'feita' : this.available(m) ? 'disponivel' : 'bloqueada';
      const giver = STORY_NPCS.find(n => n.id === m.giver)?.name ?? '';
      return el('div', { class: `jrow ${st}` }, el('b', {}, m.title),
        el('small', {}, `${{ feita: '✔ Concluída', disponivel: '● Disponível', bloqueada: '🔒 Bloqueada' }[st]} · ${giver} · Kz ${m.reward.toLocaleString('pt-PT')}`),
        el('p', {}, m.summary));
    });
    const close = el('button', { class: 'mbtn', type: 'button' }, el('span', {}, matchMedia('(pointer: coarse)').matches ? 'Fechar' : 'Fechar (J)'));
    close.onclick = () => { this.journalEl?.remove(); this.journalEl = null; };
    this.journalEl = el('div', { class: 'journal' }, el('h3', {}, 'Missões'),
      el('div', { class: 'muted' }, `Descobertas: ${disc}/${this.game.world.map.landmarks.length} lugares · Polícia e cooperativas: em breve`),
      ...rows, close);
    document.getElementById('ui')!.appendChild(this.journalEl);
  }
}
