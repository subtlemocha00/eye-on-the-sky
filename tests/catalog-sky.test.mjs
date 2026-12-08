// P5 integration: catalog objects in the sky snapshot, Moon interference on real positions,
// Alignment Targets, and object references to catalog stars.
import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, SITES, at } from './astro-fixtures.mjs';
import { createObserver } from '../js/astro-core.js';
import { validateCatalog } from '../js/catalog.js';
import { fixedObjectPosition } from '../js/fixed-objects.js';
import { angularSeparation, deprioritizeWashedOut } from '../js/moon-interference.js';
import { applyBortleFilter, bortleFilterState } from '../js/bortle.js';
import { SKY_CATEGORIES, findSkyEntry, groupSkyEntries, skySnapshot } from '../js/sky.js';
import {
  ALIGNMENT_MAX_MAGNITUDE,
  MARGINAL_ALTITUDE_DEG,
  MAX_ALIGNMENT_TARGETS,
  referenceCandidates,
} from '../js/pointing-view.js';
import { captureObjectReference, createReferenceStore, isValidReference } from '../js/pointing-reference.js';
import { pointingGuidance } from '../js/pointing.js';
import { bortleText, guidanceReference, illuminationText, moonText } from '../js/object-view.js';

let engine;
let catalog;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
  catalog = validateCatalog(JSON.parse(await readFile(new URL('../catalog.json', import.meta.url), 'utf8'))).objects;
});
afterEach(() => {
  globalThis.Astronomy = engine;
});

// Greenwich, 2026-12-22 21:00Z: a 98%-lit Moon at 58° altitude in Taurus.
const SELECTED = at('2026-12-22T21:00:00Z');
const greenwich = () => createObserver(SITES.greenwich);
const contextAt = (selected = SELECTED, site = 'greenwich') => ({
  observer: createObserver(SITES[site]),
  selected,
  rangeStart: selected,
  rangeEnd: new Date(selected.getTime() + 12 * HOUR_MS),
  catalog,
});
const object = (id) => catalog.find((item) => item.id === id);

// ---------------------------------------------------------------- the sky snapshot

test('the snapshot lists the Moon and planets first, then every catalog object by stable id', () => {
  const snapshot = skySnapshot(contextAt());
  assert.deepEqual(snapshot.slice(0, 8).map((entry) => entry.kind), Array(8).fill('body'));
  assert.deepEqual(snapshot.slice(8).map((entry) => entry.id), catalog.map((item) => item.id));
  assert.equal(snapshot.some((entry) => /^sun$/i.test(entry.id) || /^star\d$/i.test(entry.id)), false);
  const m42 = findSkyEntry(snapshot, 'm42');
  assert.equal(m42.kind, 'fixed');
  assert.equal(m42.body, null);
  assert.equal(m42.type, 'Nebula');
  assert.equal(m42.object, object('m42'));
  assert.equal(m42.magnitude, 4.0);
  assert.equal(findSkyEntry(snapshot, 'orion').type, 'Constellation guide star');
  assert.equal(findSkyEntry(snapshot, 'nonsense'), null);
  // Positions are the fixed-objects module's values for that instant.
  const direct = fixedObjectPosition(object('m42'), SELECTED, greenwich());
  assert.equal(m42.azimuth, direct.azimuth);
  assert.equal(m42.altitude, direct.altitude);
});

test('without a catalog the snapshot is exactly the Moon and planets (P3 behaviour)', () => {
  const { catalog: _unused, ...context } = contextAt();
  const snapshot = skySnapshot(context);
  assert.equal(snapshot.length, 8);
  assert.ok(snapshot.every((entry) => entry.kind === 'body'));
});

test('categories separate deep-sky objects, stars, and constellation guide stars', () => {
  const snapshot = skySnapshot(contextAt());
  const count = (name) => snapshot.filter(SKY_CATEGORIES[name]).length;
  assert.equal(count('planets'), 8);
  assert.equal(count('deepSky'), 15);
  assert.equal(count('stars'), 20);
  assert.equal(count('constellations'), 8);
});

