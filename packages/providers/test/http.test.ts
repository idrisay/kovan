import { afterEach, expect, it, vi } from 'vitest';
import { HttpClient } from '../src/http';

afterEach(() => { vi.unstubAllGlobals(); });

it('shares a request in flight with the same account only', async () => {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const token = new Headers(init.headers).get('authorization') ?? '';
    asked.push(token);
    await new Promise((r) => setTimeout(r, 10));
    return new Response(JSON.stringify({ token }), { headers: { 'content-type': 'application/json' } });
  });
  const http = new HttpClient({ info() {}, warn() {}, error() {} });
  const as = (token: string) => http.json<{ token: string }>('https://sentry.example/issues', { headers: { Authorization: token } });
  expect(await Promise.all([as('a'), as('a'), as('b')])).toEqual([{ token: 'a' }, { token: 'a' }, { token: 'b' }]);
  expect(asked).toEqual(['a', 'b']);
});
