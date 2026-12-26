import { el } from './dom.ts';
import { icon } from './icons.ts';

/** In-game overlay: location, clock, money, health/stamina, notifications, help line. */
export class Hud {
  readonly root: HTMLElement;
  private loc: HTMLElement;
  private road: HTMLElement;
  private clock: HTMLElement;
  private weather: HTMLElement;
  private money: HTMLElement;
  private fps: HTMLElement;
  private health: HTMLElement;
  private stamina: HTMLElement;
  private speedo: HTMLElement;
  private hunger!: HTMLElement;
  private energy!: HTMLElement;
  private hygiene!: HTMLElement;
  private wanted!: HTMLElement;
  private bank!: HTMLElement;
  private toasts: HTMLElement;
  private prompt: HTMLElement;
  private subtitle: HTMLElement;
  private subtitleTimer = 0;
  readonly objective: HTMLElement;
  private lastLoc = '';
  device: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'hud' });
    this.loc = el('div', { class: 'hud-loc' });
    this.road = el('div', { class: 'hud-road' });
    this.clock = el('div', { class: 'hud-clock' });
    this.weather = el('div', { class: 'hud-weather' });
    this.money = el('div', { class: 'hud-money' }, 'Kz 0');
    this.fps = el('div', { class: 'hud-fps' });
    this.health = el('div', { class: 'bar-fill health' });
    this.stamina = el('div', { class: 'bar-fill stamina' });
    this.speedo = el('div', { class: 'hud-speedo hidden' });
    this.toasts = el('div', { class: 'hud-toasts' });
    this.prompt = el('div', { class: 'hud-prompt hidden' });
    this.subtitle = el('div', { class: 'hud-subtitle hidden' });
    this.objective = el('div', { class: 'hud-objective hidden' });
    this.root.append(
      el('div', { class: 'hud-tl' }, this.loc, this.road),
      el('div', { class: 'hud-tr' }, this.clock, this.weather, this.money,
        el('div', { class: 'bar' }, this.health), el('div', { class: 'bar' }, this.stamina),
        el('div', { class: 'needs' },
          el('span', { title: 'Fome' }, icon('food', 15), el('div', { class: 'bar small' }, (this.hunger = el('div', { class: 'bar-fill hunger' })))),
          el('span', { title: 'Energia' }, icon('bolt', 15), el('div', { class: 'bar small' }, (this.energy = el('div', { class: 'bar-fill energy' })))),
          el('span', { title: 'Higiene' }, icon('drop', 15), el('div', { class: 'bar small' }, (this.hygiene = el('div', { class: 'bar-fill hygiene' }))))),
        (this.bank = el('div', { class: 'hud-bank' })),
        (this.wanted = el('div', { class: 'hud-wanted' }))),
      this.fps, this.speedo, this.toasts, this.prompt, this.subtitle, this.objective,
      el('div', { class: 'hud-help' }, 'WASD mover · Shift correr · Espaço saltar · Arrastar/clique esquerdo rodar câmera · Roda zoom · F entrar/sair de veículo · E falar · M mapa · J missões · I inventário · T chat · Esc menu'),
    );
    parent.appendChild(this.root);
  }

  setLocation(district: string, road?: string) {
    if (district !== this.lastLoc) {
      this.lastLoc = district;
      this.loc.textContent = district;
      this.loc.classList.remove('flash'); void this.loc.offsetWidth; this.loc.classList.add('flash');
    }
    this.road.textContent = road ?? '';
  }
  setClock(t: string, weather: string) { this.clock.textContent = t; this.weather.textContent = weather; }
  setNeeds(hunger: number, energy: number, hygiene = 100) {
    this.hunger.style.width = `${hunger}%`; this.energy.style.width = `${energy}%`; this.hygiene.style.width = `${hygiene}%`;
    this.hygiene.classList.toggle('low', hygiene < 20);
    this.hunger.classList.toggle('low', hunger < 20); this.energy.classList.toggle('low', energy < 15);
  }
  setBank(kz: number) { this.bank.textContent = kz > 0 ? `Banco: Kz ${kz.toLocaleString('pt-PT')}` : ''; }
  setWanted(n: number) {
    this.wanted.innerHTML = n > 0 ? '★'.repeat(n) + '<i>' + '★'.repeat(5 - n) + '</i>' : '';
    this.wanted.classList.toggle('flash', n > 0);
  }
  setMoney(kz: number) { this.money.textContent = `Kz ${kz.toLocaleString('pt-PT')}`; }
  setFps(v: number | null, extra = '') { this.fps.textContent = v === null ? '' : `${v.toFixed(0)} FPS ${extra}`; }
  setBars(health: number, stamina: number) {
    this.health.style.width = `${Math.max(0, health)}%`;
    this.stamina.style.width = `${stamina * 100}%`;
  }
  setSpeed(kmh: number | null, damage = 0, name = '', fuel = 1) {
    this.speedo.classList.toggle('hidden', kmh === null);
    if (kmh !== null) this.speedo.innerHTML = `<b>${Math.round(kmh)}</b> km/h<small>${name} · estado ${Math.round(100 - damage)}%</small>`
      + `<div class="fuel"><i style="width:${Math.round(fuel * 100)}%" class="${fuel < 0.15 ? 'low' : ''}"></i></div><small>${fuel <= 0 ? 'SEM COMBUSTÍVEL — vai a uma bomba' : 'combustível'}</small>`;
  }
  /** Current prompt as written by the game ("E — Falar com…"); touch controls turn it into a button. */
  promptRaw: string | null = null;
  setPrompt(text: string | null) {
    this.promptRaw = text;
    this.prompt.classList.toggle('hidden', !text);
    if (text) this.prompt.textContent = this.deviceKeys(text);
  }
  /** "E — Falar" becomes "Ação — Falar" on touch and "▢ — Falar" on a gamepad. */
  private deviceKeys(text: string) {
    const map: Record<string, Record<string, string>> = {
      touch: { E: 'Ação', F: 'Carro' },
      gamepad: { E: '▢', F: '△' },
    };
    const m = map[this.device];
    return m ? text.replace(/^([EF]) —/, (_s, k: string) => `${m[k]} —`) : text;
  }
  setObjective(text: string | null) {
    this.objective.classList.toggle('hidden', !text);
    if (text) this.objective.innerHTML = text;
  }
  say(speaker: string, text: string, seconds = 4) {
    this.subtitle.innerHTML = speaker ? `<b>${speaker}:</b> ${text}` : text;
    this.subtitle.classList.remove('hidden');
    this.subtitleTimer = seconds;
  }
  toast(text: string, kind: 'info' | 'good' | 'bad' = 'info') {
    const t = el('div', { class: `toast ${kind}` }, text);
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3500);
    setTimeout(() => t.remove(), 4200);
  }
  update(dt: number) {
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitle.classList.add('hidden');
    }
  }
  show(v: boolean) { this.root.classList.toggle('hidden', !v); }
}
