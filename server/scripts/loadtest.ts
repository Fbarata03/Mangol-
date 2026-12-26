/**
 * Load test: N bot players register, create a character and walk around central Luanda,
 * sending state at 10 Hz like real clients. Reports server tick time and bandwidth.
 *
 *   npm run loadtest -- 100            (100 bots against http://localhost:3001 for 30 s)
 *   npm run loadtest -- 1 --stay       (one bot walking near the Mutamba, for visual checks)
 */
import WebSocket from 'ws';
import { PROTOCOL_VERSION, q } from '@mangole/shared';

const N = Number(process.argv[2] ?? 50);
const STAY = process.argv.includes('--stay');
const BASE = process.env.MANGOLE_URL ?? 'http://localhost:3001';
const WS = BASE.replace('http', 'ws') + '/ws';
const DURATION = STAY ? Infinity : Number(process.env.DURATION ?? 30) * 1000;

async function api(path: string, body: unknown, token?: string, method = 'POST') {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return r.json() as Promise<any>;
}

let received = 0, bytes = 0, connected = 0;
const run = Date.now().toString(36).slice(-5);

async function bot(i: number) {
  const user = `bot${run}_${i}`;
  const { token } = await api('/api/register', { username: user, password: 'bot-password-123' });
  await api('/api/character', { name: `Bot ${i}`, look: { skin: i % 6, top: i % 5, topColor: i % 12, hair: i % 7 }, origin: 'baixa' }, token, 'PUT');
  const ws = new WebSocket(WS);
  await new Promise(r => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', token, v: PROTOCOL_VERSION }));
  ws.on('message', d => { received++; bytes += (d as Buffer).length; });
  connected++;
  const cx = STAY ? -55 : -200 + Math.random() * 600, cz = STAY ? 30 : -100 + Math.random() * 400, r = STAY ? 10 : 20 + Math.random() * 60;
  let a = Math.random() * Math.PI * 2;
  const speed = 2; // m/s walking
  const timer = setInterval(() => {
    a += (speed * 0.1) / r;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    ws.send(JSON.stringify({ t: 'state', s: [q(x), q(0.16), q(z), q(-a, 100), q(speed), 1, -1, 0, 0, 0] }));
  }, 100);
  if (i === 0 && STAY) setInterval(() => ws.send(JSON.stringify({ t: 'chat', ch: 'g', m: 'Mambo, kamba! Sou um bot de teste.' })), 15000);
  return () => { clearInterval(timer); ws.close(); };
}

const stops: (() => void)[] = [];
console.log(`A ligar ${N} bots a ${BASE}…`);
for (let i = 0; i < N; i++) {
  stops.push(await bot(i));
  if (i % 25 === 24) await new Promise(r => setTimeout(r, 200));
}
console.log(`${connected} bots ligados.`);
const t0 = Date.now();
const report = setInterval(async () => {
  const h = await fetch(BASE + '/api/health').then(r => r.json()).catch(() => null) as any;
  const secs = (Date.now() - t0) / 1000;
  console.log(`[${secs.toFixed(0)}s] jogadores=${h?.players} instâncias=${JSON.stringify(h?.instances)} tick=${h?.tickMs}ms  recebido/bot=${(bytes / N / secs / 1024).toFixed(1)} KB/s`);
}, 5000);
if (DURATION !== Infinity) setTimeout(() => { clearInterval(report); stops.forEach(s => s()); setTimeout(() => process.exit(0), 500); }, DURATION);
