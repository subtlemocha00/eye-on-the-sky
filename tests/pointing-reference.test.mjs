import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, SITES, at } from './astro-fixtures.mjs';
import { memoryStorage } from './helpers.mjs';
import { bodyPosition, createObserver } from '../js/astro-core.js';
import {
  captureObjectReference,
  createReferenceStore,
  isValidReference,
  northReference,
} from '../js/pointing-reference.js';
import { pointingGuidance } from '../js/pointing.js';
import { guidanceReference } from '../js/object-view.js';
import { referenceCandidates } from '../js/pointing-view.js';
import { skySnapshot } from '../js/sky.js';

let engine;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
});
afterEach(() => {
  globalThis.Astronomy = engine;
  delete globalThis.localStorage;
  delete globalThis.sessionStorage;
});

// Greenwich, 2026-12-22 21:00Z: Moon AZ 131.6 ALT 58.4, Saturn 225.5/30.2, Jupiter 71.6/2.8,
// Mercury below the horizon.
const CONFIRMED_AT = at('2026-12-22T21:00:00Z');
const greenwich = () => createObserver(SITES.greenwich);

test('confirming an object stores its AZ/ALT at the exact confirmation instant', () => {
  const observer = greenwich();
  const result = captureObjectReference('Saturn', observer, CONFIRMED_AT);
  assert.equal(result.ok, true);
  const expected = bodyPosition('Saturn', CONFIRMED_AT, observer);
  assert.deepEqual(result.reference, {
    mode: 'object',
    id: 'saturn',
    kind: 'body',
    body: 'Saturn',
    azimuth: expected.azimuth,
    altitude: expected.altitude,
    capturedAtMs: CONFIRMED_AT.getTime(),
  });
  assert.ok(Math.abs(result.reference.azimuth - 225.47) < 0.05);
  assert.ok(Object.isFrozen(result.reference));
});

test('an object below the horizon at the confirmation instant cannot become the reference', () => {
  const result = captureObjectReference('Mercury', greenwich(), CONFIRMED_AT);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'below-horizon');
  assert.ok(result.altitude < 0);

  const store = createReferenceStore();
  assert.equal(store.confirmObject('Mercury', greenwich(), CONFIRMED_AT).ok, false);
  assert.equal(store.get(), null);
});

test('the Sun and unknown bodies can never be a reference', () => {
  const store = createReferenceStore();
  for (const body of ['Sun', 'Earth', 'Vega', '', null]) {
    assert.throws(() => store.confirmObject(body, greenwich(), CONFIRMED_AT), TypeError);
  }
  assert.equal(store.get(), null);
});

test('scrubbing recalculates the target but never the stored mechanical reference', () => {
  const observer = greenwich();
  const store = createReferenceStore();
  store.confirmObject('Saturn', observer, CONFIRMED_AT);
  const stored = { ...store.get() };

  const range = { observer, rangeStart: CONFIRMED_AT, rangeEnd: new Date(CONFIRMED_AT.getTime() + 12 * HOUR_MS) };
  const deltas = [];
  for (const hours of [0, 1, 2, 3]) {
    const selected = new Date(CONFIRMED_AT.getTime() + hours * HOUR_MS);
    const jupiter = skySnapshot({ ...range, selected }).find((entry) => entry.body === 'Jupiter');
    const guidance = pointingGuidance({ reference: guidanceReference(store.get()), target: jupiter });
    deltas.push(guidance.status === 'ok' ? guidance.deltaAz : null);
    // The reference is exactly what was captured, although Saturn itself has moved on.
    assert.deepEqual({ ...store.get() }, stored);
    const saturnNow = bodyPosition('Saturn', selected, observer);
    if (hours > 0) assert.ok(Math.abs(saturnNow.azimuth - stored.azimuth) > 5, 'Saturn drifts in the sky');
    // Each delta is measured from the stored numbers, not from Saturn's position at that time.
    if (guidance.status === 'ok') {
      assert.equal(guidance.deltaAz, ((jupiter.azimuth - stored.azimuth + 540) % 360) - 180);
      assert.equal(guidance.deltaAlt, jupiter.altitude - stored.altitude);
    }
  }
  assert.equal(new Set(deltas).size, deltas.length, 'the target direction changes with the selected time');
});

test('rebasing captures the new target at the actual confirmation instant', () => {
  const observer = greenwich();
  const store = createReferenceStore();
  store.confirmObject('Saturn', observer, CONFIRMED_AT);
  const later = at('2026-12-22T22:30:00Z');
  const result = store.confirmObject('Jupiter', observer, later);
  assert.equal(result.ok, true);
  const jupiter = bodyPosition('Jupiter', later, observer);
  assert.deepEqual(store.get(), {
    mode: 'object', id: 'jupiter', kind: 'body', body: 'Jupiter', azimuth: jupiter.azimuth, altitude: jupiter.altitude, capturedAtMs: later.getTime(),
  });
});

