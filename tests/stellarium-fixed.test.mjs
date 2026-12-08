// P5 release gate: catalog stars, deep-sky objects, and a constellation guide star must match
// independent Stellarium reference values within 0.5°, azimuth and altitude asserted
// separately. stellarium-fixed-reference.json came from Stellarium itself (eots-p5.ssc),
// not from this code. The P2 fixtures in stellarium-reference.json are a separate gate.

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { createObserver } from '../js/astro-core.js';
import { validateCatalog } from '../js/catalog.js';
import { fixedObjectPosition } from '../js/fixed-objects.js';

const reference = JSON.parse(await readFile(new URL('./stellarium-fixed-reference.json', import.meta.url), 'utf8'));
const catalog = validateCatalog(JSON.parse(await readFile(new URL('../catalog.json', import.meta.url), 'utf8'))).objects;
const TOLERANCE = 0.5;
const azimuthGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

before(async () => {
  await loadAstronomyEngine();
});

test('the reference covers stars, deep-sky objects, and a guide star in both hemispheres', () => {
  assert.equal(reference.toleranceDegrees, TOLERANCE);
  const types = (sign) => new Set(reference.comparisons.filter((c) => Math.sign(c.observer.latitude) === sign).map((c) => c.type));
  for (const sign of [1, -1]) {
    for (const type of ['star', 'constellation', 'nebula', 'cluster']) {
      if (type === 'nebula' && sign === 1) continue;
      assert.ok(types(sign).has(type), `${type} at latitude sign ${sign}`);
    }
  }
  assert.ok(reference.comparisons.some((c) => c.type === 'galaxy'));
  assert.ok(reference.comparisons.length >= 15);
  for (const c of reference.comparisons) {
    assert.equal(c.stellariumInstant, c.instant, `${c.fixture} ${c.id}: Stellarium used the same instant`);
    assert.ok(c.stellarium.altitude > 25, `${c.fixture} ${c.id} is comfortably above the horizon`);
    assert.ok(catalog.some((object) => object.id === c.id), `${c.id} is a catalog id`);
  }
});

for (const c of reference.comparisons) {
  test(`${c.fixture} ${c.id} (${c.stellariumName}) at ${c.instant} matches Stellarium within ${TOLERANCE}°`, () => {
    const object = catalog.find((item) => item.id === c.id);
    const position = fixedObjectPosition(object, new Date(c.instant), createObserver(c.observer));
    const azimuthError = azimuthGap(position.azimuth, c.stellarium.azimuth);
    const altitudeError = Math.abs(position.altitude - c.stellarium.altitude);
    assert.ok(azimuthError <= TOLERANCE, `azimuth off by ${azimuthError}°`);
    assert.ok(altitudeError <= TOLERANCE, `altitude off by ${altitudeError}°`);
    assert.ok(Math.abs(position.azimuth - c.astronomyEngine.azimuth) < 1e-9);
    assert.ok(Math.abs(position.altitude - c.astronomyEngine.altitude) < 1e-9);
    assert.ok(Math.abs(azimuthError - c.absoluteDifference.azimuth) < 1e-4);
    assert.ok(Math.abs(altitudeError - c.absoluteDifference.altitude) < 1e-4);
  });
}
