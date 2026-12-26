import { FOODS, ITEMS, STORY_NPCS } from '@mangole/shared';
import { el } from './dom.ts';
import { icon } from './icons.ts';
import { registerSheet } from './sheets.ts';
import type { Game } from '../core/Game.ts';
import type { Session } from '../core/Session.ts';
import type { AnimState } from '../player/CharacterModel.ts';

const press = (code: string) => {
  dispatchEvent(new KeyboardEvent('keydown', { code }));
  setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code })), 60);
};

export interface DockHooks {
  /** Online: ask the server to buy/use; return false when offline (handled locally). */
  buy: (item: string) => boolean;
  use: (item: string) => boolean;
  radio: () => string;
  jobName: () => string | null;
  endJob: () => void;
}

/**
 * Bottom action dock (phone, map, missions, backpack, gestures, chat, voice) + rotating minimap.
 * Every action is also reachable from the keyboard and the gamepad.
 */
export class Dock {
  private root: HTMLElement;
  private panel: HTMLElement;
  private open: string | null = null;
  private mini: HTMLCanvasElement;
  private miniBase: HTMLCanvasElement | null = null;
  private gestureTimer = 0;

  constructor(private game: Game, private session: Session, private hooks: DockHooks, uiRoot: HTMLElement) {
    const items: [string, string, string, () => void][] = [
      ['phone', 'Telemóvel', 'P', () => this.toggle('phone')],
      ['map', 'Mapa', 'M', () => press('KeyM')],
      ['target', 'Missões', 'J', () => press('KeyJ')],
      ['bag', 'Mochila', 'I', () => this.toggle('bag')],
      ['more', 'Mais', 'B', () => this.toggle('more')],
    ];
    this.root = el('div', { class: 'dock' }, ...items.map(([ico, label, key, fn]) => {
      const b = el('button', { class: 'dock-btn', type: 'button', title: `${label} (${key})` }, el('span', { class: 'dock-ico' }, icon(ico)), el('small', {}, label), el('kbd', { class: 'dock-key' }, key));
      b.onclick = () => { fn(); b.blur(); };
      return b;
    }));
    this.panel = el('div', { class: 'dock-panel hidden' });
    this.mini = el('canvas', { class: 'minimap', width: '180', height: '180' });
    uiRoot.append(this.root, this.panel, this.mini);
    registerSheet(this.panel, () => this.close());
  }

  private toggle(which: string) {
    if (this.open === which) { this.close(); return; }
    this.open = which;
    this.game.input.unlock();
    this.render();
    this.panel.classList.remove('hidden');
  }
  private close() { this.open = null; this.panel.classList.add('hidden'); }

  private render() {
    const p = this.session.profile;
    if (!p) return;
    const title = (t: string) => el('h3', {}, t);
    switch (this.open) {
      case 'phone': {
        const job = this.hooks.jobName();
        const endBtn = el('button', { class: 'mbtn act', type: 'button' }, el('span', {}, `Terminar turno: ${job ?? ''}`));
        endBtn.onclick = () => { this.hooks.endJob(); this.close(); };
        const radioBtn = el('button', { class: 'chip', type: 'button' }, 'Mudar estação');
        radioBtn.onclick = () => this.game.hud.toast(this.hooks.radio(), 'info');
        this.panel.replaceChildren(
          title('Telemóvel'),
          ...(job ? [endBtn] : []),
          el('div', { class: 'phone-card' }, el('small', {}, 'Banco da Banda · saldo'), el('b', {}, `Kz ${p.money.toLocaleString('pt-PT')}`),
            el('small', {}, `${p.completedMissions.filter(m => !m.startsWith('disc:')).length} missões · ${Math.floor(p.stats.playSeconds / 60)} min na banda`)),
          el('h4', {}, 'Contactos'),
          ...STORY_NPCS.map(n => el('div', { class: 'contact' }, el('b', {}, n.name), el('small', {}, `${n.role} · ${this.game.world.districtName(n.x, n.z)}`))),
          el('h4', {}, 'Rádio (no carro)'), radioBtn,
          el('p', { class: 'muted' }, this.session.online ? 'Online — o servidor guarda o teu progresso.' : 'Offline — progresso guardado neste aparelho.'),
        );
        break;
      }
      case 'bag': {
        const inv = Object.entries(p.inventory);
        const rows = inv.length ? inv.filter(([id]) => id !== 'gas').map(([id, n]) => {
          const f = FOODS.find(x => x.id === id);
          const it = ITEMS.find(x => x.id === id);
          const info = el('div', {}, el('b', {}, `${f?.name ?? it?.name ?? id} ×${n}`), el('small', {}, f ? `${f.desc} (+${f.heal} saúde)` : it?.desc ?? ''));
          if (!f) return el('div', { class: 'bag-row' }, info);
          const eat = el('button', { class: 'chip', type: 'button' }, 'Comer');
          eat.onclick = () => this.eat(id);
          return el('div', { class: 'bag-row' }, info, eat);
        }) : [el('p', { class: 'muted' }, 'A mochila está vazia. Compra comida à Dona Esperança na Ilha.')];
        this.panel.replaceChildren(title('Mochila'), ...rows, el('p', { class: 'muted' }, `Saúde: ${Math.round(this.game.player.health)}/100`));
        break;
      }
      case 'more': {
        const item = (ico: string, label: string, hint: string, fn: () => void) => {
          const b = el('button', { class: 'more-item', type: 'button' }, icon(ico, 24), el('b', {}, label), el('small', {}, hint));
          b.onclick = fn;
          return b;
        };
        this.panel.replaceChildren(title('Mais'), el('div', { class: 'more-grid' },
          item('hand', 'Gestos', 'Acenar, dançar, sentar', () => this.toggle('gestures')),
          item('chat', 'Chat', 'Escrever aos outros', () => { this.close(); press('KeyT'); }),
          item('mic', 'Voz', 'Falar com quem está perto', () => { this.close(); press('KeyV'); })));
        break;
      }
      case 'gestures': {
        const g: [string, AnimState][] = [['Acenar', 'wave'], ['Dançar kuduro', 'dance'], ['Sentar', 'sit']];
        this.panel.replaceChildren(title('Gestos'), el('div', { class: 'chips' }, ...g.map(([label, anim]) => {
          const b = el('button', { class: 'chip', type: 'button' }, label);
          b.onclick = () => this.gesture(anim);
          return b;
        })), el('p', { class: 'muted' }, 'No modo online os outros jogadores vêem os teus gestos. Mexe-te para parar.'));
        break;
      }
    }
  }

