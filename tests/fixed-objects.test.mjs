import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, SITES, at } from './astro-fixtures.mjs';
import { createObserver } from '../js/astro-core.js';
import { validateCatalog } from '../js/catalog.js';
import {
  FALLBACK_DISTANCE_LY,
  STAR_SLOT,
  fixedObjectPosition,
  fixedObjectSky,
  fixedObjectsSky,
} from '../js/fixed-objects.js';

let engine;
let catalog;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
  catalog = validateCatalog(JSON.parse(await readFile(new URL('../catalog.json', import.meta.url), 'utf8'))).objects;
});
afterEach(() => {
  globalThis.Astronomy = engine;
});

const byId = (id) => catalog.find((object) => object.id === id);
const SELECTED = at('2026-12-22T21:00:00Z');
const contextAt = (site, selected = SELECTED) => ({
  observer: createObserver(SITES[site]),
  selected,
  rangeStart: selected,
  rangeEnd: new Date(selected.getTime() + 12 * HOUR_MS),
});

// Records every call the app makes into the engine, in order, without changing any result.
function recordingEngine() {
  const calls = [];
  globalThis.Astronomy = new Proxy(engine, {
    get(target, name) {
      const value = target[name];
      if (typeof value !== 'function' || !['DefineStar', 'Equator', 'Horizon', 'SearchRiseSet', 'SearchHourAngle'].includes(name)) return value;
      return (...args) => {
        calls.push({ name, args });
        return value.apply(target, args);
      };
    },
  });
  return calls;
}

test('a position is the engine’s own result for the catalog J2000 coordinates', () => {
  const observer = createObserver(SITES.greenwich);
  const sirius = byId('sirius');
  const position = fixedObjectPosition(sirius, SELECTED, observer);

  engine.DefineStar('Star2', sirius.raHours, sirius.decDeg, sirius.distanceLightYears);
  const eq = engine.Equator('Star2', SELECTED, observer, true, true);
  const hor = engine.Horizon(SELECTED, observer, eq.ra, eq.dec, 'normal');
  assert.equal(position.id, 'sirius');
  assert.equal(position.azimuth, hor.azimuth);
  assert.equal(position.altitude, hor.altitude);
  assert.equal(position.raHours, eq.ra);
  assert.equal(position.decDeg, eq.dec);
  assert.ok(position.date instanceof Date && position.date.getTime() === SELECTED.getTime());
});

test('more than eight objects are calculated one at a time: each finishes before the slot is reused', () => {
  const objects = catalog.slice(0, 20);
  assert.ok(objects.length > 8);
  const calls = recordingEngine();
  // A range no other test uses, so every highest-point search really runs here.
  const results = fixedObjectsSky(objects, contextAt('greenwich', at('2026-12-22T21:07:00Z')));
  globalThis.Astronomy = engine;

  // Split the log at each DefineStar: every slot-dependent call must belong to the object
  // defined most recently, and every object must be defined exactly once, in order.
  const defined = calls.filter((call) => call.name === 'DefineStar');
  assert.deepEqual(defined.map((call) => [call.args[1], call.args[2]]), objects.map((object) => [object.raHours, object.decDeg]));
  assert.ok(defined.every((call) => call.args[0] === STAR_SLOT), 'only the one documented slot is used');
  let current = -1;
  const perObject = objects.map(() => new Set());
  for (const call of calls) {
    if (call.name === 'DefineStar') {
      current += 1;
      continue;
    }
    if (call.name === 'Horizon') continue;
    assert.equal(call.args[0], STAR_SLOT);
    assert.ok(current >= 0, `${call.name} before any object was defined`);
    perObject[current].add(call.name);
  }
  // Every dependent calculation for object i happened while the slot still held object i.
  for (const [index, names] of perObject.entries()) {
    assert.deepEqual([...names].sort(), ['Equator', 'SearchHourAngle', 'SearchRiseSet'], objects[index].id);
  }
  assert.deepEqual(results.map((result) => result.id), objects.map((object) => object.id), 'results carry catalog ids, never the slot');
  assert.ok(JSON.stringify(results).includes(STAR_SLOT) === false);
});

test('batch results equal results calculated on their own (no object sees another’s slot)', () => {
  const context = contextAt('sydney');
  const batch = fixedObjectsSky(catalog, context);
  assert.equal(batch.length, catalog.length);
  // In reverse order, each object alone: identical values prove nothing leaked between them.
  for (const object of [...catalog].reverse()) {
    const alone = fixedObjectSky(object, context);
    assert.deepEqual(batch.find((result) => result.id === object.id), alone, object.id);
  }
  // Distinct objects have distinct positions (a stale slot would repeat one).
  const positions = new Set(batch.map((result) => `${result.position.azimuth.toFixed(6)},${result.position.altitude.toFixed(6)}`));
  assert.equal(positions.size, batch.length);
});

