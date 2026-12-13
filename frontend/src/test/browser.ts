import { vi, beforeEach, afterEach } from 'vitest';

export const api = vi.fn<typeof fetch>();
export function reply(data: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
export function session(role = 'USER', seconds = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: crypto.randomUUID(),
    role,
    iat: now,
    exp: now + seconds,
  };
  return `test.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.synthetic`;
}
export function visit(path: string, token?: string) {
  history.replaceState(null, '', `/#/${path}`);
  if (token) sessionStorage.setItem('eventora.token', token);
}

beforeEach(() => {
  vi.stubGlobal('fetch', api);
  api.mockReset().mockImplementation(async () => reply({ events: [] }));
  visit('events');
});
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
