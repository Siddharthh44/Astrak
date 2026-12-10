import test from 'node:test';
import assert from 'node:assert/strict';
import { getApiError } from '../src/api/errors.js';

test('preserves the standard API error contract and request id', () => {
  const value = getApiError({ response: { status: 409, data: { error: { code: 'STATE_CONFLICT', message: 'State changed', requestId: 'req-123', details: { state: 'ACTIVE' } } } } });
  assert.deepEqual(value, { status: 409, code: 'STATE_CONFLICT', message: 'State changed', requestId: 'req-123', details: { state: 'ACTIVE' } });
});

test('maps rate limiting, unavailable, and network errors without inventing success values', () => {
  assert.equal(getApiError({ response: { status: 429 } }).code, 'RATE_LIMITED');
  assert.equal(getApiError({ response: { status: 503 } }).code, 'UNAVAILABLE');
  assert.equal(getApiError({ message: 'offline' }).code, 'NETWORK_ERROR');
  assert.equal(getApiError({ code: 'ERR_CANCELED' }).code, 'CANCELLED');
  assert.equal(getApiError({ response: { status: 409 } }).code, 'CONFLICT');
});
