import { el } from './dom.ts';
import { icon } from './icons.ts';
import { isSheetOpen } from './sheets.ts';
import type { Game } from '../core/Game.ts';

const key = (code: string, down: boolean) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
const tap = (code: string) => { key(code, true); setTimeout(() => key(code, false), 60); };

/** Joystick geometry (CSS px). */
const STICK_R = 56;   // knob travel
const DEAD = 8;       // dead zone: tiny thumb jitter doesn't move the character
/** A canvas touch shorter/smaller than this is a tap (does the nearby action), not a camera drag. */
const TAP_MS = 250, TAP_PX = 12;

/**
 * On-screen controls for phones and tablets: a floating joystick under the left thumb,
 * camera look by dragging on the right, and action buttons (jump/handbrake, vehicle, interact,
 * run toggle, horn, pause). Buttons emit the same key codes as the keyboard, so every system works.
 * Buttons use Pointer Events with pointer capture, so finger, mouse and pen all behave the same.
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
  private runBtn!: HTMLElement;
  private rotate: HTMLElement;
  private ghost!: HTMLElement;
  private wasDriving = false;
  private blocked = true;
  private fsAsked = false;
  private ctx!: HTMLButtonElement;
  private ctxText = '';
  private ctxCode = 'KeyE';
  /** Keys currently held by an on-screen button → release callbacks. */
  private held = new Map<HTMLElement, () => void>();
  /** Canvas touches that may turn out to be taps. */
  private taps = new Map<number, { t: number; x: number; y: number; moved: boolean }>();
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
      if (code === 'run') { b.setAttribute('aria-pressed', 'false'); this.runBtn = b; }
      this.bindPress(b, () => {
        if (HAPTIC.has(code)) navigator.vibrate?.(8);
        if (code === 'run') { this.setRun(!this.running); return null; }
        key(code, true);
        return () => key(code, false);
      });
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
    this.bindPress(this.ctx, () => { navigator.vibrate?.(8); const c = this.ctxCode; key(c, true); return () => key(c, false); });
    this.root.appendChild(this.ctx);
    uiRoot.appendChild(this.root);
    // Kept hidden: portrait and landscape are both supported.
    this.rotate = el('div', { class: 'rotate-hint hidden' },
      el('div', { class: 'rotate-phone' }), el('b', {}, 'Roda o telemóvel'), el('span', {}, 'O MANGOLÉ joga-se na horizontal.'));
    uiRoot.appendChild(this.rotate);
    // First touch: go full screen where the browser allows it (Android/Chrome). Any orientation works.
    const immersive = () => {
      const doc = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      const req = doc.requestFullscreen?.bind(doc) ?? doc.webkitRequestFullscreen?.bind(doc);
      if (document.fullscreenElement || !req || this.fsAsked) return;
      this.fsAsked = true;
      Promise.resolve(req()).catch(() => { this.fsAsked = false; });
    };
    addEventListener('touchend', () => { if (this.game.mode !== 'menu' || this.game.paused) immersive(); }, { passive: true });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) this.fsAsked = false; });
    // Leaving the app (switch app, lock screen): nothing stays pressed.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });

    const zone = game.renderer.domElement;
    zone.style.touchAction = 'none';
    zone.addEventListener('touchstart', e => this.start(e), { passive: false });
    zone.addEventListener('touchmove', e => this.move(e), { passive: false });
    zone.addEventListener('touchend', e => this.end(e), { passive: false });
    zone.addEventListener('touchcancel', e => this.end(e, true), { passive: false });
  }

  /**
   * Press-and-hold behaviour for a button with pointer capture: the press keeps going even if the
   * finger slides off, and ends exactly once on pointerup / pointercancel / lost capture.
   */
  private bindPress(b: HTMLElement, onDown: () => (() => void) | null) {
    let pointer: number | null = null;
    const finish = () => {
      if (pointer === null) return;
      pointer = null;
      b.classList.remove('down');
      const release = this.held.get(b);
      this.held.delete(b);
      release?.();
    };
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (pointer !== null) return; // already held by another finger
      pointer = e.pointerId;
      try { b.setPointerCapture(e.pointerId); } catch { /* capture is best-effort */ }
      b.classList.add('down');
      const release = onDown();
      this.held.set(b, () => { release?.(); b.classList.remove('down'); pointer = null; });
    });
    b.addEventListener('pointerup', e => { if (e.pointerId === pointer) finish(); });
    b.addEventListener('pointercancel', e => { if (e.pointerId === pointer) finish(); });
    b.addEventListener('lostpointercapture', e => { if (e.pointerId === pointer) finish(); });
    // No double-tap zoom, long-press menu or emulated mouse clicks on the controls.
    b.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    b.addEventListener('contextmenu', e => e.preventDefault());
  }

  private setRun(on: boolean) {
    if (this.running === on) return;
    this.running = on;
    this.runBtn.classList.toggle('on', on);
    this.runBtn.setAttribute('aria-pressed', String(on));
    key('ShiftLeft', on);
  }

  /** Let go of everything: on-screen buttons, run toggle, joystick, camera drag and keyboard state. */
  releaseAll() {
    for (const release of [...this.held.values()]) release();
    this.held.clear();
    this.setRun(false);
    this.endStick();
    this.lookId = null;
    this.taps.clear();
    this.game.input.releaseAll();
  }

  private endStick() {
    if (this.stickId === null) return;
    this.stickId = null;
    this.base.classList.add('hidden');
    this.ghost.classList.remove('hidden');
    this.game.input.setTouchStick(0, 0, false);
  }

  private start(e: TouchEvent) {
    if (this.game.mode !== 'play' || this.blocked) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      this.taps.set(t.identifier, { t: performance.now(), x: t.clientX, y: t.clientY, moved: false });
      // While driving the left thumb uses the steering arrows, so the joystick stays off.
      if (t.clientX < innerWidth * 0.45 && this.stickId === null && !this.game.player.driving) {
        this.stickId = t.identifier;
        this.origin = { x: t.clientX, y: t.clientY };
        this.placeBase();
        this.base.classList.remove('hidden');
        this.ghost.classList.add('hidden');
        this.knob.style.transform = 'translate(-50%, -50%)';
        this.game.input.setTouchStick(0, 0, true);
      } else if (this.lookId === null) {
        this.lookId = t.identifier;
        this.last = { x: t.clientX, y: t.clientY };
      }
    }
  }

  private placeBase() {
    this.base.style.left = `${this.origin.x}px`;
    this.base.style.top = `${this.origin.y}px`;
  }

  private move(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const tp = this.taps.get(t.identifier);
      if (tp && Math.hypot(t.clientX - tp.x, t.clientY - tp.y) > TAP_PX) tp.moved = true;
      if (t.identifier === this.stickId) {
        let dx = t.clientX - this.origin.x, dy = t.clientY - this.origin.y;
        let d = Math.hypot(dx, dy);
        // Past the edge: the base follows the finger, so changing direction never needs a re-touch.
        if (d > STICK_R) {
          this.origin.x += (dx / d) * (d - STICK_R);
          this.origin.y += (dy / d) * (d - STICK_R);
          this.placeBase();
          dx = (dx / d) * STICK_R; dy = (dy / d) * STICK_R; d = STICK_R;
        }
        this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        // Dead zone, then 0..1 strength over the rest of the travel (speed scales with it).
        const mag = d <= DEAD ? 0 : (d - DEAD) / (STICK_R - DEAD);
        this.game.input.setTouchStick(d > 0 ? (dx / d) * mag : 0, d > 0 ? (dy / d) * mag : 0, true, mag);
      } else if (t.identifier === this.lookId) {
        this.game.input.mouseDX += (t.clientX - this.last.x) * 1.6;
        this.game.input.mouseDY += (t.clientY - this.last.y) * 1.2;
        this.last = { x: t.clientX, y: t.clientY };
      }
    }
  }

  private end(e: TouchEvent, cancelled = false) {
    for (const t of Array.from(e.changedTouches)) {
      const tp = this.taps.get(t.identifier);
      this.taps.delete(t.identifier);
      if (t.identifier === this.stickId) this.endStick();
      else if (t.identifier === this.lookId) this.lookId = null;
      // A quick tap on the world (a person, shop or car right next to you) does the nearby action.
      if (!cancelled && tp && !tp.moved && performance.now() - tp.t < TAP_MS && this.ctxText && !this.blocked) tap(this.ctxCode);
    }
  }

  update() {
    const show = this.game.mode === 'play' && !this.game.paused;
    this.root.classList.toggle('hidden', !show);
    // Pause, an open panel or a hidden page: release everything once.
    const blocked = !show || isSheetOpen() || document.hidden;
    if (blocked && !this.blocked) this.releaseAll();
    this.blocked = blocked;
    const driving = this.game.player.driving;
    if (driving !== this.wasDriving) {
      // Entering/leaving a car: let go of anything still held so nothing stays stuck (e.g. accelerator).
      this.wasDriving = driving;
      this.releaseAll();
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
  }
}
