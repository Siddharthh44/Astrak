import test from 'node:test';
import assert from 'node:assert/strict';
import { affectedQueryRoots } from '../src/api/query-sync.js';

test('official reading changes invalidate operational and maintenance consumers', () => {
  const roots = affectedQueryRoots('post', '/hour-readings/abc/verify');
  for (const root of ['hour-readings', 'equipment', 'maintenance-summary', 'dashboard', 'notifications', 'reports', 'analytics']) {
    assert.ok(roots.includes(root), root);
  }
});

test('allocation writes also invalidate requirement fulfillment, movement, and availability', () => {
  const roots = affectedQueryRoots('post', '/allocations/abc/release');
  for (const root of ['allocations', 'requirements', 'movements', 'equipment-availability', 'equipment-timeline']) {
    assert.ok(roots.includes(root), root);
  }
});

test('queued imports and previews leave domain data alone; completion refreshes it', () => {
  assert.deepEqual(affectedQueryRoots('post', '/imports/abc/commit'), []);
  assert.deepEqual(affectedQueryRoots('get', '/imports/jobs/abc', { status: 'QUEUED' }), []);
  assert.ok(affectedQueryRoots('get', '/imports/jobs/abc', { status: 'COMPLETED' }).includes('scoped-projects'));
  assert.deepEqual(affectedQueryRoots('get', '/reports'), []);
});

test('notification writes refresh both list and unread count under the same root', () => {
  assert.deepEqual(affectedQueryRoots('post', '/notifications/read-all'), ['notifications']);
});

test('breakdown writes refresh repair records and related operational consumers', () => {
  const roots = affectedQueryRoots('post', '/breakdowns');
  for (const root of ['breakdowns', 'scoped-breakdowns', 'repair-equipment', 'equipment', 'maintenance-summary', 'scoped-work-orders', 'dashboard', 'reports', 'notifications']) {
    assert.ok(roots.includes(root), root);
  }
});
