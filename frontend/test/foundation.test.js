import test from 'node:test';
import assert from 'node:assert/strict';
import { clearCsrfToken, getCsrfToken, setCsrfToken } from '../src/api/csrf-store.js';
import { displayMetric, readPageResponse } from '../src/api/response.js';
import {
  classifySessionFailure,
  clearUserQueryData,
  clearUserSession,
  emptyUserScope,
  protectedRouteDecision,
  resolveSessionBootstrap,
} from '../src/auth/session-state.js';
import { hasPermission } from '../src/auth/permissions.js';
import { getApiError } from '../src/api/errors.js';

test('session bootstrap uses only server identity, permissions, and scope', () => {
  const absent = resolveSessionBootstrap(null);
  assert.equal(absent.authenticated, false);
  assert.deepEqual(absent.scope, emptyUserScope());
  const active = resolveSessionBootstrap({ user: { id: 'u1', role: 'ADMINISTRATOR' }, permissions: ['projects.read'], scope: { projectIds: ['p1'] } });
  assert.equal(active.authenticated, true);
  assert.deepEqual(active.permissions, ['projects.read']);
  assert.deepEqual(active.scope, { projectIds: ['p1'], siteIds: [] });
});

test('session-service failures remain distinct from unauthenticated responses', () => {
  assert.equal(classifySessionFailure({ response: { status: 401 } }), 'unauthenticated');
  assert.equal(classifySessionFailure({ response: { status: 503 } }), 'unavailable');
  assert.equal(classifySessionFailure(new Error('offline')), 'unavailable');
});

test('CSRF token has an in-memory lifecycle and clears explicitly', () => {
  clearCsrfToken();
  assert.equal(getCsrfToken(), null);
  setCsrfToken('test-csrf');
  assert.equal(getCsrfToken(), 'test-csrf');
  clearCsrfToken();
  assert.equal(getCsrfToken(), null);
});

test('logout clears user, grants, scope, unavailable state, and user query data', () => {
  let cleared = 0;
  const queryClient = { clear: () => { cleared += 1; } };
  const state = { user: {}, permissions: ['users.manage'], scope: { projectIds: ['p'], siteIds: ['s'] }, unavailable: true };
  clearUserSession({ queryClient, setUser: (v) => { state.user = v; }, setPermissions: (v) => { state.permissions = v; }, setScope: (v) => { state.scope = v; }, setSessionUnavailable: (v) => { state.unavailable = v; } });
  assert.equal(cleared, 1);
  assert.deepEqual(state, { user: null, permissions: [], scope: emptyUserScope(), unavailable: false });
  clearUserQueryData(queryClient);
  assert.equal(cleared, 2);
});

test('effective permissions require exact server grant membership', () => {
  assert.equal(hasPermission(['equipment.read'], 'equipment.read'), true);
  assert.equal(hasPermission(['equipment.read'], 'equipment.delete'), false);
  assert.equal(hasPermission([], 'users.manage'), false);
});

test('protected routes distinguish loading, unavailable, unauthenticated, forbidden, and allowed', () => {
  assert.equal(protectedRouteDecision({ isLoading: true }), 'loading');
  assert.equal(protectedRouteDecision({ sessionUnavailable: true }), 'unavailable');
  assert.equal(protectedRouteDecision({ isAuthenticated: false }), 'unauthenticated');
  assert.equal(protectedRouteDecision({ isAuthenticated: true, permissions: [] }, 'users.manage'), 'forbidden');
  assert.equal(protectedRouteDecision({ isAuthenticated: true, permissions: ['users.manage'] }, 'users.manage'), 'allowed');
});

test('pagination reads the documented items and metadata and handles empty lists', () => {
  assert.deepEqual(readPageResponse({ data: { data: [{ id: '1' }], meta: { page: 2, totalPages: 3 } } }), { items: [{ id: '1' }], meta: { page: 2, totalPages: 3 } });
  assert.deepEqual(readPageResponse({ data: { data: null } }), { items: [], meta: null });
});

test('missing metrics remain explicitly unavailable', () => {
  assert.equal(displayMetric(null), 'Unavailable');
  assert.equal(displayMetric(undefined), 'Unavailable');
  assert.equal(displayMetric(0), 0);
});

test('HTTP conflicts normalize to a conflict state without hiding 409', () => {
  const result = getApiError({ response: { status: 409, data: { error: { message: 'Version changed' } } } });
  assert.equal(result.status, 409);
  assert.equal(result.code, 'CONFLICT');
  assert.equal(result.message, 'Version changed');
});
