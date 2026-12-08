import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_DEFAULTS, loadSettings, nightModeIsOn, updateSettings } from '../js/settings.js';
import { LOCATION_KEY, SETTINGS_KEY, memoryStorage, validLocationRecord } from './helpers.mjs';

const DEFAULTS = { nightMode: false, bortleEnabled: false, bortleClass: null, wakeLockEnabled: false };

test('documented safe defaults', () => {
  assert.deepEqual({ ...SETTINGS_DEFAULTS }, DEFAULTS);
});

test('missing key gives defaults without a warning or a write', () => {
  const storage = memoryStorage();
  const result = loadSettings(storage);
  assert.deepEqual(result, { settings: DEFAULTS, issue: null, available: true });
  assert.equal(storage.writes, 0);
});

test('valid record loads every field', () => {
  const stored = { nightMode: true, bortleEnabled: true, bortleClass: 5, wakeLockEnabled: true };
  const { settings, issue } = loadSettings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify(stored) }));
  assert.deepEqual(settings, stored);
  assert.equal(issue, null);
  assert.equal(nightModeIsOn(settings), true);
});

test('P0 record shape {"nightMode":true} is read unchanged (no migration needed)', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: '{"nightMode":true}' });
  const { settings, issue } = loadSettings(storage);
  assert.deepEqual(settings, { ...DEFAULTS, nightMode: true });
  assert.equal(issue, null);
  assert.equal(storage.writes, 0);
});

for (const [label, raw] of [['invalid JSON', '{nope'], ['array', '[true]'], ['string', '"night"'], ['null', 'null'], ['number', '7']]) {
  test(`${label} falls back to defaults with a reported issue`, () => {
    const { settings, issue } = loadSettings(memoryStorage({ [SETTINGS_KEY]: raw }));
    assert.deepEqual(settings, DEFAULTS);
    assert.match(issue, /defaults are in use/);
  });
}

test('wrong field types and out-of-range values fall back field by field', () => {
  const stored = { nightMode: 'yes', bortleEnabled: 1, bortleClass: 12, wakeLockEnabled: true };
  const { settings, issue } = loadSettings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify(stored) }));
  assert.deepEqual(settings, { ...DEFAULTS, wakeLockEnabled: true });
  assert.match(issue, /nightMode, bortleEnabled, bortleClass/);
});

test('bortleClass accepts integers 1–9 and null only', () => {
  for (const value of [1, 9, null]) {
    assert.equal(loadSettings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ bortleClass: value }) })).settings.bortleClass, value);
  }
  for (const value of [0, 10, 4.5, '4', -1]) {
    assert.equal(loadSettings(memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ bortleClass: value }) })).settings.bortleClass, null);
  }
});

test('unavailable or throwing storage gives defaults and reports unavailable', () => {
  assert.deepEqual(loadSettings(null), { settings: DEFAULTS, issue: null, available: false });
  assert.deepEqual(loadSettings(memoryStorage({}, { failGet: true })), { settings: DEFAULTS, issue: null, available: false });
});

test('updating night mode preserves Bortle, wake-lock and unknown forward-compatible properties', () => {
  const stored = { bortleEnabled: true, bortleClass: 4, wakeLockEnabled: true, futureOption: { a: [1, 2] }, nightMode: false };
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify(stored) });
  const { saved, settings } = updateSettings(storage, { nightMode: true });
  assert.equal(saved, true);
  assert.equal(settings.nightMode, true);
  assert.deepEqual(JSON.parse(storage.data.get(SETTINGS_KEY)), { ...stored, nightMode: true });
});

test('updating drops only invalid known fields and keeps valid ones', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ bortleClass: 99, wakeLockEnabled: true }) });
  updateSettings(storage, { nightMode: true });
  assert.deepEqual(JSON.parse(storage.data.get(SETTINGS_KEY)), { wakeLockEnabled: true, nightMode: true });
});

test('updating a corrupt record replaces it with a valid one', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: '{broken' });
  assert.equal(updateSettings(storage, { nightMode: true }).saved, true);
  assert.deepEqual(JSON.parse(storage.data.get(SETTINGS_KEY)), { nightMode: true });
});

test('updating never touches the location record', () => {
  const location = JSON.stringify(validLocationRecord());
  const storage = memoryStorage({ [LOCATION_KEY]: location });
  updateSettings(storage, { nightMode: true });
  assert.equal(storage.data.get(LOCATION_KEY), location);
});

test('write failure reports not saved but still returns the new state', () => {
  const failing = memoryStorage({ [SETTINGS_KEY]: '{"bortleClass":3}' }, { failSet: true });
  assert.deepEqual(updateSettings(failing, { nightMode: true }), { saved: false, settings: { ...DEFAULTS, bortleClass: 3, nightMode: true } });
  assert.equal(updateSettings(null, { nightMode: true }).saved, false);
  assert.equal(updateSettings(memoryStorage({}, { failGet: true }), { nightMode: true }).saved, false);
});

test('invalid changes are rejected rather than stored', () => {
  const storage = memoryStorage();
  assert.throws(() => updateSettings(storage, { nightMode: 'on' }), TypeError);
  assert.throws(() => updateSettings(storage, { unknownThing: true }), TypeError);
  assert.equal(storage.writes, 0);
});
