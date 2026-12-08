import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryStorage, SETTINGS_KEY } from './helpers.mjs';
import {
  BORTLE_NAKED_EYE_LIMITS,
  TELESCOPE_GAIN_MAGNITUDES,
  applyBortleFilter,
  bortleFilterState,
  bortleLimits,
  bortleVisibility,
} from '../js/bortle.js';
import { loadSettings, updateSettings } from '../js/settings.js';

const fixed = (id, magnitude, { nakedEye = false, telescope = false, type = 'galaxy' } = {}) =>
  ({ id, kind: 'fixed', catalogType: type, magnitude, nakedEye, telescope });
const body = (id, magnitude) => ({ id, kind: 'body', body: id, magnitude });
const on = (bortleClass) => bortleFilterState({ bortleEnabled: true, bortleClass });

test('the approved limits: naked eye by class, telescope 4.5 magnitudes fainter', () => {
  assert.deepEqual({ ...BORTLE_NAKED_EYE_LIMITS }, { 1: 7.8, 2: 7.3, 3: 6.8, 4: 6.3, 5: 5.8, 6: 5.3, 7: 4.8, 8: 4.3, 9: 4.0 });
  assert.equal(TELESCOPE_GAIN_MAGNITUDES, 4.5);
  const telescope = [12.3, 11.8, 11.3, 10.8, 10.3, 9.8, 9.3, 8.8, 8.5];
  for (let bortleClass = 1; bortleClass <= 9; bortleClass += 1) {
    assert.deepEqual(bortleLimits(bortleClass), { nakedEye: BORTLE_NAKED_EYE_LIMITS[bortleClass], telescope: telescope[bortleClass - 1] });
  }
  for (const bad of [0, 10, 5.5, '5', null]) assert.throws(() => bortleLimits(bad), RangeError);
});

test('limits are inclusive: an object exactly at a limit is kept, just fainter is hidden', () => {
  const filter = on(8); // naked eye 4.3, telescope 8.8
  assert.equal(bortleVisibility(fixed('eye-at', 4.3, { nakedEye: true }), filter).status, 'visible');
  assert.equal(bortleVisibility(fixed('eye-over', 4.31, { nakedEye: true }), filter).status, 'too-faint');
  assert.equal(bortleVisibility(fixed('scope-at', 8.8, { telescope: true }), filter).status, 'visible');
  assert.equal(bortleVisibility(fixed('scope-over', 8.81, { telescope: true }), filter).status, 'too-faint');
});

test('an object is kept if it passes either of its own modes, and only those', () => {
  const filter = on(5); // 5.8 / 10.3
  const both = bortleVisibility(fixed('m13', 5.8, { nakedEye: true, telescope: true }), filter);
  assert.deepEqual([both.status, both.nakedEye, both.telescope], ['visible', true, true]);
  const scopeOnly = bortleVisibility(fixed('m22', 6.0, { nakedEye: true, telescope: true }), filter);
  assert.deepEqual([scopeOnly.status, scopeOnly.nakedEye, scopeOnly.telescope], ['visible', false, true]);
  // A naked-eye-only object can't be rescued by the telescope limit.
  assert.equal(bortleVisibility(fixed('star', 6.0, { nakedEye: true, type: 'star' }), filter).status, 'too-faint');
  // An object marked for neither mode never passes.
  assert.equal(bortleVisibility(fixed('none', 1.0), filter).status, 'too-faint');
});

test('off, or on without a class, hides nothing; the Moon and planets are never removed', () => {
  const entries = [body('moon', -12), body('neptune', 7.9), fixed('faint', 14, { telescope: true }), fixed('dc', null, { nakedEye: true })];
  for (const filter of [bortleFilterState({ bortleEnabled: false, bortleClass: 9 }), bortleFilterState({ bortleEnabled: true, bortleClass: null }), bortleFilterState(null)]) {
    const result = applyBortleFilter(entries, filter);
    assert.deepEqual(result.shown, entries);
    assert.deepEqual(result.hidden, []);
  }
  assert.deepEqual(bortleFilterState({ bortleEnabled: true, bortleClass: null }), { enabled: true, bortleClass: null, active: false, needsClass: true });
  const strict = applyBortleFilter(entries, on(9));
  assert.deepEqual(strict.shown.map((entry) => entry.id), ['moon', 'neptune', 'dc']);
  assert.deepEqual(strict.hidden.map((entry) => entry.id), ['faint']);
  assert.equal(bortleVisibility(body('neptune', 7.9), on(9)).status, 'always');
});

test('an unknown magnitude is kept as unassessed, never guessed', () => {
  const result = bortleVisibility(fixed('double-cluster', null, { nakedEye: true, telescope: true, type: 'cluster' }), on(9));
  assert.equal(result.status, 'unassessed');
  assert.deepEqual(applyBortleFilter([fixed('x', null)], on(1)).hidden, []);
});

test('filtering is deterministic, keeps order, and never changes its input', () => {
  const entries = Object.freeze([fixed('a', 9, { telescope: true }), fixed('b', 3, { nakedEye: true }), fixed('c', 11, { telescope: true })].map(Object.freeze));
  const first = applyBortleFilter(entries, on(6));
  const second = applyBortleFilter(entries, on(6));
  assert.deepEqual(first, second);
  assert.deepEqual(first.shown.map((entry) => entry.id), ['a', 'b']);
  assert.deepEqual(first.hidden.map((entry) => entry.id), ['c']);
});

test('the filter settings persist through the settings layer and keep every other setting', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ nightMode: true, wakeLockEnabled: true, futureThing: 'kept', bortleEnabled: false, bortleClass: null }) });
  updateSettings(storage, { bortleEnabled: true });
  const { settings } = updateSettings(storage, { bortleClass: 7 });
  assert.deepEqual(bortleFilterState(settings), { enabled: true, bortleClass: 7, active: true, needsClass: false });
  const saved = JSON.parse(storage.data.get(SETTINGS_KEY));
  assert.equal(saved.nightMode, true);
  assert.equal(saved.wakeLockEnabled, true);
  assert.equal(saved.futureThing, 'kept');
  assert.deepEqual(bortleFilterState(loadSettings(storage).settings), bortleFilterState(settings));
  assert.throws(() => updateSettings(storage, { bortleClass: 10 }), TypeError);
  assert.throws(() => updateSettings(storage, { bortleClass: '5' }), TypeError);
  // A corrupt saved class falls back to the default (no class), which hides nothing.
  const corrupt = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ bortleEnabled: true, bortleClass: 42 }) });
  assert.equal(bortleFilterState(loadSettings(corrupt).settings).active, false);
});
