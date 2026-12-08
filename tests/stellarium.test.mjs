// Release gate: Moon, Jupiter, and Saturn azimuth/altitude must match independent
// Stellarium reference values within 0.5°, each axis asserted on its own. The reference
// values in stellarium-reference.json came from Stellarium itself, not from this code.

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { bodyPosition, createObserver } from '../js/astro-core.js';

const reference = JSON.parse(await readFile(new URL('./stellarium-reference.json', import.meta.url), 'utf8'));
const TOLERANCE = 0.5;
const azimuthGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

before(async () => {
  await loadAstronomyEngine();
});

test('the reference covers Moon, Jupiter, and Saturn in both hemispheres at the documented tolerance', () => {
  assert.equal(reference.toleranceDegrees, TOLERANCE);
  const seen = (sign) => new Set(reference.comparisons.filter((c) => Math.sign(c.observer.latitude) === sign).map((c) => c.body));
  assert.deepEqual([...seen(1)].sort(), ['Jupiter', 'Moon', 'Saturn']);
  assert.deepEqual([...seen(-1)].sort(), ['Jupiter', 'Moon', 'Saturn']);
  for (const c of reference.comparisons) {
    assert.equal(c.stellariumInstant, c.instant, `${c.fixture} ${c.body}: Stellarium used the same instant`);
    assert.ok(c.stellarium.altitude > 25, `${c.fixture} ${c.body} is comfortably above the horizon`);
  }
});

for (const c of reference.comparisons) {
  test(`${c.fixture} ${c.body} at ${c.instant} matches Stellarium within ${TOLERANCE}° (azimuth and altitude separately)`, () => {
    const position = bodyPosition(c.body, new Date(c.instant), createObserver(c.observer));
    const azimuthError = azimuthGap(position.azimuth, c.stellarium.azimuth);
    const altitudeError = Math.abs(position.altitude - c.stellarium.altitude);
    assert.ok(azimuthError <= TOLERANCE, `azimuth off by ${azimuthError}°`);
    assert.ok(altitudeError <= TOLERANCE, `altitude off by ${altitudeError}°`);
    // The recorded calculated values and differences still describe this code's output.
    assert.ok(Math.abs(position.azimuth - c.astronomyEngine.azimuth) < 1e-9);
    assert.ok(Math.abs(position.altitude - c.astronomyEngine.altitude) < 1e-9);
    assert.ok(Math.abs(azimuthError - c.absoluteDifference.azimuth) < 1e-4);
    assert.ok(Math.abs(altitudeError - c.absoluteDifference.altitude) < 1e-4);
  });
}