test('Moon interference uses both bodies’ positions of date at the same instant', () => {
  const snapshot = skySnapshot(contextAt());
  const moon = findSkyEntry(snapshot, 'moon');
  assert.ok(moon.phaseFraction > 0.6 && moon.altitude > 0);
  assert.equal(illuminationText(moon.phaseFraction), '98%');
  for (const entry of snapshot) {
    if (entry.id === 'moon') {
      assert.equal(entry.moon.reason, 'moon-itself');
      continue;
    }
    assert.equal(entry.moon.separation, angularSeparation(moon.raHours, moon.decDeg, entry.raHours, entry.decDeg), entry.id);
    const expected = entry.altitude > 0 && entry.moon.separation < 30;
    assert.equal(entry.moon.applies, expected, entry.id);
  }
  const m45 = findSkyEntry(snapshot, 'm45');
  assert.equal(m45.moon.applies, true);
  assert.match(moonText(m45, moon, 'now'), /^Moon may wash this out: it’s 98% lit and only 14\.\d° away now\. Faint, spread-out objects/);
  const orion = findSkyEntry(snapshot, 'orion');
  assert.equal(orion.moon.reason, 'far', 'Alnilam is just over 30° away');
  assert.equal(moonText(moon, moon, 'now'), '98% lit now.');
});

test('washed-out deep-sky objects sort last but stay listed; other groups keep their order', () => {
  const snapshot = skySnapshot(contextAt());
  const deepSky = groupSkyEntries(snapshot.filter(SKY_CATEGORIES.deepSky), 'magnitude').up;
  const result = deprioritizeWashedOut(deepSky);
  assert.equal(result.length, deepSky.length);
  assert.equal(result.at(-1).id, 'm45', 'the Pleiades are brightest but next to the Moon');
  assert.deepEqual(result.slice(0, -1).map((entry) => entry.id), deepSky.filter((entry) => entry.id !== 'm45').map((entry) => entry.id));
  const stars = groupSkyEntries(snapshot.filter(SKY_CATEGORIES.stars), 'magnitude').up;
  assert.deepEqual(deprioritizeWashedOut(stars), stars, 'bright stars are warned about but not moved');
});

