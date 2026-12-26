import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '@mangole/shared';
import { Events } from '../core/Events.ts';

export type NetStatus = 'offline' | 'connecting' | 'online' | 'error';

/**
 * WebSocket connection to the game server. Emits every server message as an event named after
 * its type ('snap', 'chat', 'reward', …). Reconnects with backoff if the connection drops.
 */
export class NetClient {
  readonly events = new Events();
  status: NetStatus = 'offline';
  id = 0;
  rtt = 0;
  private ws: WebSocket | null = null;
  private retry = 0;
  private closedByUser = false;
  private pingTimer: number | undefined;
  bytesIn = 0;
  bytesOut = 0;

  constructor(private token: string) {}

  connect() {
    this.closedByUser = false;
    this.status = 'connecting';
    this.events.emit('status', this.status);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.send({ t: 'hello', token: this.token, v: PROTOCOL_VERSION });
      this.pingTimer = window.setInterval(() => this.send({ t: 'ping', c: performance.now() }), 3000);
    };
    ws.onmessage = e => {
      this.bytesIn += (e.data as string).length;
      let m: ServerMsg;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'welcome') { this.id = m.id; this.status = 'online'; this.events.emit('status', this.status); }
      if (m.t === 'pong') this.rtt = performance.now() - m.c;
      if (m.t === 'error') { this.status = 'error'; this.closedByUser = ['AUTH', 'VERSION', 'NO_CHARACTER', 'DUPLICATE', 'FULL'].includes(m.code); }
      this.events.emit(m.t, m);
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      this.ws = null;
      if (this.closedByUser) { if (this.status !== 'error') this.status = 'offline'; this.events.emit('status', this.status); return; }
      this.status = 'connecting';
      this.events.emit('status', this.status);
      const wait = Math.min(15000, 1000 * 2 ** this.retry++);
      setTimeout(() => { if (!this.closedByUser) this.connect(); }, wait);
    };
  }

  send(m: ClientMsg) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const s = JSON.stringify(m);
    this.bytesOut += s.length;
    this.ws.send(s);
  }

  close() {
    this.closedByUser = true;
    this.ws?.close();
    this.status = 'offline';
  }
}
