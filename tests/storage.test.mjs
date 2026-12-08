import test from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEYS, browserStorage, readRecord, writeRecord } from '../js/storage.js';
import { memoryStorage } from './helpers.mjs';

test('keys are the documented namespaced, versioned keys', () => {
  assert.deepEqual({ ...STORAGE_KEYS }, { location: 'eots.location.v1', settings: 'eots.settings.v1', weather: 'eots.weather.v1' });
});

test('readRecord: missing, ok, corrupt, unavailable', () => {
  const storage = memoryStorage({ good: '{"a":1}', bad: '{not json' });
  assert.deepEqual(readRecord(storage, 'absent'), { status: 'missing' });
  assert.deepEqual(readRecord(storage, 'good'), { status: 'ok', value: { a: 1 } });
  assert.deepEqual(readRecord(storage, 'bad'), { status: 'corrupt' });
  assert.deepEqual(readRecord(null, 'good'), { status: 'unavailable' });
  assert.deepEqual(readRecord(memoryStorage({}, { failGet: true }), 'good'), { status: 'unavailable' });
});

test('writeRecord: success, setItem failure, serialization failure, no storage', () => {
  const storage = memoryStorage();
  assert.equal(writeRecord(storage, 'k', { a: 1 }), true);
  assert.equal(storage.data.get('k'), '{"a":1}');

  assert.equal(writeRecord(memoryStorage({}, { failSet: true }), 'k', { a: 1 }), false);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.equal(writeRecord(storage, 'k2', cyclic), false);
  assert.equal(writeRecord(storage, 'k3', { big: 10n }), false);
  assert.equal(writeRecord(storage, 'k4', undefined), false);
  assert.equal(storage.data.has('k2') || storage.data.has('k3') || storage.data.has('k4'), false);
  assert.equal(writeRecord(null, 'k', {}), false);
});

test('browserStorage returns null when the localStorage getter throws', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('Access denied', 'SecurityError'); },
  });
  try {
    assert.equal(browserStorage(), null);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});
