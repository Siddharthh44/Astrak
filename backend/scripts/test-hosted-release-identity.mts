import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials, projects } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { expectStatus, hostedOrigin, hostedRequest, hostedSession } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const administrator = await hostedSession(admins[1], passwords);
const email = 'release-' + randomUUID().slice(0, 8) + '@astrak.example.test';
const first = randomBytes(28).toString('base64url');
const replacement = randomBytes(28).toString('base64url');
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const evidence = {};
let user;
async function login(password: string) {
  const response = await hostedRequest('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: hostedOrigin },
    body: JSON.stringify({ email, password }),
  });
  await expectStatus(response, 200, 'Disposable local user login');
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith('astrak_session='));
  assert.ok(cookie?.includes('Secure') && cookie.includes('HttpOnly'));
  const context = await browser.newContext();
  await context.addCookies([{ name: 'astrak_session', value: cookie.split(';')[0].slice('astrak_session='.length),
    url: hostedOrigin, secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(hostedOrigin + '/profile');
  await page.getByRole('heading', { name: /User Profile/ }).waitFor();
  return page;
}
function result(page, path) {
  return page.evaluate(async (tail) => {
    const response = await fetch('/api/v1' + tail);
    return { status: response.status, body: await response.json() };
  }, path);
}
async function checkpoint() {
  if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2));
}
try {
  const invite = await administrator.json('/auth/invitations', { method: 'POST', status: 201, body: {
    authMode: 'LOCAL', email, fullName: 'Disposable release identity', role: 'MANAGEMENT', projectIds: [projects[0].project.id], siteIds: [],
  } });
  user = invite.data;
  const accepted = await hostedRequest('/auth/invitations/accept', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: hostedOrigin },
    body: JSON.stringify({ token: invite.meta.invitationToken, password: first }),
  });
  await expectStatus(accepted, 204, 'Disposable invitation acceptance');
  const old = await login(first);
  assert.equal((await result(old, '/equipment')).status, 200);
  const override = (grants) => administrator.json('/users/' + user.id + '/permissions', {
    method: 'PUT', body: { reason: 'Scoped release verification on disposable identity', grants },
  });
  await override([{ permission: 'equipment.read', granted: false }]);
  assert.equal((await result(old, '/auth/session')).status, 401);
  const denied = await login(first);
  const server = await result(denied, '/auth/session');
  assert.equal(server.status, 200);
  assert.ok(!server.body.data.permissions.includes('equipment.read'));
  assert.equal(await denied.locator('.sidebar-nav a[href="/equipment"]').count(), 0);
  await denied.goto(hostedOrigin + '/equipment');
  await denied.getByRole('link', { name: 'Return to Dashboard', exact: true }).waitFor();
  assert.equal((await result(denied, '/equipment')).status, 403);
  await override([]);
  assert.equal((await result(denied, '/auth/session')).status, 401);
  const restored = await login(first);
  assert.equal((await result(restored, '/equipment')).status, 200);
  await restored.locator('.sidebar-nav a[href="/equipment"]').waitFor();
  evidence.override = { account: user.id, existingSessionRevoked: true, freshLoginDenied: true, equipmentAPI: 403, restored: true };
  await checkpoint();
  const peer = await login(first);
  const form = restored.locator('form').filter({ has: restored.getByRole('button', { name: 'Change password', exact: true }) });
  await form.getByLabel('Current password', { exact: true }).fill(randomBytes(24).toString('base64url'));
  await form.getByLabel(/New password \(12/).fill(replacement);
  await form.getByLabel('Confirm new password', { exact: true }).fill(replacement);
  const submit = async () => {
    const waiting = restored.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/auth/password/change'));
    await form.getByRole('button', { name: 'Change password', exact: true }).click();
    return (await waiting).status();
  };
  assert.equal(await submit(), 403);
  await restored.getByText('Current password is incorrect.', { exact: true }).waitFor();
  await form.getByLabel('Current password', { exact: true }).fill(first);
  assert.equal(await submit(), 204);
  await restored.getByText(/Password changed/).waitFor();
  assert.equal((await result(peer, '/auth/session')).status, 401);
  assert.equal((await result(await login(replacement), '/auth/session')).status, 200);
  evidence.password = { account: user.id, incorrectPassword: 403, changed: true, peerSessionRevoked: true, newLogin: 200 };
  await checkpoint();
} finally {
  try {
    if (user) {
      const retired = await administrator.call('/users/' + user.id + '/status', {
        method: 'POST', body: { status: 'SUSPENDED', reason: 'Retire disposable release verification identity.' },
      });
      evidence.cleanup = { userId: user.id, suspension: retired.status };
      await checkpoint();
    }
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
