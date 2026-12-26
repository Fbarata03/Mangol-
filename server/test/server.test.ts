import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { PROTOCOL_VERSION, q, type ServerMsg } from '@mangole/shared';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let proc: ChildProcess;
let dataDir: string;

async function api(p: string, body?: unknown, token?: string, method = body ? 'POST' : 'GET') {
  const r = await fetch(BASE + p, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json() as any };
}

class Client {
  ws: WebSocket;
  msgs: ServerMsg[] = [];
  constructor(token: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    this.ws.on('open', () => this.ws.send(JSON.stringify({ t: 'hello', token, v: PROTOCOL_VERSION })));
    this.ws.on('message', d => this.msgs.push(JSON.parse(String(d))));
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  async wait<T extends ServerMsg['t']>(t: T, pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 3000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = this.msgs.find(x => x.t === t && pred(x as Extract<ServerMsg, { t: T }>));
      if (m) return m as Extract<ServerMsg, { t: T }>;
      await new Promise(r => setTimeout(r, 25));
    }
    throw new Error(`timeout waiting for ${t}; last: ${JSON.stringify(this.msgs.slice(-3)).slice(0, 600)}`);
  }
  state(x: number, z: number) { this.send({ t: 'state', s: [q(x), q(0.16), q(z), 0, 0, 0, -1, 0, 0, 0] }); }
}

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'mangole-test-'));
  proc = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: serverDir, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, DATABASE_URL: '', HOST: '127.0.0.1' }, stdio: 'pipe',
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

after(() => { proc?.kill(); rmSync(dataDir, { recursive: true, force: true }); });

test('accounts: register, duplicate, bad input, login', async () => {
  assert.equal((await api('/api/register', { username: 'kamba1', password: 'segredo123' })).status, 200);
  assert.equal((await api('/api/register', { username: 'KAMBA1', password: 'segredo123' })).status, 409);
  assert.equal((await api('/api/register', { username: 'x', password: 'segredo123' })).status, 400);
  assert.equal((await api('/api/register', { username: 'kamba2', password: 'curta' })).status, 400);
  assert.equal((await api('/api/login', { username: 'kamba1', password: 'errada000' })).status, 401);
  const ok = await api('/api/login', { username: 'kamba1', password: 'segredo123' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);
});

test('multiplayer: two players see each other, chat, and server validates rewards', async () => {
  const a = (await api('/api/login', { username: 'kamba1', password: 'segredo123' })).body.token;
  const b = (await api('/api/register', { username: 'kamba2', password: 'segredo456' })).body.token;
  assert.equal((await api('/api/character', { name: 'Nzinga', look: { body: 1 }, origin: 'baixa' }, a, 'PUT')).status, 201);
  assert.equal((await api('/api/character', { name: 'Kiluanji', look: { skin: 99 }, origin: 'nowhere' }, b, 'PUT')).status, 201);
  const me = await api('/api/me', undefined, b);
  assert.equal(me.body.profile.look.skin, 2, 'invalid look values are sanitised');
  assert.equal(me.body.profile.origin, 'baixa', 'unknown origin falls back');

  const ca = new Client(a), cb = new Client(b);
  const wa = await ca.wait('welcome');
  const wb = await cb.wait('welcome');
  assert.equal(wa.instance, wb.instance, 'both join the same world instance');

  ca.state(-60, 20); cb.state(-50, 20);
  await new Promise(r => setTimeout(r, 150));
  ca.state(-60, 21); cb.state(-50, 21);
  const info = await ca.wait('info', m => m.p.id === wb.id);
  assert.equal(info.p.name, 'Kiluanji');
  await ca.wait('snap', m => m.p.some(r => r[0] === wb.id));

  // Speed hack: jump 500 m in one update → server corrects.
  ca.state(440, 21);
  await ca.wait('correct');

  cb.send({ t: 'chat', ch: 'g', m: 'Mambo, kamba!' });
  const chat = await ca.wait('chat', m => m.from === wb.id);
  assert.equal(chat.m, 'Mambo, kamba!');
  // Personal data is filtered by the server before anyone else sees it.
  await new Promise(r => setTimeout(r, 800)); // chat rate limit is 1 message / 0.7 s
  cb.send({ t: 'chat', ch: 'g', m: 'liga-me 923 456 789' });
  const masked = await ca.wait('chat', m => m.from === wb.id && m.m !== 'Mambo, kamba!');
  assert.equal(masked.m, 'liga-me ***');

  // Reward claims: too fast / locked missions are refused, a valid one is paid once.
  ca.send({ t: 'mission', id: 'regresso', secs: 1 });
  ca.send({ t: 'mission', id: 'corrida_marginal', secs: 999 });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(ca.msgs.filter(m => m.t === 'reward').length, 0, 'invalid claims are not paid');
  ca.state(-61, 17);
  await new Promise(r => setTimeout(r, 120));
  ca.send({ t: 'mission', id: 'regresso', secs: 30 });
  const reward = await ca.wait('reward');
  assert.equal(reward.amount, 500);
  assert.equal(reward.money, 5000 + 500);
  ca.send({ t: 'mission', id: 'regresso', secs: 30 });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(ca.msgs.filter(m => m.t === 'reward').length, 1, 'non-repeatable mission is paid once');

  // Everyday-life actions are validated by distance and applied by the server.
  ca.send({ t: 'act', place: 'atm_kinaxixi', action: 'deposit', args: { amount: 1000 } });
  const far = await ca.wait('actResult');
  assert.equal(far.ok, false, 'cannot use an ATM from across the city');
  // Walk to the ATM (~41 m): the server rejects teleports, so give it real travel time.
  await new Promise(r => setTimeout(r, 3600));
  ca.state(-20, 9);
  await new Promise(r => setTimeout(r, 150));
  ca.send({ t: 'act', place: 'atm_mutamba', action: 'deposit', args: { amount: 1000 } });
  const dep = await ca.wait('actResult', m => m.ok);
  assert.equal(dep.profile.bank, 1000);
  assert.equal(dep.profile.money, 5500 - 1000);
  ca.send({ t: 'job', job: 'seguranca' });
  const pay = await ca.wait('actResult', m => m.msg.includes('Segurança'));
  assert.equal(pay.profile.money, 4500 + 700);
  ca.send({ t: 'job', job: 'seguranca' });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(ca.msgs.filter(m => m.t === 'actResult' && m.msg.includes('Segurança')).length, 1, 'job pay is rate-limited');

  ca.ws.close(); cb.ws.close();
  await new Promise(r => setTimeout(r, 300));
  assert.equal((await api('/api/health')).body.players, 0);
});
