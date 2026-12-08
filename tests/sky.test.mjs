import test, { before, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, MINUTE_MS, SITES, at } from './astro-fixtures.mjs';
import { OBSERVABLE_BODIES, bodyPosition, createObserver } from '../js/astro-core.js';
import {
  DEFAULT_SKY_SORT,
  SKY_SORTS,
  bodyFromId,
  bodyId,
  bodyType,
  groupSkyEntries,
  skyEntry,
  skySnapshot,
  sortSkyEntries,
} from '../js/sky.js';

let engine;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
});
afterEach(() => {
  globalThis.Astronomy = engine;
  mock.restoreAll();
});

/** Snapshot context for a 12-hour range starting at `startIso`, viewed `hours` later. */
function contextAt(site, startIso, hours = 0) {
  const observer = createObserver(SITES[site]);
  const rangeStart = at(startIso);
  return {
    observer,
    selected: new Date(rangeStart.getTime() + hours * HOUR_MS),
    rangeStart,
    rangeEnd: new Date(rangeStart.getTime() + 12 * HOUR_MS),
  };
}

const byBody = (snapshot) => Object.fromEntries(snapshot.map((entry) => [entry.body, entry]));
const near = (date, iso, minutes = 3) => Math.abs(date.getTime() - Date.parse(iso)) <= minutes * MINUTE_MS;

