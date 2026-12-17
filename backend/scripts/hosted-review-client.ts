import assert from 'node:assert/strict';
import type { DemoAccount } from './review-fixtures.js';

const destination = new URL(process.env.ASTRAK_REVIEW_ORIGIN || 'https://astrak-review.vercel.app');
if (destination.protocol !== 'https:' || destination.port || destination.pathname !== '/' || destination.search || destination.hash ||
    destination.username || destination.password ||
    !/^astrak-review(?:-[a-z0-9]+-siddharth-mugadur-s-projects)?\.vercel\.app$/.test(destination.hostname)) {
  throw new Error('Use an Astrak review deployment origin.');
}
export const hostedOrigin = destination.origin;
const api = `${hostedOrigin}/api/v1`;

export async function hostedRequest(path: string, options: RequestInit = {}) {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Use a review API path.');
  return fetch(`${api}${path}`, { signal: AbortSignal.timeout(115_000), ...options, redirect: 'error' });
}

export async function expectStatus(response: Response, status: number, description: string) {
  if (response.status === status) return;
  const error = await response.json().catch(() => null);
  const detail = error?.error;
  throw new Error(`${description} returned ${response.status}, expected ${status}. ${detail?.code ?? ''} ${detail?.message ?? ''}`.trim());
}

export async function hostedSession(user: DemoAccount, passwords: Record<string, string>) {
  const login = await hostedRequest('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: hostedOrigin },
    body: JSON.stringify({ email: user.email, password: passwords[user.email] }) });
  await expectStatus(login, 200, `${user.role} login`);
  const { data } = await login.json();
  assert.equal(data.user.id, user.id, 'The hosted session must match the verified Neon account');
  assert.equal(data.user.role, user.role);
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('astrak_session='));
  assert.ok(cookie && cookie.includes('HttpOnly') && cookie.includes('Secure'));
  const sessionCookie = cookie.split(';')[0];
  let csrfToken: string = data.csrfToken;
  async function call(path: string, { method = 'GET', body, csrf = true }: { method?: string; body?: Record<string, unknown> | FormData; csrf?: boolean } = {}) {
    const headers = new Headers({ Cookie: sessionCookie, Origin: hostedOrigin });
    if (csrf) headers.set('X-CSRF-Token', csrfToken);
    if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
    return hostedRequest(path, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  }
  return {
    call,
    async json<T>(path: string, options: { method?: string; body?: Record<string, unknown> | FormData; status?: number } = {}): Promise<{ data: T; meta: { total: number } }> {
      const response = await call(path, options);
      await expectStatus(response, options.status ?? 200, `${user.role} ${options.method ?? 'GET'} ${path}`);
      const payload = await response.json();
      if (path === '/auth/session' && typeof payload.data?.csrfToken === 'string') csrfToken = payload.data.csrfToken;
      return payload;
    },
  };
}

export async function runHostedJob(path = '/internal/jobs/process') {
  const token = process.env.CRON_SECRET;
  if (!token || token.length < 32) throw new Error('The review scheduler secret is required.');
  const response = await hostedRequest(path, { method: 'GET', headers: { Authorization: `Bearer ${token}` } });
  await expectStatus(response, 200, path);
  return response.json();
}
