import type { CharacterLook, Profile } from '@mangole/shared';

/** REST calls to the local game server (proxied by Vite under /api). */
async function call<T>(path: string, method: string, body?: unknown, token?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('Não foi possível contactar o servidor. Está ligado? (npm run dev)');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
  return j as T;
}

export interface AuthResult { token: string; username: string; profile: Profile | null }

export const Api = {
  register: (username: string, password: string) => call<AuthResult>('/api/register', 'POST', { username, password }),
  login: (username: string, password: string) => call<AuthResult>('/api/login', 'POST', { username, password }),
  me: (token: string) => call<{ username: string; profile: Profile | null }>('/api/me', 'GET', undefined, token),
  createCharacter: (token: string, name: string, look: CharacterLook, origin: string) =>
    call<{ profile: Profile }>('/api/character', 'PUT', { name, look, origin }, token),
  logout: (token: string) => call<{ ok: boolean }>('/api/logout', 'POST', {}, token).catch(() => null),
};
