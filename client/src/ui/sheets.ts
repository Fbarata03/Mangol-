import { el } from './dom.ts';
import { icon } from './icons.ts';

/**
 * Every panel (telemóvel, mochila, gestos, missões, lugares, ofertas) gets the same way out:
 * a big fixed ✕ on its top-right corner and a tap/click outside it. Panels keep their own
 * close logic; they just register it here, so re-renders of their content never lose the ✕.
 */
type Entry = { get: () => HTMLElement | null; close: () => void };
const entries: Entry[] = [];
let veil: HTMLElement | null = null;
let x: HTMLButtonElement | null = null;

export function registerSheet(target: HTMLElement | (() => HTMLElement | null), close: () => void) {
  entries.push({ get: typeof target === 'function' ? target : () => target, close });
}

function openSheet() {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i].get();
    if (e && e.isConnected && !e.classList.contains('hidden')) return { el: e, close: entries[i].close };
  }
  return null;
}

export const isSheetOpen = () => openSheet() !== null;

function update() {
  const o = openSheet();
  veil!.classList.toggle('hidden', !o);
  x!.classList.toggle('hidden', !o);
  if (o) {
    const r = o.el.getBoundingClientRect();
    x!.style.top = `${Math.max(6, r.top + 6)}px`;
    x!.style.left = `${Math.min(innerWidth - 58, r.right - 58)}px`;
  }
}

export function initSheets(root: HTMLElement) {
  veil = el('div', { class: 'sheet-veil hidden' });
  x = el('button', { class: 'sheet-x hidden', type: 'button', 'aria-label': 'Fechar', title: 'Fechar' }, icon('close', 24)) as HTMLButtonElement;
  // "click" (not pointerdown) so the same tap can't fall through to a button under the veil.
  const closeTop = (e: Event) => { e.preventDefault(); e.stopPropagation(); openSheet()?.close(); update(); };
  veil.addEventListener('click', closeTop);
  x.addEventListener('click', closeTop);
  root.append(veil, x);
  // Runs even while the game is paused (offers pause the game).
  const loop = () => { update(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