function assertNoInvalidValues(value, path = 'entry') {
  if (value instanceof Date) {
    assert.ok(Number.isFinite(value.getTime()), `${path} is an invalid Date`);
  } else if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is ${value}`);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) assertNoInvalidValues(inner, `${path}.${key}`);
  }
}

// ------------------------------------------------------------- allowlist and ids

test('the snapshot holds exactly the allowlisted bodies, never the Sun', () => {
  const snapshot = skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z'));
  assert.deepEqual(snapshot.map((entry) => entry.body), [...OBSERVABLE_BODIES]);
  assert.equal(snapshot.some((entry) => /sun/i.test(entry.body) || /sun/i.test(entry.id)), false);
  assert.throws(() => skyEntry('Sun', contextAt('greenwich', '2026-12-22T18:00:00Z')), TypeError);
});

test('object ids map only to allowlisted bodies', () => {
  assert.equal(bodyId('Jupiter'), 'jupiter');
  assert.equal(bodyFromId('jupiter'), 'Jupiter');
  assert.equal(bodyFromId('moon'), 'Moon');
  for (const id of ['sun', 'Sun', 'Jupiter', 'earth', 'pluto', '', '__proto__', 'constructor', null, undefined, 42]) {
    assert.equal(bodyFromId(id), null, String(id));
  }
  assert.equal(bodyType('Moon'), 'Earth’s moon');
  assert.equal(bodyType('Neptune'), 'Planet');
});

test('every value in a snapshot is a finite number or a valid Date', () => {
  for (const [site, iso] of [['greenwich', '2026-12-22T18:00:00Z'], ['sydney', '2026-12-30T08:00:00Z'], ['tromso', '2026-12-09T12:00:00Z'], ['tromso', '2026-12-23T12:00:00Z']]) {
    for (const entry of skySnapshot(contextAt(site, iso, 3))) {
      assertNoInvalidValues(entry, `${site} ${entry.body}`);
      assert.ok(entry.azimuth >= 0 && entry.azimuth < 360);
      assert.ok(['up', 'rising', 'down'].includes(entry.state));
    }
  }
});

test('positions in the snapshot are the P2 positions at the selected instant', () => {
  const context = contextAt('greenwich', '2026-12-22T18:00:00Z', 3);
  for (const entry of skySnapshot(context)) {
    const position = bodyPosition(entry.body, context.selected, context.observer);
    assert.equal(entry.azimuth, position.azimuth);
    assert.equal(entry.altitude, position.altitude);
  }
});

// ------------------------------------------------------------- scrubbing 6 PM to 2 AM

test('scrubbing Greenwich from 6 PM to 2 AM: Saturn and Neptune set, Jupiter and Mars rise', () => {
  const states = {};
  for (let hours = 0; hours <= 8; hours += 1) {
    const entries = byBody(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z', hours)));
    for (const body of ['Saturn', 'Neptune', 'Jupiter', 'Mars', 'Moon', 'Mercury']) {
      (states[body] ??= []).push(entries[body].state);
    }
  }
  //                         18    19    20    21    22    23    00    01      02
  assert.deepEqual(states.Saturn, ['up', 'up', 'up', 'up', 'up', 'up', 'up', 'down', 'down']);
  assert.deepEqual(states.Neptune, ['up', 'up', 'up', 'up', 'up', 'up', 'up', 'down', 'down']);
  assert.deepEqual(states.Jupiter, ['rising', 'rising', 'rising', 'up', 'up', 'up', 'up', 'up', 'up']);
  assert.deepEqual(states.Mars, ['rising', 'rising', 'rising', 'rising', 'up', 'up', 'up', 'up', 'up']);
  assert.deepEqual(states.Moon, Array(9).fill('up'));
  assert.deepEqual(states.Mercury, Array(9).fill('down'));
});

test('the 6 PM snapshot reports the rise and set times the scrub then shows', () => {
  const entries = byBody(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z')));
  assert.ok(near(entries.Saturn.set.date, '2026-12-23T00:35:00Z'), entries.Saturn.set.date.toISOString());
  assert.ok(near(entries.Neptune.set.date, '2026-12-23T00:02:00Z'), entries.Neptune.set.date.toISOString());
  assert.ok(near(entries.Jupiter.rise.date, '2026-12-22T20:38:00Z'), entries.Jupiter.rise.date.toISOString());
  assert.ok(near(entries.Mars.rise.date, '2026-12-22T21:37:00Z'), entries.Mars.rise.date.toISOString());
  // Venus rises at 03:52, inside the range that ends at 06:00; Mercury rises after it ends.
  assert.equal(entries.Venus.state, 'rising');
  assert.ok(entries.Mercury.rise.date.getTime() > Date.parse('2026-12-23T06:00:00Z'));
});

test('directions change as the selected time moves (the Moon swings from east to south-west)', () => {
  const azimuths = [0, 3, 6, 8].map((hours) => byBody(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z', hours))).Moon.azimuth);
  assert.ok(azimuths[0] < 100 && azimuths[3] > 240, String(azimuths));
  assert.ok(azimuths.every((value, index) => index === 0 || value > azimuths[index - 1]));
});

test('the best-time window is the 12-hour range and does not move while scrubbing', () => {
  const early = byBody(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z', 0)));
  const late = byBody(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z', 7)));
  assert.equal(early.Jupiter.best.date.getTime(), late.Jupiter.best.date.getTime());
  assert.ok(near(early.Jupiter.best.date, '2026-12-23T03:50:00Z'));
  assert.equal(early.Mercury.best.status, 'below-horizon');
  assert.equal(early.Mercury.best.date, null);
});

// ------------------------------------------------------------- grouping and sorting

test('grouping at 6 PM: up by altitude, rising by rise time, and the rest', () => {
  const groups = groupSkyEntries(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z')), DEFAULT_SKY_SORT);
  assert.deepEqual(groups.up.map((entry) => entry.body), ['Saturn', 'Neptune', 'Uranus', 'Moon']);
  assert.deepEqual(groups.rising.map((entry) => entry.body), ['Jupiter', 'Mars', 'Venus']);
  assert.deepEqual(groups.down.map((entry) => entry.body), ['Mercury']);
});

test('re-sorting the same objects: brightest and best time', () => {
  const entries = skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z'));
  const up = groupSkyEntries(entries, 'magnitude').up.map((entry) => entry.body);
  assert.deepEqual(up, ['Moon', 'Saturn', 'Uranus', 'Neptune']);
  const best = groupSkyEntries(entries, 'best').up.map((entry) => entry.body);
  assert.deepEqual(best, ['Neptune', 'Saturn', 'Uranus', 'Moon']);
  assert.deepEqual(Object.keys(SKY_SORTS), ['altitude', 'magnitude', 'best']);
  assert.equal(DEFAULT_SKY_SORT, 'altitude');
});

test('sorting puts missing magnitudes and best times last and keeps list order for ties', () => {
  const entry = (body, magnitude, best, altitude = 10) => ({ body, magnitude, best, altitude });
  const found = (iso) => ({ status: 'found', date: at(iso) });
  const entries = [
    entry('Saturn', null, null, 30),
    entry('Mars', 1.2, { status: 'below-horizon', date: null }, 30),
    entry('Moon', -11, found('2026-12-22T23:00:00Z'), 20),
    entry('Venus', null, found('2026-12-22T19:00:00Z'), 50),
    entry('Jupiter', -2.4, found('2026-12-22T19:00:00Z'), 5),
  ];
  const names = (key) => sortSkyEntries(entries, key).map((item) => item.body);
  assert.deepEqual(names('altitude'), ['Venus', 'Mars', 'Saturn', 'Moon', 'Jupiter']);
  assert.deepEqual(names('magnitude'), ['Moon', 'Jupiter', 'Mars', 'Venus', 'Saturn']);
  assert.deepEqual(names('best'), ['Venus', 'Jupiter', 'Moon', 'Mars', 'Saturn']);
  assert.deepEqual(names('nonsense'), names('altitude'));
  assert.deepEqual(entries.map((item) => item.body), ['Saturn', 'Mars', 'Moon', 'Venus', 'Jupiter'], 'input is not reordered');
});

// ------------------------------------------------------------- null and circumpolar cases

test('Tromsø: a Moon that never rises and a circumpolar Moon give no event times', () => {
  const never = byBody(skySnapshot(contextAt('tromso', '2026-12-09T12:00:00Z'))).Moon;
  assert.equal(never.state, 'down');
  assert.equal(never.rise.found, false);
  assert.equal(never.rise.date, null);
  assert.equal(never.set.found, false);
  assert.equal(never.best.status, 'below-horizon');

  const always = byBody(skySnapshot(contextAt('tromso', '2026-12-23T12:00:00Z'))).Moon;
  assert.equal(always.state, 'up');
  assert.equal(always.rise.found, false);
  assert.equal(always.set.found, false);
  assert.equal(always.best.status, 'found');
});

test('a value the engine cannot give is reported missing, not invented, and nothing crashes', () => {
  mock.method(console, 'warn', () => {});
  globalThis.Astronomy = {
    ...engine,
    Illumination: () => { throw 'Illumination failed'; },
    SearchRiseSet: () => { throw 'Search failed'; },
  };
  const entries = byBody(skySnapshot(contextAt('greenwich', '2026-12-22T18:00:00Z')));
  assert.equal(entries.Jupiter.magnitude, null);
  assert.equal(entries.Jupiter.rise, null);
  assert.equal(entries.Jupiter.set, null);
  assert.equal(entries.Jupiter.state, 'down', 'without a rise time it is not claimed to be rising');
  assert.equal(entries.Saturn.state, 'up');
  assert.deepEqual(groupSkyEntries(Object.values(entries), 'magnitude').up.map((entry) => entry.magnitude), [null, null, null, null]);
});

test('without the engine the snapshot fails loudly instead of showing made-up positions', () => {
  const context = contextAt('greenwich', '2026-12-22T18:00:00Z');
  globalThis.Astronomy = undefined;
  assert.throws(() => skySnapshot(context), { name: 'AstronomyError' });
});
