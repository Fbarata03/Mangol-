import { CHAT_MAX, type ServerMsg } from '@mangole/shared';
import { el } from './dom.ts';
import type { NetClient } from '../net/NetClient.ts';
import type { Game } from '../core/Game.ts';

/**
 * Text chat. T opens, Enter sends, Esc closes, Tab switches between global and proximity
 * (players within 60 m). Messages are rendered with textContent only (no HTML injection).
 */
export class Chat {
  private root: HTMLElement;
  private log: HTMLElement;
  private input: HTMLInputElement;
  private chan: HTMLElement;
  private channel: 'g' | 'p' = 'g';
  private open = false;

  constructor(private game: Game, private net: NetClient, uiRoot: HTMLElement) {
    this.log = el('div', { class: 'chat-log' });
    this.input = el('input', { class: 'chat-input', maxlength: String(CHAT_MAX), placeholder: 'Escreve e carrega Enter…' });
    this.chan = el('span', { class: 'chat-chan' });
    this.root = el('div', { class: 'chat' }, this.log, el('div', { class: 'chat-bar hidden' }, this.chan, this.input));
    uiRoot.appendChild(this.root);
    this.renderChan();

    net.events.on('chat', (m: Extract<ServerMsg, { t: 'chat' }>) => this.add(m.name, m.m, m.ch));
    net.events.on('status', (s: string) => {
      if (s === 'connecting') this.add('', 'A ligar ao servidor…', 's');
      if (s === 'online') this.add('', 'Ligado. T para conversar · Tab muda de canal.', 's');
    });
    net.events.on('error', (m: Extract<ServerMsg, { t: 'error' }>) => this.add('', m.msg, 's'));

    this.input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.input.value.trim();
        if (text) net.send({ t: 'chat', ch: this.channel, m: text });
        this.input.value = '';
        this.close();
      } else if (e.key === 'Escape') this.close();
      else if (e.key === 'Tab') { e.preventDefault(); this.channel = this.channel === 'g' ? 'p' : 'g'; this.renderChan(); }
    });
  }

  private renderChan() { this.chan.textContent = this.channel === 'g' ? 'Todos' : 'Perto (60 m)'; this.chan.className = `chat-chan ${this.channel}`; }

  add(name: string, text: string, ch: 'g' | 'p' | 's') {
    const line = el('div', { class: `chat-line ${ch}` });
    if (name && ch !== 's') line.append(el('b', {}, `${name}${ch === 'p' ? ' (perto)' : ''}: `));
    line.append(document.createTextNode(text));
    this.log.appendChild(line);
    while (this.log.children.length > 60) this.log.firstChild!.remove();
    this.log.scrollTop = this.log.scrollHeight;
    setTimeout(() => line.classList.add('old'), 12000);
  }

  private show() {
    this.open = true;
    this.root.classList.add('open');
    this.root.querySelector('.chat-bar')!.classList.remove('hidden');
    this.game.input.unlock();
    setTimeout(() => this.input.focus(), 0);
  }
  private close() {
    this.open = false;
    this.root.classList.remove('open');
    this.root.querySelector('.chat-bar')!.classList.add('hidden');
    this.input.blur();
  }

  update() {
    this.root.classList.toggle('hidden', this.game.mode !== 'play');
    if (!this.open && this.game.input.wasPressed('KeyT')) {
      if (this.net.status === 'online') this.show();
      else this.game.hud.toast('O chat só funciona no modo online.', 'info');
    }
  }
}