test('a failed confirmation leaves the previous reference in place', () => {
  const observer = greenwich();
  const store = createReferenceStore();
  store.confirmObject('Moon', observer, CONFIRMED_AT);
  const before = store.get();
  assert.equal(store.confirmObject('Mercury', observer, CONFIRMED_AT).ok, false);
  assert.equal(store.get(), before);
});

test('True North, clearing, and change notices', () => {
  const store = createReferenceStore();
  const heard = [];
  store.subscribe((reference, reason) => heard.push([reference?.mode ?? null, reason]));
  store.clear('cleared');
  assert.deepEqual(heard, [], 'clearing nothing is silent');
  store.useNorth(CONFIRMED_AT);
  assert.deepEqual(store.get(), { mode: 'north', confirmedAtMs: CONFIRMED_AT.getTime() });
  store.confirmObject('Moon', greenwich(), CONFIRMED_AT);
  store.clear('location-changed');
  assert.equal(store.get(), null);
  assert.deepEqual(heard, [['north', 'north'], ['object', 'object'], [null, 'location-changed']]);
  assert.deepEqual(northReference(CONFIRMED_AT), { mode: 'north', confirmedAtMs: CONFIRMED_AT.getTime() });
});

test('a new store (as after a full reload) has no reference', () => {
  assert.equal(createReferenceStore().get(), null);
});

test('malformed references are rejected and never drive guidance', () => {
  assert.equal(isValidReference(null), false);
  assert.equal(isValidReference({ mode: 'object', body: 'Moon', azimuth: 360, altitude: 10, capturedAtMs: 1 }), false);
  assert.equal(isValidReference({ mode: 'object', body: 'Moon', azimuth: 10, altitude: 0, capturedAtMs: 1 }), false);
  assert.equal(isValidReference({ mode: 'object', body: 'Moon', azimuth: 10, altitude: Number.NaN, capturedAtMs: 1 }), false);
  assert.equal(isValidReference({ mode: 'object', body: 'Moon', azimuth: 10, altitude: 10 }), false);
  assert.equal(isValidReference({ mode: 'compass' }), false);
  assert.equal(isValidReference({ mode: 'north', confirmedAtMs: 5 }), true);
  assert.equal(guidanceReference(null), null);
  // Without a reference only the relative directions are off; the position is still there.
  const guidance = pointingGuidance({ reference: guidanceReference(null), target: { name: 'Moon', azimuth: 131.6, altitude: 58.4 } });
  assert.deepEqual(guidance, { status: 'no-reference' });
});

test('the reference is never written to any storage', async () => {
  const local = memoryStorage();
  const session = memoryStorage();
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  const store = createReferenceStore();
  store.useNorth(CONFIRMED_AT);
  store.confirmObject('Moon', greenwich(), CONFIRMED_AT);
  store.confirmObject('Saturn', greenwich(), CONFIRMED_AT);
  store.clear('cleared');
  assert.equal(local.writes, 0);
  assert.equal(session.writes, 0);
  for (const file of ['pointing-reference.js', 'pointing.js', 'pointing-view.js', 'object-view.js', 'observing-ui.js']) {
    const source = await readFile(new URL(`../js/${file}`, import.meta.url), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|storage\.js|writeRecord/, file);
  }
});

test('without the catalog, reference candidates are the bright Moon and planets up at the actual instant', () => {
  const candidates = referenceCandidates(greenwich(), CONFIRMED_AT);
  // P5: Uranus and Neptune are too faint to pick out by eye (magnitude > 4.0), so they are no
  // longer offered; Jupiter at 2.8° is offered but marked low and ranked after the others.
  assert.deepEqual(candidates.map((candidate) => candidate.name), ['Moon', 'Saturn', 'Jupiter']);
  assert.deepEqual(candidates.map((candidate) => candidate.marginal), [false, false, true]);
  assert.ok(candidates.every((candidate) => candidate.altitude > 0));
  // At 6 PM Jupiter has not risen, so it cannot be offered for centring then.
  const early = referenceCandidates(greenwich(), at('2026-12-22T18:00:00Z')).map((candidate) => candidate.name);
  assert.equal(early.includes('Jupiter'), false);
  // Listing candidates never activates one.
  const store = createReferenceStore();
  referenceCandidates(greenwich(), CONFIRMED_AT);
  assert.equal(store.get(), null);
});
