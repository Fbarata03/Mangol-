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
  static supported() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; }

  constructor(private game: Game, uiRoot: HTMLElement) {
    game.input.lastDevice = 'touch'; // touch-screen device: hints say "Ação", "Carro"…
    addEventListener('touchstart', () => { game.input.lastDevice = 'touch'; }, { passive: true });
    this.base = el('div', { class: 'tc-base hidden' });
    this.knob = el('div', { class: 'tc-knob' });
    this.base.appendChild(this.knob);
    // Icon + short label; important actions give a light haptic tick.
    const HAPTIC = new Set(['Space', 'KeyF', 'KeyE']);
    const btn = (label: string, cls: string, code: string, ico: string) => {
      const b = el('button', { class: `tc-btn ${cls}`, type: 'button', 'aria-label': label }, icon(ico, cls === 'tc-jump' ? 28 : 22), el('span', {}, label));
      if (code === 'run') b.setAttribute('aria-pressed', 'false');
      b.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        b.classList.add('down');
        if (HAPTIC.has(code)) navigator.vibrate?.(8);
        if (code === 'run') this.toggleRun(b); else key(code, true);
      }, { passive: false });
      const up = (e: Event) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('down'); if (code !== 'run') key(code, false); };
      b.addEventListener('touchend', up, { passive: false });
      b.addEventListener('touchcancel', up, { passive: false });
      return b;
    };
    this.ghost = el('div', { class: 'tc-ghost' }, el('span', {}, 'Mover'));
    this.root = el('div', { class: 'touch-ui hidden' }, this.ghost, this.base,
      btn('Saltar', 'tc-jump', 'Space', 'jump'), btn('Carro', 'tc-car', 'KeyF', 'car'), btn('Ação', 'tc-act', 'KeyE', 'action'),
      btn('Correr', 'tc-run', 'run', 'run'), btn('Buzina', 'tc-horn', 'KeyH', 'horn'), btn('Rádio', 'tc-radio', 'KeyR', 'radio'),
      btn('Sirene', 'tc-siren', 'KeyG', 'siren'), btn('Pausa', 'tc-pause', 'Escape', 'pause'));
    uiRoot.appendChild(this.root);
    // Portrait phones: ask the player to turn the device (the game is designed for landscape).
    this.rotate = el('div', { class: 'rotate-hint hidden' },
      el('div', { class: 'rotate-phone' }), el('b', {}, 'Roda o telemóvel'), el('span', {}, 'O MANGOLÉ joga-se na horizontal.'));
    uiRoot.appendChild(this.rotate);
    // First touch: go full screen and lock landscape where the browser allows it (Android/Chrome).
    const immersive = () => {
      const doc = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      const req = doc.requestFullscreen?.bind(doc) ?? doc.webkitRequestFullscreen?.bind(doc);
      if (!document.fullscreenElement && req) Promise.resolve(req()).then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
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
      if (t.clientX < innerWidth * 0.45 && this.stickId === null) {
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
    this.root.classList.toggle('driving', this.game.player.driving);
    this.rotate.classList.toggle('hidden', !(innerHeight > innerWidth * 1.05));
  }
}
