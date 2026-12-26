import { el } from './dom.ts';
import { icon } from './icons.ts';
import type { Game } from '../core/Game.ts';

const key = (code: string, down: boolean) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));

/**
 * On-screen controls for phones and tablets: a floating joystick under the left thumb,
 * camera look by dragging on the right, and action buttons (jump/handbrake, vehicle, interact,
 * run toggle, horn, pause). Buttons emit the same key codes as the keyboard, so every system works.
 */
export class TouchControls {
  private root: HTMLElement;
  private base: HTMLElement;
  private knob: HTMLElement;
  private stickId: number | null = null;
  private lookId: number | null = null;
  private origin = { x: 0, y: 0 };
  private last = { x: 0, y: 0 };
  private running = false;
  private rotate: HTMLElement;
  private ghost!: HTMLElement;
  private wasDriving = false;
  private ctx!: HTMLButtonElement;
  private ctxText = '';
  private ctxCode = 'KeyE';
  private held = new Set<string>();
  static supported() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; }

  constructor(private game: Game, uiRoot: HTMLElement) {
    game.input.lastDevice = 'touch'; // touch-screen device: hints say "Ação", "Carro"…
    addEventListener('touchstart', () => { game.input.lastDevice = 'touch'; }, { passive: true });
    this.base = el('div', { class: 'tc-base hidden' });
    this.knob = el('div', { class: 'tc-knob' });
    this.base.appendChild(this.knob);
    // Icon + short label; important actions give a light haptic tick.
    const HAPTIC = new Set(['Space', 'KeyF', 'KeyE']);
    const BIG = new Set(['tc-jump', 'tc-gas', 'tc-brake', 'tc-left', 'tc-right']);
    const btn = (label: string, cls: string, code: string, ico: string) => {
      const b = el('button', { class: `tc-btn ${cls}`, type: 'button', 'aria-label': label }, icon(ico, BIG.has(cls) ? 28 : 22), el('span', {}, label));
      if (code === 'run') b.setAttribute('aria-pressed', 'false');
      b.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        b.classList.add('down');
        if (HAPTIC.has(code)) navigator.vibrate?.(8);
        if (code === 'run') this.toggleRun(b); else { key(code, true); this.held.add(code); }
      }, { passive: false });
      const up = (e: Event) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('down'); if (code !== 'run') { key(code, false); this.held.delete(code); } };
      b.addEventListener('touchend', up, { passive: false });
      b.addEventListener('touchcancel', up, { passive: false });
      return b;
    };
    this.ghost = el('div', { class: 'tc-ghost' }, el('span', {}, 'Mover'));
    // On foot: joystick (left thumb) + Saltar/Correr/Ação/Carro (right thumb).
    // Driving: steering arrows (left thumb) + Acelerar/Travar pedals (right thumb), like classic mobile driving games.
    this.root = el('div', { class: 'touch-ui hidden' }, this.ghost, this.base,
      btn('Saltar', 'tc-jump', 'Space', 'jump'), btn('Carro', 'tc-car', 'KeyF', 'car'), btn('Ação', 'tc-act', 'KeyE', 'action'),
      btn('Correr', 'tc-run', 'run', 'run'),
      btn('Esquerda', 'tc-left', 'KeyA', 'left'), btn('Direita', 'tc-right', 'KeyD', 'right'),
      btn('Acelerar', 'tc-gas', 'KeyW', 'gas'), btn('Travar', 'tc-brake', 'KeyS', 'brake'),
      btn('Travão de mão', 'tc-hand', 'Space', 'handbrake'), btn('Sair', 'tc-exit', 'KeyF', 'exit'),
      btn('Buzina', 'tc-horn', 'KeyH', 'horn'), btn('Rádio', 'tc-radio', 'KeyR', 'radio'),
      btn('Sirene', 'tc-siren', 'KeyG', 'siren'), btn('Pausa', 'tc-pause', 'Escape', 'pause'));
    this.root.querySelector('.tc-hand span')!.textContent = 'Mão';
    // Contextual action: whatever is nearby ("Falar com Tio Zeca", "Entrar no carro") becomes one big tappable pill.
    this.ctx = el('button', { class: 'tc-ctx hidden', type: 'button' }) as HTMLButtonElement;
    this.ctx.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); this.ctx.classList.add('down'); navigator.vibrate?.(8); key(this.ctxCode, true); }, { passive: false });
    const ctxUp = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.ctx.classList.remove('down'); key(this.ctxCode, false); };
    this.ctx.addEventListener('touchend', ctxUp, { passive: false });
    this.ctx.addEventListener('touchcancel', ctxUp, { passive: false });
    this.root.appendChild(this.ctx);
    uiRoot.appendChild(this.root);
    // Portrait phones: ask the player to turn the device (the game is designed for landscape).
    this.rotate = el('div', { class: 'rotate-hint hidden' },
      el('div', { class: 'rotate-phone' }), el('b', {}, 'Roda o telemóvel'), el('span', {}, 'O MANGOLÉ joga-se na horizontal.'));
    uiRoot.appendChild(this.rotate);
    // First touch: go full screen where the browser allows it (Android/Chrome). Any orientation works.
    const immersive = () => {
      const doc = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      const req = doc.requestFullscreen?.bind(doc) ?? doc.webkitRequestFullscreen?.bind(doc);
      if (!document.fullscreenElement && req) Promise.resolve(req()).catch(() => {});
    };
    addEventListener('touchend', () => { if (this.game.mode !== 'menu' || this.game.paused) immersive(); }, { passive: true });

    const zone = game.renderer.domElement;
    zone.style.touchAction = 'none';
    zone.addEventListener('touchstart', e => this.start(e), { passive: false });
    zone.addEventListener('touchmove', e => this.move(e), { passive: false });
    zone.addEventListener('touchend', e => this.end(e), { passive: false });
    zone.addEventListener('touchcancel', e => this.end(e), { passive: false });
  }

  private toggleRun(b: HTMLElement) {
    this.running = !this.running;
    b.classList.toggle('on', this.running);
    b.setAttribute('aria-pressed', String(this.running));
    key('ShiftLeft', this.running);
  }

  private start(e: TouchEvent) {
    if (this.game.mode !== 'play') return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      // While driving the left thumb uses the steering arrows, so the joystick stays off.
      if (t.clientX < innerWidth * 0.45 && this.stickId === null && !this.game.player.driving) {
        this.stickId = t.identifier;
        this.origin = { x: t.clientX, y: t.clientY };
        this.base.style.left = `${t.clientX}px`;
        this.base.style.top = `${t.clientY}px`;
        this.base.classList.remove('hidden');
        this.ghost.classList.add('hidden');
        this.knob.style.transform = 'translate(-50%, -50%)';
      } else if (this.lookId === null) {
        this.lookId = t.identifier;
        this.last = { x: t.clientX, y: t.clientY };
      }
    }
  }

  private move(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        const R = 56;
        let dx = t.clientX - this.origin.x, dy = t.clientY - this.origin.y;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
        this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        this.game.input.setTouchStick(dx / R, dy / R, true);
      } else if (t.identifier === this.lookId) {
        this.game.input.mouseDX += (t.clientX - this.last.x) * 1.6;
        this.game.input.mouseDY += (t.clientY - this.last.y) * 1.2;
        this.last = { x: t.clientX, y: t.clientY };
      }
    }
  }

  private end(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        this.stickId = null;
        this.base.classList.add('hidden');
        this.ghost.classList.remove('hidden');
        this.game.input.setTouchStick(0, 0, false);
      } else if (t.identifier === this.lookId) this.lookId = null;
    }
  }

  update() {
    const show = this.game.mode === 'play' && !this.game.paused;
    this.root.classList.toggle('hidden', !show);
    const driving = this.game.player.driving;
    if (driving !== this.wasDriving) {
      // Entering/leaving a car: let go of anything still held so nothing stays stuck (e.g. accelerator).
      this.wasDriving = driving;
      for (const c of this.held) key(c, false);
      this.held.clear();
      this.root.querySelectorAll('.tc-btn.down').forEach(b => b.classList.remove('down'));
      if (this.stickId !== null) { this.stickId = null; this.base.classList.add('hidden'); this.game.input.setTouchStick(0, 0, false); }
    }
    this.root.classList.toggle('driving', driving);
    document.body.classList.toggle('touch-driving', show && driving);
    document.body.classList.toggle('touch-play', show);
    // Prompt -> contextual button.
    const raw = show ? this.game.hud.promptRaw : null;
    const m = raw?.match(/^([EF]) — (.+)$/);
    const text = m ? m[2] : '';
    if (text !== this.ctxText) {
      this.ctxText = text;
      this.ctxCode = m?.[1] === 'F' ? 'KeyF' : 'KeyE';
      this.ctx.replaceChildren(icon(this.ctxCode === 'KeyF' ? 'car' : 'action', 20), el('span', {}, text));
      this.ctx.setAttribute('aria-label', text);
    }
    this.ctx.classList.toggle('hidden', !text);
    document.body.classList.toggle('touch-ctx', !!text);
    this.rotate.classList.add('hidden'); // portrait and landscape are both supported
  }
}