test('the Bortle filter on real entries: planets stay, faint deep-sky objects go, unassessed stays', () => {
  const snapshot = skySnapshot(contextAt());
  const { shown, hidden } = applyBortleFilter(snapshot, bortleFilterState({ bortleEnabled: true, bortleClass: 9 }));
  assert.ok(['moon', 'mercury', 'neptune', 'uranus'].every((id) => shown.some((entry) => entry.id === id)));
  // Class 9: naked eye 4.0, telescope 8.5. M57 (8.8, telescope) is hidden; M27 (7.5) stays.
  assert.ok(hidden.some((entry) => entry.id === 'm57'));
  assert.ok(shown.some((entry) => entry.id === 'm27'));
  assert.ok(shown.some((entry) => entry.id === 'double-cluster'));
  assert.ok(hidden.every((entry) => entry.kind === 'fixed'));
  const filter = bortleFilterState({ bortleEnabled: true, bortleClass: 9 });
  assert.match(bortleText(findSkyEntry(snapshot, 'double-cluster'), filter), /^Visibility unassessed/);
  assert.match(bortleText(findSkyEntry(snapshot, 'm57'), filter), /^Probably too faint for a Bortle 9 sky \(limits: magnitude 4\.0 by eye, 8\.5/);
  assert.match(bortleText(findSkyEntry(snapshot, 'jupiter'), filter), /^Always listed/);
  assert.match(bortleText(findSkyEntry(snapshot, 'm27'), bortleFilterState({ bortleEnabled: false, bortleClass: 9 })), /filter is off/);
  assert.match(bortleText(findSkyEntry(snapshot, 'm27'), bortleFilterState({ bortleEnabled: true, bortleClass: null })), /Choose your Bortle class/);
});

// ---------------------------------------------------------------- Alignment Targets

test('alignment targets: bright Moon, planets, and naked-eye stars above the horizon, never deep-sky or guide stars', () => {
  const candidates = referenceCandidates(greenwich(), SELECTED, catalog);
  assert.ok(candidates.length > 0 && candidates.length <= MAX_ALIGNMENT_TARGETS);
  for (const candidate of candidates) {
    assert.ok(candidate.altitude > 0, candidate.id);
    assert.ok(candidate.magnitude <= ALIGNMENT_MAX_MAGNITUDE, candidate.id);
    assert.notEqual(candidate.id, 'sun');
    if (candidate.kind === 'fixed') {
      assert.equal(candidate.target.type, 'star', candidate.id);
      assert.equal(candidate.target.nakedEye, true, candidate.id);
    }
    assert.equal(candidate.marginal, candidate.altitude < MARGINAL_ALTITUDE_DEG);
  }
  assert.deepEqual(candidates.map((candidate) => candidate.id),
    ['moon', 'capella', 'rigel', 'procyon', 'betelgeuse', 'saturn', 'aldebaran', 'pollux']);
});

test('alignment ranking: brightest first among well-placed targets, low ones after, highest first', () => {
  // At 18:00 several targets are low; the list is long enough to include them.
  const all = referenceCandidates(greenwich(), at('2026-12-22T23:30:00Z'), catalog);
  const firstLow = all.findIndex((candidate) => candidate.marginal);
  const good = firstLow === -1 ? all : all.slice(0, firstLow);
  const low = firstLow === -1 ? [] : all.slice(firstLow);
  assert.ok(low.every((candidate) => candidate.marginal));
  for (let index = 1; index < good.length; index += 1) assert.ok(good[index - 1].magnitude <= good[index].magnitude);
  for (let index = 1; index < low.length; index += 1) assert.ok(low[index - 1].altitude >= low[index].altitude);
  // Deterministic: the same sky gives the same list.
  assert.deepEqual(referenceCandidates(greenwich(), SELECTED, catalog), referenceCandidates(greenwich(), SELECTED, catalog));
});

test('a marginal (low) target is offered and marked', () => {
  // Greenwich 2026-12-22 21:00Z: Jupiter is 2.8° up; with no catalog it is the third target.
  const candidates = referenceCandidates(greenwich(), SELECTED);
  const jupiter = candidates.find((candidate) => candidate.id === 'jupiter');
  assert.equal(jupiter.marginal, true);
  assert.ok(jupiter.altitude > 0 && jupiter.altitude < MARGINAL_ALTITUDE_DEG);
});

// ---------------------------------------------------------------- references to catalog stars

test('confirming a catalog star stores its stable id and AZ/ALT at the confirmation instant', () => {
  const observer = greenwich();
  const capella = object('capella');
  const result = captureObjectReference(capella, observer, SELECTED);
  assert.equal(result.ok, true);
  const position = fixedObjectPosition(capella, SELECTED, observer);
  assert.deepEqual(result.reference, {
    mode: 'object', id: 'capella', kind: 'fixed', body: 'Capella',
    azimuth: position.azimuth, altitude: position.altitude, capturedAtMs: SELECTED.getTime(),
  });
  assert.ok(isValidReference(result.reference));
  assert.ok(Object.isFrozen(result.reference));
  assert.equal(JSON.stringify(result.reference).includes('Star'), false, 'never a slot name');
});

test('the stored star reference stays fixed while other slot calculations run', () => {
  const observer = greenwich();
  const store = createReferenceStore();
  store.confirmObject(object('capella'), observer, SELECTED);
  const stored = { ...store.get() };
  // A full catalog snapshot reuses the engine slot many times; the reference is plain numbers.
  for (const hours of [0, 2, 4]) {
    const selected = new Date(SELECTED.getTime() + hours * HOUR_MS);
    const snapshot = skySnapshot(contextAt(selected));
    assert.deepEqual({ ...store.get() }, stored);
    const m31 = findSkyEntry(snapshot, 'm31');
    const guidance = pointingGuidance({ reference: guidanceReference(store.get()), target: m31 });
    if (guidance.status === 'ok') {
      assert.equal(guidance.deltaAz, ((m31.azimuth - stored.azimuth + 540) % 360) - 180);
      assert.equal(guidance.deltaAlt, m31.altitude - stored.altitude);
    }
  }
});

test('rebasing: hop from a planet to a deep-sky object, then use it as the new reference', () => {
  const observer = greenwich();
  const store = createReferenceStore();
  assert.equal(store.confirmObject('Saturn', observer, SELECTED).ok, true);
  const later = at('2026-12-22T21:20:00Z');
  const result = store.confirmObject(object('m31'), observer, later);
  assert.equal(result.ok, true);
  const m31 = fixedObjectPosition(object('m31'), later, observer);
  assert.deepEqual(store.get(), {
    mode: 'object', id: 'm31', kind: 'fixed', body: 'Andromeda Galaxy (M31)',
    azimuth: m31.azimuth, altitude: m31.altitude, capturedAtMs: later.getTime(),
  });
});

test('a catalog object below the horizon, or a look-alike object, cannot become the reference', () => {
  const store = createReferenceStore();
  const result = store.confirmObject(object('canopus'), greenwich(), SELECTED);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'below-horizon');
  assert.equal(store.get(), null);
  assert.throws(() => store.confirmObject({ ...object('vega') }, greenwich(), SELECTED), TypeError);
  assert.throws(() => store.confirmObject('vega', greenwich(), SELECTED), TypeError);
  assert.equal(isValidReference({ mode: 'object', id: 'vega', kind: 'slot', body: 'Vega', azimuth: 10, altitude: 10, capturedAtMs: 1 }), false);
  assert.equal(isValidReference({ mode: 'object', body: 'Vega', azimuth: 10, altitude: 10, capturedAtMs: 1 }), false, 'an id is required');
});
