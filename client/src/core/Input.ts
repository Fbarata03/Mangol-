/**
 * Keyboard + mouse + gamepad state. Gameplay keys are ignored while typing in a text field.
 *
 * Gamepads use the browser's standard mapping, so PlayStation (DualShock 3/4, DualSense),
 * Xbox and most generic controllers work the same way. Buttons are translated into the same
 * key codes the keyboard uses (as synthetic key events), so every system — vehicles, missions,
 * menus, dialogues — gets controller support for free. Sticks and triggers are analog.
 */

// Standard mapping button index → keyboard code it acts as.
const BUTTON_KEYS: Record<number, string> = {
  0: 'Space',    // ✕ / A  — jump, handbrake, advance dialogue
  1: 'KeyH',     // ○ / B  — horn
  2: 'KeyE',     // ▢ / X  — talk / interact
  3: 'KeyF',     // △ / Y  — enter / exit vehicle
  4: 'KeyG',     // L1     — siren
  5: 'KeyR',     // R1     — radio
  8: 'KeyM',     // Share / Select / View — map
  9: 'Escape',   // Options / Start / Menu — pause
  10: 'ShiftLeft', // L3   — run
  12: 'KeyJ',    // D-pad up    — missions
  13: 'KeyI',    // D-pad down  — backpack
  14: 'KeyT',    // D-pad left  — chat
  15: 'KeyV',    // D-pad right — voice
};
const DEAD = 0.15;
const dz = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private dragging = false;
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  enabled = true;
  /** Set by the vehicle system: triggers drive, left stick steers. */
  inVehicle = false;
  private pad = { lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 };
  /** Virtual on-screen stick (phones/tablets), -1..1. */
  private touch = { lx: 0, ly: 0, active: false };
  /** Touch stick strength 0..1 after the dead zone, and run state with hysteresis (on ≥75%, off <65%). */
  touchMag = 0;
  touchRun = false;
  get touchActive() { return this.touch.active; }
  private padButtons: boolean[] = [];
  private padIndex: number | null = null;
  padName = '';
  /** Device the player used most recently — drives on-screen hints. */
  lastDevice: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';
  onPadChange: (name: string | null) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', e => {
      if (e.isTrusted) this.lastDevice = 'keyboard';
      if (this.isTyping(e)) return;
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    addEventListener('mousemove', e => {
      if (e.isTrusted && (e.movementX || e.movementY) && !this.touch.active) this.lastDevice = 'keyboard';
      if (document.pointerLockElement === canvas || this.dragging) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    canvas.addEventListener('mousedown', e => {
      if (!this.enabled) return;
      if (e.button === 0) this.dragging = true;
      this.lock();
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('gamepadconnected', e => {
      this.padIndex = e.gamepad.index;
      this.padName = describePad(e.gamepad.id);
      this.onPadChange(this.padName);
    });
    addEventListener('gamepaddisconnected', e => {
      if (e.gamepad.index !== this.padIndex) return;
      this.padIndex = null;
      this.pad = { lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 };
      this.onPadChange(null);
    });
  }

  private isTyping(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  lock() { if (document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock?.(); }
  /** Time of the last unlock requested by the game itself (dialogs, chat) — not a pause. */
  intentionalUnlockAt = 0;
  unlock() {
    this.dragging = false;
    this.intentionalUnlockAt = performance.now();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  get hasPad() { return this.padIndex !== null; }

  isDown(code: string) { return this.enabled && this.down.has(code); }
  /** True only on the frame the key went down. */
  wasPressed(code: string) { return this.enabled && this.pressed.has(code); }

  /** Digital keys combined with analog sticks/triggers. Returns -1..1. */
  axis(neg: string[], pos: string[]) {
    const k = (pos.some(c => this.isDown(c)) ? 1 : 0) - (neg.some(c => this.isDown(c)) ? 1 : 0);
    if (k !== 0 || !this.enabled) return k;
    if (this.touch.active) {
      const t = this.touch;
      if (pos.includes('KeyW')) return -t.ly;
      if (pos.includes('KeyD')) return t.lx;
      if (pos.includes('KeyA')) return -t.lx;
      return 0;
    }
    if (this.padIndex === null) return 0;
    const p = this.pad;
    if (pos.includes('KeyW')) {
      // Forward/back: triggers in vehicles (R2 gas, L2 brake/reverse), left stick on foot.
      if (this.inVehicle) return Math.abs(p.r2 - p.l2) > 0.05 ? p.r2 - p.l2 : -p.ly;
      return -p.ly;
    }
    if (pos.includes('KeyD')) return p.lx;   // on foot: strafe right
    if (pos.includes('KeyA')) return -p.lx;  // vehicles: steer (A is the positive side)
    return 0;
  }

  /** Is the left stick pushed nearly all the way (sprint on foot without holding L3)? */
  get stickSprint() {
    if (this.touch.active) return this.touchRun;
    return this.padIndex !== null && Math.hypot(this.pad.lx, this.pad.ly) > 0.92;
  }

  /** Called by the on-screen joystick. */
  setTouchStick(x: number, y: number, active: boolean, mag = Math.hypot(x, y)) {
    this.touch.lx = x; this.touch.ly = y; this.touch.active = active; this.lastDevice = 'touch';
    this.touchMag = active ? Math.min(1, mag) : 0;
    this.touchRun = active && (this.touchRun ? this.touchMag >= 0.65 : this.touchMag >= 0.75);
  }

  /** Pause, panels, leaving the app: forget every held key, stick and trigger so nothing stays pressed. */
  releaseAll() {
    for (const code of this.down) dispatchEvent(new KeyboardEvent('keyup', { code }));
    this.down.clear();
    this.pressed.clear();
    this.setTouchStick(0, 0, false);
  }

  /** Poll the gamepad once per frame (the Gamepad API has no events for buttons/axes). */
  poll(dt: number) {
    if (this.padIndex === null) return;
    const gp = navigator.getGamepads?.()[this.padIndex];
    if (!gp) return;
    const a = gp.axes;
    this.pad.lx = dz(a[0] ?? 0); this.pad.ly = dz(a[1] ?? 0);
    this.pad.rx = dz(a[2] ?? 0); this.pad.ry = dz(a[3] ?? 0);
    this.pad.l2 = gp.buttons[6]?.value ?? 0;
    this.pad.r2 = gp.buttons[7]?.value ?? 0;
    if (Math.abs(this.pad.lx) + Math.abs(this.pad.ly) + Math.abs(this.pad.rx) + this.pad.r2 + this.pad.l2 > 0.2 || gp.buttons.some(b => b.pressed)) this.lastDevice = 'gamepad';
    // Right stick → camera (same path as mouse movement).
    this.mouseDX += this.pad.rx * 900 * dt;
    this.mouseDY += this.pad.ry * 600 * dt;

    gp.buttons.forEach((b, i) => {
      const was = this.padButtons[i] ?? false;
      if (b.pressed === was) return;
      this.padButtons[i] = b.pressed;
      if (this.menuNavigate(i, b.pressed)) return;
      const code = BUTTON_KEYS[i];
      if (!code) return;
      dispatchEvent(new KeyboardEvent(b.pressed ? 'keydown' : 'keyup', { code, bubbles: true }));
    });
  }

  /** In full-screen menus the D-pad moves focus and ✕ clicks, ○ goes back. */
  private menuNavigate(i: number, pressed: boolean): boolean {
    const menu = document.querySelector<HTMLElement>('.menu-root .screen, .mission-offer:not(.hidden), .journal');
    if (!menu || !pressed || ![0, 1, 12, 13, 14, 15].includes(i)) return false;
    const items = [...menu.querySelectorAll<HTMLElement>('.mbtn, .arrow, .origin, .seg button, input')].filter(e => e.offsetParent !== null);
    if (!items.length) return false;
    let idx = items.indexOf(document.activeElement as HTMLElement);
    if (i === 0) { (items[idx] ?? items[0]).click(); return true; }
    if (i === 1) { items.find(e => /Voltar|Cancelar|Agora não|Fechar|Continuar/.test(e.textContent ?? ''))?.click(); return true; }
    if (i === 14 || i === 15) {
      // Left/right inside a creator row changes the value.
      const row = (document.activeElement as HTMLElement | null)?.closest('.cc-row');
      const arrows = row ? [...row.querySelectorAll<HTMLElement>('.arrow')] : [];
      if (arrows.length === 2) { arrows[i === 14 ? 0 : 1].click(); return true; }
    }
    idx = idx < 0 ? 0 : (idx + (i === 12 || i === 14 ? -1 : 1) + items.length) % items.length;
    items[idx].focus();
    items[idx].scrollIntoView({ block: 'nearest' });
    return true;
  }

  /** Controller vibration (DualShock 4 / DualSense / Xbox in Chromium-based browsers). */
  rumble(strength: number, ms = 200) {
    if (this.padIndex === null) return;
    const gp = navigator.getGamepads?.()[this.padIndex] as (Gamepad & { vibrationActuator?: { playEffect: (t: string, o: object) => Promise<unknown> } }) | null;
    gp?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.6) }).catch(() => {});
  }

  endFrame() { this.pressed.clear(); this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0; }
}

function describePad(id: string): string {
  const s = id.toLowerCase();
  if (s.includes('dualsense') || s.includes('0ce6')) return 'Comando PS5 (DualSense)';
  if (s.includes('054c') && (s.includes('05c4') || s.includes('09cc'))) return 'Comando PS4 (DualShock 4)';
  if (s.includes('054c') && s.includes('0268')) return 'Comando PS3 (DualShock 3)';
  if (s.includes('054c') || s.includes('playstation')) return 'Comando PlayStation';
  if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) return 'Comando Xbox';
  return 'Comando';
}
