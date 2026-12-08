import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOON_INTERFERENCE,
  angularSeparation,
  deprioritizeWashedOut,
  moonInterference,
} from '../js/moon-interference.js';

const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

// A Moon on the celestial equator at RA 0h; targets are placed by separation along the equator
// (1 hour of RA = 15° there), so the expected separation is exact.
const moon = (changes = {}) => ({ phaseFraction: 0.9, altitude: 40, raHours: 0, decDeg: 0, ...changes });
const target = (separationDeg, changes = {}) => ({ isMoon: false, altitude: 30, raHours: separationDeg / 15, decDeg: 0, ...changes });

test('the approved trigger values', () => {
  assert.deepEqual({ ...MOON_INTERFERENCE }, { minIlluminationFraction: 0.6, maxSeparationDegrees: 30 });
});

test('angular separation: known values, symmetry, and the 0° to 180° range', () => {
  near(angularSeparation(0, 0, 0, 0), 0);
  near(angularSeparation(0, 0, 6, 0), 90);
  near(angularSeparation(0, 0, 12, 0), 180);
  near(angularSeparation(0, 90, 7, -90), 180);
  near(angularSeparation(3, 89, 15, 89), 2, 1e-9); // across the pole: 1° + 1°
  near(angularSeparation(1, 20, 5, -10), angularSeparation(5, -10, 1, 20));
  // Vega to Altair, from catalog J2000 values; the published separation is about 34.2°.
  near(angularSeparation(18.615649, 38.78369, 19.846389, 8.86832), 34.2, 0.1);
  assert.throws(() => angularSeparation(0, 0, Number.NaN, 0), TypeError);
  assert.throws(() => angularSeparation(0, 0, '1', 0), TypeError);
});

test('right ascension wraps around 0h/24h', () => {
  near(angularSeparation(23.9, 0, 0.1, 0), 3);
  near(angularSeparation(0.1, 0, 23.9, 0), 3);
  near(angularSeparation(23.999, 10, 0, 10), angularSeparation(0, 10, 0.001, 10));
});

test('stable near 0° and 180°: the clamped cosine never gives NaN', () => {
  const tiny = angularSeparation(5.123456789, 45.987654321, 5.123456789, 45.987654321);
  assert.ok(Number.isFinite(tiny) && tiny >= 0 && tiny < 1e-6, String(tiny));
  const opposite = angularSeparation(0, 37, 12, -37);
  assert.ok(Number.isFinite(opposite) && opposite <= 180 && opposite > 179.999999, String(opposite));
  for (let index = 0; index < 2000; index += 1) {
    const ra = (index * 0.0123) % 24;
    const dec = ((index * 7.31) % 180) - 90;
    const value = angularSeparation(ra, dec, ra, dec);
    assert.ok(value >= 0 && value <= 180 && !Number.isNaN(value));
  }
});

test('strict boundaries: exactly 60% or exactly 30° does not trigger', () => {
  assert.equal(moonInterference(moon({ phaseFraction: 0.6 }), target(10)).applies, false);
  assert.equal(moonInterference(moon({ phaseFraction: 0.6 }), target(10)).reason, 'moon-dim');
  assert.equal(moonInterference(moon({ phaseFraction: 0.6000001 }), target(10)).applies, true);
  const at30 = moonInterference(moon(), target(30));
  near(at30.separation, 30, 1e-9);
  // 30° to floating-point precision may land a hair either side; a hair inside triggers.
  assert.equal(moonInterference(moon(), target(30.000001)).applies, false);
  assert.equal(moonInterference(moon(), target(30.000001)).reason, 'far');
  assert.equal(moonInterference(moon(), target(29.999999)).applies, true);
  assert.equal(moonInterference(moon(), { isMoon: false, altitude: 30, raHours: 2, decDeg: 0 }).applies, false, 'exactly 2 h = 30.0° apart');
  // Exact geometric separations come out exact, not 29.99999999999999.
  assert.equal(angularSeparation(0, 0, 2, 0), 30);
  assert.equal(angularSeparation(0, 10, 0, 40), 30);
  assert.equal(moonInterference(moon({ decDeg: 10 }), { isMoon: false, altitude: 30, raHours: 0, decDeg: 40 }).reason, 'far');
});

test('both the Moon and the target must be above the horizon (strictly)', () => {
  assert.equal(moonInterference(moon({ altitude: 0 }), target(5)).reason, 'moon-down');
  assert.equal(moonInterference(moon({ altitude: 0.01 }), target(5)).applies, true);
  assert.equal(moonInterference(moon(), target(5, { altitude: 0 })).reason, 'target-down');
  assert.equal(moonInterference(moon(), target(5, { altitude: -3 })).applies, false);
  const close = moonInterference(moon(), target(5));
  assert.equal(close.applies, true);
  assert.equal(close.reason, 'close');
  near(close.separation, 5);
});

test('no warning for the Moon itself, and none when values are missing', () => {
  assert.deepEqual(moonInterference(moon(), { isMoon: true, altitude: 40, raHours: 0, decDeg: 0 }), { applies: false, separation: null, reason: 'moon-itself' });
  assert.equal(moonInterference(null, target(5)).reason, 'unknown');
  assert.equal(moonInterference(moon({ phaseFraction: null }), target(5)).reason, 'unknown');
  assert.equal(moonInterference(moon(), target(5, { raHours: undefined })).applies, false);
});

test('deprioritising moves washed-out deep-sky objects last without hiding or re-sorting anything else', () => {
  const entry = (id, catalogType, applies, kind = 'fixed') => ({ id, kind, catalogType, moon: { applies } });
  const sorted = Object.freeze([
    entry('m31', 'galaxy', true),
    entry('vega', 'star', true),
    entry('m13', 'cluster', false),
    entry('m42', 'nebula', true),
    entry('orion', 'constellation', true),
    entry('jupiter', undefined, true, 'body'),
    entry('m57', 'nebula', false),
  ]);
  const result = deprioritizeWashedOut(sorted);
  assert.deepEqual(result.map((item) => item.id), ['vega', 'm13', 'orion', 'jupiter', 'm57', 'm31', 'm42']);
  assert.equal(result.length, sorted.length, 'nothing is hidden');
  assert.deepEqual(sorted.map((item) => item.id), ['m31', 'vega', 'm13', 'm42', 'orion', 'jupiter', 'm57'], 'input untouched');
  const none = sorted.map((item) => ({ ...item, moon: { applies: false } }));
  assert.deepEqual(deprioritizeWashedOut(none).map((item) => item.id), none.map((item) => item.id), 'no Moon, no change');
});