  private eat(id: string) {
    const f = FOODS.find(x => x.id === id);
    if (!f || !this.session.profile?.inventory[id]) return;
    if (!this.hooks.use(id)) { this.session.addItem(id, -1); this.session.save(); }
    this.game.player.health = Math.min(100, this.game.player.health + f.heal);
    this.game.events.emit('ate', id);
    this.game.hud.toast(`Comeste ${f.name}. Bué bom! (+${f.heal})`, 'good');
    setTimeout(() => this.render(), 150);
  }

  /** Buy food from a vendor; validated by the server when online. */
  buy(id: string) {
    const f = FOODS.find(x => x.id === id);
    const p = this.session.profile;
    if (!f || !p) return;
    if (this.hooks.buy(id)) return;
    if (p.money < f.price) { this.game.hud.toast('Não tens kumbu suficiente.', 'bad'); return; }
    this.session.addMoney(-f.price);
    this.session.addItem(id, 1);
    this.session.save();
    this.game.hud.toast(`Compraste ${f.name} (Kz ${f.price})`, 'good');
  }

  /** Open the backpack from elsewhere (e.g. the fridge at home). */
  openBag() { if (this.open !== 'bag') this.toggle('bag'); }

  gesture(anim: AnimState) {
    if (this.game.player.driving) { this.game.hud.toast('Sai do veículo primeiro.', 'info'); return; }
    this.game.player.forcedAnim = anim;
    this.gestureTimer = anim === 'sit' ? Infinity : 4;
    this.close();
  }

  update(dt: number) {
    const playing = this.game.mode === 'play';
    this.root.classList.toggle('hidden', !playing);
    this.mini.classList.toggle('hidden', !playing);
    if (!playing) { this.close(); return; }
    const inp = this.game.input;
    if (inp.wasPressed('KeyP')) this.toggle('phone');
    if (inp.wasPressed('KeyI')) this.toggle('bag');
    if (inp.wasPressed('KeyB')) this.toggle('gestures');
    // Gestures end after a while, or as soon as the player tries to move.
    const p = this.game.player;
    if (p.forcedAnim && this.gestureTimer !== 0) {
      this.gestureTimer -= dt;
      const moving = inp.axis(['KeyS'], ['KeyW']) !== 0 || inp.axis(['KeyA'], ['KeyD']) !== 0;
      if (this.gestureTimer <= 0 || moving) { p.forcedAnim = null; this.gestureTimer = 0; }
    }
    this.drawMinimap();
  }

  /** Rotating minimap (camera forward is up), pre-rendered city underneath. */
  private drawMinimap() {
    const map = this.game.world.map, b = map.bounds;
    const S = 3; // px per 10 m on the base image
    if (!this.miniBase) {
      const c = document.createElement('canvas');
      c.width = ((b.x1 - b.x0) / 10) * S; c.height = ((b.z1 - b.z0) / 10) * S;
      const g = c.getContext('2d')!;
      const X = (x: number) => ((x - b.x0) / 10) * S, Z = (z: number) => ((z - b.z0) / 10) * S;
      g.fillStyle = '#1f5f74'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#c9b48c';
      for (const l of map.land) g.fillRect(X(l.x0), Z(l.z0), X(l.x1) - X(l.x0), Z(l.z1) - Z(l.z0));
      g.fillStyle = '#9d8f78';
      for (const bd of this.game.world.buildings) g.fillRect(X(bd.x - bd.w / 2), Z(bd.z - bd.d / 2), (bd.w / 10) * S, (bd.d / 10) * S);
      g.strokeStyle = '#f4efe4';
      for (const r of map.roads) {
        g.lineWidth = Math.max(1.5, (r.width / 10) * S);
        g.beginPath(); g.moveTo(X(r.ax), Z(r.az)); g.lineTo(X(r.bx), Z(r.bz)); g.stroke();
      }
      this.miniBase = c;
    }
    const ctx = this.mini.getContext('2d')!;
    const W = this.mini.width, H = this.mini.height;
    const pos = this.game.cameraTarget().pos;
    const px = ((pos.x - b.x0) / 10) * S, pz = ((pos.z - b.z0) / 10) * S;
    const yaw = this.game.rig.yaw;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#1f5f74'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    ctx.rotate(yaw);
    ctx.scale(2.2, 2.2);
    ctx.drawImage(this.miniBase, -px, -pz);
    ctx.fillStyle = '#ffcb00';
    for (const n of STORY_NPCS) {
      ctx.beginPath(); ctx.arc(((n.x - b.x0) / 10) * S - px, ((n.z - b.z0) / 10) * S - pz, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // Player arrow.
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(yaw - this.game.player.yaw + Math.PI);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#ffcb00'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffcb00'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('N', W / 2 + Math.sin(yaw) * (W / 2 - 13), H / 2 - Math.cos(yaw) * (W / 2 - 13) + 5);
  }
}