test('a slot overwritten before an object finishes would be detected', () => {
  // A deliberately wrong order: define every object first, then calculate. The equality
  // check used above fails for it, which shows that the check can catch the mistake.
  const context = contextAt('greenwich');
  const objects = catalog.slice(0, 10);
  const correct = fixedObjectsSky(objects, context);
  for (const object of objects) engine.DefineStar(STAR_SLOT, object.raHours, object.decDeg, object.distanceLightYears ?? FALLBACK_DISTANCE_LY);
  const stale = objects.map((object) => {
    const eq = engine.Equator(STAR_SLOT, context.selected, context.observer, true, true);
    return { id: object.id, azimuth: engine.Horizon(context.selected, context.observer, eq.ra, eq.dec, 'normal').azimuth };
  });
  const mismatches = stale.filter((item, index) => item.azimuth !== correct[index].position.azimuth);
  assert.equal(mismatches.length, objects.length - 1, 'only the last-defined object would be right');
});

test('the highest point is reused while scrubbing, and recalculated when the range or observer changes', () => {
  const object = byId('m81');
  const range = contextAt('greenwich', at('2026-12-22T20:13:00Z'));
  const first = fixedObjectSky(object, range);
  const calls = recordingEngine();
  const scrubbed = fixedObjectSky(object, { ...range, selected: new Date(range.selected.getTime() + 3 * HOUR_MS) });
  globalThis.Astronomy = engine;
  assert.equal(calls.some((call) => call.name === 'SearchHourAngle'), false, 'no new search while only the selected time moves');
  assert.deepEqual(scrubbed.best, first.best);
  assert.notDeepEqual(scrubbed.position, first.position, 'the position still follows the selected time');
  scrubbed.best.date.setTime(0);
  assert.deepEqual(fixedObjectSky(object, range).best, first.best, 'callers get copies, so the kept value cannot be changed');

  const later = contextAt('greenwich', at('2026-12-23T02:13:00Z'));
  const recalc = recordingEngine();
  const moved = fixedObjectSky(object, later);
  globalThis.Astronomy = engine;
  assert.ok(recalc.some((call) => call.name === 'SearchHourAngle'), 'a new range is recalculated');
  assert.equal(moved.best.windowStart.getTime(), later.rangeStart.getTime());
  const elsewhere = fixedObjectSky(object, { ...range, observer: createObserver(SITES.sydney) });
  assert.notDeepEqual(elsewhere.best, first.best, 'a new observer is recalculated');
});

test('a missing distance uses 1000 light-years for the calculation only', () => {
  const betelgeuse = byId('betelgeuse');
  assert.equal(betelgeuse.distanceLightYears, null);
  const calls = recordingEngine();
  fixedObjectPosition(betelgeuse, SELECTED, createObserver(SITES.greenwich));
  globalThis.Astronomy = engine;
  assert.equal(calls.find((call) => call.name === 'DefineStar').args[3], FALLBACK_DISTANCE_LY);
  assert.equal(betelgeuse.distanceLightYears, null, 'the catalog value is unchanged');
  const sirius = byId('sirius');
  const siriusCalls = recordingEngine();
  fixedObjectPosition(sirius, SELECTED, createObserver(SITES.greenwich));
  assert.equal(siriusCalls.find((call) => call.name === 'DefineStar').args[3], sirius.distanceLightYears);
});

test('circumpolar and never-rising stars report no rise or set instead of inventing one', () => {
  const context = contextAt('greenwich');
  const polaris = fixedObjectSky(byId('polaris'), context);
  assert.ok(polaris.position.altitude > 50);
  assert.equal(polaris.rise.found, false);
  assert.equal(polaris.set.found, false);
  assert.equal(polaris.best.status, 'found');

  const canopus = fixedObjectSky(byId('canopus'), context);
  assert.ok(canopus.position.altitude < 0);
  assert.equal(canopus.rise.found, false, 'Canopus never rises at 51.5° N');
  assert.equal(canopus.best.status, 'below-horizon');
});

test('rise and set are real events within 24 hours of the selected instant', () => {
  const vega = fixedObjectSky(byId('vega'), contextAt('sydney'));
  for (const event of [vega.rise, vega.set]) {
    assert.equal(event.found, true);
    const hours = (event.date.getTime() - SELECTED.getTime()) / HOUR_MS;
    assert.ok(hours > 0 && hours <= 24, `${hours} h`);
  }
});

test('only validated catalog objects are accepted', () => {
  const observer = createObserver(SITES.greenwich);
  const lookAlike = { ...byId('vega') };
  assert.throws(() => fixedObjectPosition(lookAlike, SELECTED, observer), TypeError);
  assert.throws(() => fixedObjectPosition('Vega', SELECTED, observer), TypeError);
  assert.throws(() => fixedObjectPosition(byId('vega'), new Date(Number.NaN), observer), TypeError);
});
