import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newProfile, originById, sanitizeLook, sanitizeName, ORIGINS } from '@mangole/shared';
import { config } from './config.ts';
import { Auth } from './auth/Auth.ts';
import { FileStorage } from './storage/FileStorage.ts';
import { PostgresStorage } from './storage/PostgresStorage.ts';
import type { Storage } from './storage/Storage.ts';
import { GameServer } from './game/GameServer.ts';

const storage: Storage = config.databaseUrl ? new PostgresStorage(config.databaseUrl) : new FileStorage(config.dataDir);
await storage.init();
const auth = new Auth(storage, config.sessionTtlHours * 3600_000);
const game = new GameServer(auth, storage);

const ERRORS: Record<string, [number, string]> = {
  BAD_USERNAME: [400, 'O utilizador deve ter 3 a 20 caracteres (letras, números, _ . -).'],
  BAD_PASSWORD: [400, 'A palavra-passe deve ter pelo menos 8 caracteres.'],
  USERNAME_TAKEN: [409, 'Esse utilizador já existe.'],
  BAD_CREDENTIALS: [401, 'Utilizador ou palavra-passe errados.'],
  RATE_LIMITED: [429, 'Demasiadas tentativas. Espera uns minutos.'],
};

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 16 * 1024) throw new Error('TOO_LARGE');
    chunks.push(c as Buffer);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

/** Production: serve the built web app (client/dist) from the same origin as the API. */
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};
async function serveStatic(pathname: string, res: http.ServerResponse): Promise<boolean> {
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
  let file = path.resolve(DIST, rel);
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return false; // no path traversal (not even into sibling folders)
  try { if (!(await stat(file)).isFile()) throw new Error(); } catch { file = path.join(DIST, 'index.html'); } // SPA fallback
  try {
    const body = await readFile(file);
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
    return true;
  } catch { return false; }
}

const bearer = (req: http.IncomingMessage) => (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || null;
const ipOf = (req: http.IncomingMessage) => req.socket.remoteAddress ?? 'unknown';

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return json(res, 200, {
        ok: true, region: config.region, storage: storage.kind, players: game.playerCount, capacity: game.capacity,
        perInstance: config.maxPlayersPerInstance, instances: game.instanceSummary, tickMs: +game.stats.tickMs.toFixed(2),
      });
    }
    if (req.method === 'POST' && (url.pathname === '/api/register' || url.pathname === '/api/login')) {
      const b = await readBody(req);
      const fn = url.pathname.endsWith('register') ? auth.register.bind(auth) : auth.login.bind(auth);
      const { token, user } = await fn(String(b.username ?? ''), String(b.password ?? ''), ipOf(req));
      return json(res, 200, { token, username: user.username, profile: await storage.getProfile(user.id) });
    }
    if (url.pathname === '/api/me' || url.pathname === '/api/character') {
      const s = auth.check(bearer(req));
      if (!s) return json(res, 401, { error: 'Sessão expirada. Faz login outra vez.' });
      if (req.method === 'GET') return json(res, 200, { username: s.username, profile: await storage.getProfile(s.userId) });
      if (req.method === 'PUT' && url.pathname === '/api/character') {
        const b = await readBody(req);
        const existing = await storage.getProfile(s.userId);
        const look = sanitizeLook(b.look);
        if (existing) {
          // Only the look can change after creation (name, money and progress are server-owned).
          existing.look = look;
          await storage.saveProfile(s.userId, existing);
          return json(res, 200, { profile: existing });
        }
        const name = sanitizeName(b.name);
        if (!name) return json(res, 400, { error: 'Nome inválido (2 a 20 letras).' });
        const origin = ORIGINS.some(o => o.id === b.origin) ? String(b.origin) : 'baixa';
        const profile = newProfile(name, look, origin, originById(origin).money);
        await storage.saveProfile(s.userId, profile);
        return json(res, 201, { profile });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const t = bearer(req);
      if (t) auth.logout(t);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && !url.pathname.startsWith('/api') && await serveStatic(url.pathname, res)) return;
    json(res, 404, { error: 'Não encontrado' });
  } catch (e) {
    const code = (e as Error).message;
    const known = ERRORS[code];
    if (known) return json(res, known[0], { error: known[1] });
    if (code === 'TOO_LARGE') return json(res, 413, { error: 'Pedido demasiado grande.' });
    console.error('[http]', e);
    json(res, 500, { error: 'Erro interno do servidor.' });
  }
});

server.on('upgrade', (req, socket, head) => {
  if ((req.url ?? '').startsWith('/ws')) game.handleUpgrade(req, socket, head);
  else socket.destroy();
});

server.listen(config.port, config.host, () => {
  console.log(`\n  MANGOLÉ servidor  ·  http://localhost:${config.port}  ·  região ${config.region}`);
  console.log(`  armazenamento: ${storage.kind}  ·  ${config.maxPlayersPerInstance} jogadores/instância × ${config.maxInstances} instâncias (limite configurado, não medido)\n`);
});

const shutdown = async () => {
  console.log('\n  a guardar perfis e a desligar…');
  await game.close();
  await storage.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
