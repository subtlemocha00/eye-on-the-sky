import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, MINUTE_MS, SITES, at } from './astro-fixtures.mjs';
import { bodyPosition, createObserver } from '../js/astro-core.js';
import {
  CULMINATION_SAMPLE_MINUTES,
  eventResult,
  findCulmination,
  sampleHighestPosition,
  searchRiseSet,
} from '../js/astro-events.js';

let engine;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
});
afterEach(() => {
  globalThis.Astronomy = engine;
});

const azimuthGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** Every 10 minutes across [start, start + hours]: is the body above the horizon? */
function altitudesOver(body, observer, start, hours) {
  const altitudes = [];
  for (let t = start.getTime(); t <= start.getTime() + hours * HOUR_MS; t += 10 * MINUTE_MS) {
    altitudes.push(bodyPosition(body, new Date(t), observer).altitude);
  }
  return altitudes;
}

/** No Date in a result may be invalid, and no number may be NaN or infinite. */
function assertNoInvalidValues(value, path = 'result') {
  if (value instanceof Date) {
    assert.ok(Number.isFinite(value.getTime()), `${path} is an invalid Date`);
  } else if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is ${value}`);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) assertNoInvalidValues(inner, `${path}.${key}`);
  }
}

// ------------------------------------------------------------- eventResult

test('eventResult turns engine results into explicit found / not-found states', () => {
  const start = at('2026-12-22T12:00:00Z');
  const end = at('2026-12-23T12:00:00Z');
  const none = eventResult(null, start, end);
  assert.deepEqual(none, { found: false, date: null, searchStart: start, searchEnd: end });

  const inside = eventResult({ date: at('2026-12-22T18:00:00Z') }, start, end);
  assert.equal(inside.found, true);
  assert.equal(inside.date.toISOString(), '2026-12-22T18:00:00.000Z');

  for (const outside of [{ date: at('2026-12-23T12:00:01Z') }, { date: at('2026-12-22T11:59:59Z') }, { date: new Date(Number.NaN) }, {}, undefined]) {
    assert.equal(eventResult(outside, start, end).found, false);
    assert.equal(eventResult(outside, start, end).date, null);
  }
});

// ------------------------------------------------------------- rise / set

test('rise and set are found for the Moon at Greenwich, inside the 24-hour search', () => {
  const observer = createObserver(SITES.greenwich);
  const start = at('2026-12-22T12:00:00Z');
  const result = searchRiseSet('Moon', observer, start);
  assertNoInvalidValues(result);
  for (const event of [result.rise, result.set]) {
    assert.equal(event.found, true);
    assert.equal(event.searchStart.getTime(), start.getTime());
    assert.equal(event.searchEnd.getTime(), start.getTime() + 24 * HOUR_MS);
    assert.ok(event.date >= event.searchStart && event.date <= event.searchEnd);
    // At rise/set the Moon's centre sits within a degree of the horizon.
    assert.ok(Math.abs(bodyPosition('Moon', event.date, observer).altitude) < 1);
  }
  // Matches the documented engine calls exactly.
  assert.equal(result.rise.date.getTime(), engine.SearchRiseSet('Moon', observer, +1, start, 1).date.getTime());
  assert.equal(result.set.date.getTime(), engine.SearchRiseSet('Moon', observer, -1, start, 1).date.getTime());
});

test('rise and set uses SearchRiseSet(body, observer, ±1, start, 1)', () => {
  const calls = [];
  globalThis.Astronomy = { ...engine, SearchRiseSet: (...args) => { calls.push(args); return engine.SearchRiseSet(...args); } };
  const observer = createObserver(SITES.sydney);
  const start = at('2026-12-30T00:00:00Z');
  searchRiseSet('Jupiter', observer, start);
  assert.deepEqual(calls.map(([body, obs, direction, date, days]) => [body, obs === observer, direction, date === start, days]),
    [['Jupiter', true, 1, true, 1], ['Jupiter', true, -1, true, 1]]);
});

test('Southern Hemisphere rise and set are finite and in the expected halves of the sky', () => {
  const observer = createObserver(SITES.sydney);
  const result = searchRiseSet('Jupiter', observer, at('2026-12-30T00:00:00Z'));
  assertNoInvalidValues(result);
  assert.equal(result.rise.found && result.set.found, true);
  assert.ok(bodyPosition('Jupiter', result.rise.date, observer).azimuth < 180);
  assert.ok(bodyPosition('Jupiter', result.set.date, observer).azimuth > 180);
});

test('a Moon that never rises in the search gives explicit not-found results (Tromsø, 2026-12-09)', () => {
  // Moon declination about −28°: below the horizon all day at 69.6° N.
  const observer = createObserver(SITES.tromso);
  const start = at('2026-12-09T00:00:00Z');
  const result = searchRiseSet('Moon', observer, start);
  assertNoInvalidValues(result);
  assert.deepEqual(result.rise, { found: false, date: null, searchStart: start, searchEnd: at('2026-12-10T00:00:00Z') });
  assert.equal(result.set.found, false);
  assert.equal(result.set.date, null);
  assert.ok(altitudesOver('Moon', observer, start, 24).every((altitude) => altitude < 0), 'independent check: never up');
});

test('a circumpolar Moon gives explicit not-found results (Tromsø, 2026-12-23)', () => {
  // Moon declination about +27°: above the horizon all day at 69.6° N.
  const observer = createObserver(SITES.tromso);
  const start = at('2026-12-23T00:00:00Z');
  const result = searchRiseSet('Moon', observer, start);
  assertNoInvalidValues(result);
  assert.equal(result.rise.found, false);
  assert.equal(result.set.found, false);
  assert.ok(altitudesOver('Moon', observer, start, 24).every((altitude) => altitude > 0), 'independent check: always up');
});

test('rise and set reject the Sun and invalid inputs', () => {
  const observer = createObserver(SITES.greenwich);
  assert.throws(() => searchRiseSet('Sun', observer, at('2026-12-22T12:00:00Z')), TypeError);
  assert.throws(() => searchRiseSet('Moon', observer, new Date('not a date')), TypeError);
  assert.throws(() => searchRiseSet('Moon', {}, at('2026-12-22T12:00:00Z')), TypeError);
});

// ----------------------------------------------------------- culmination

const JUPITER_NIGHT = [at('2026-12-21T00:00:00Z'), at('2026-12-21T12:00:00Z')];

test('culmination uses SearchHourAngle(body, observer, 0, start, +1) when it falls in the window', () => {
  const calls = [];
  globalThis.Astronomy = { ...engine, SearchHourAngle: (...args) => { calls.push(args); return engine.SearchHourAngle(...args); } };
  const observer = createObserver(SITES.greenwich);
  const result = findCulmination('Jupiter', observer, ...JUPITER_NIGHT);
  assertNoInvalidValues(result);

  assert.deepEqual(calls.map(([body, obs, hourAngle, date, direction]) => [body, obs === observer, hourAngle, date === JUPITER_NIGHT[0], direction]),
    [['Jupiter', true, 0, true, 1]]);
  assert.equal(result.status, 'found');
  assert.equal(result.method, 'hour-angle');
  const event = engine.SearchHourAngle('Jupiter', observer, 0, JUPITER_NIGHT[0], +1);
  assert.equal(result.date.getTime(), event.time.date.getTime());
  assert.equal(result.altitude, event.hor.altitude);
  assert.ok(azimuthGap(result.azimuth, 180) < 0.01, 'due south at a northern transit');
  assert.equal(result.windowStart.getTime(), JUPITER_NIGHT[0].getTime());
  assert.equal(result.windowEnd.getTime(), JUPITER_NIGHT[1].getTime());
});

test('the 10-minute sampler takes the highest of start, every 10 minutes, and the end', () => {
  const observer = createObserver(SITES.greenwich);
  const start = at('2026-12-21T01:00:00Z');
  const end = at('2026-12-21T02:05:00Z'); // not a whole number of steps: the end is sampled too
  const seen = [];
  const realEquator = engine.Equator;
  globalThis.Astronomy = { ...engine, Equator: (body, date, ...rest) => { seen.push(date.toISOString()); return realEquator(body, date, ...rest); } };
  const best = sampleHighestPosition('Jupiter', observer, start, end);
  globalThis.Astronomy = engine;

  assert.equal(CULMINATION_SAMPLE_MINUTES, 10);
  assert.deepEqual(seen, ['01:00', '01:10', '01:20', '01:30', '01:40', '01:50', '02:00', '02:05']
    .map((time) => `2026-12-21T${time}:00.000Z`));
  // Jupiter is still climbing towards its ~04:00 transit, so the last sample is highest.
  assert.equal(best.date.toISOString(), '2026-12-21T02:05:00.000Z');
  assert.equal(best.altitude, bodyPosition('Jupiter', end, observer).altitude);
});

test('the sampler is deterministic and keeps the earliest of equal maxima', () => {
  const observer = createObserver(SITES.greenwich);
  const first = sampleHighestPosition('Moon', observer, ...JUPITER_NIGHT);
  const second = sampleHighestPosition('Moon', observer, ...JUPITER_NIGHT);
  assert.deepEqual(first, second);

  globalThis.Astronomy = { ...engine, Horizon: () => ({ azimuth: 90, altitude: 10 }) };
  const flat = sampleHighestPosition('Moon', observer, ...JUPITER_NIGHT);
  assert.equal(flat.date.getTime(), JUPITER_NIGHT[0].getTime());
});

test('when SearchHourAngle is unavailable, sampling finds the same culmination within 10 minutes', () => {
  const observer = createObserver(SITES.greenwich);
  const exact = findCulmination('Jupiter', observer, ...JUPITER_NIGHT);
  globalThis.Astronomy = { ...engine, SearchHourAngle: undefined };
  const sampled = findCulmination('Jupiter', observer, ...JUPITER_NIGHT);
  assertNoInvalidValues(sampled);
  assert.equal(sampled.status, 'found');
  assert.equal(sampled.method, 'sampled');
  assert.ok(Math.abs(sampled.date - exact.date) <= 5 * MINUTE_MS, `${sampled.date.toISOString()} vs ${exact.date.toISOString()}`);
  assert.ok(Math.abs(sampled.altitude - exact.altitude) < 0.05);
  assert.equal((sampled.date - JUPITER_NIGHT[0]) % (10 * MINUTE_MS), 0, 'a sample time, not an invented one');
});

test('when SearchHourAngle throws or returns an unusable event, sampling is used', () => {
  const observer = createObserver(SITES.greenwich);
  for (const replacement of [
    () => { throw 'search failed'; },
    () => null,
    () => ({ time: { date: new Date(Number.NaN) }, hor: { azimuth: 180, altitude: 50 } }),
    () => ({ time: { date: at('2026-12-21T04:00:00Z') }, hor: { azimuth: 180, altitude: Number.NaN } }),
  ]) {
    globalThis.Astronomy = { ...engine, SearchHourAngle: replacement };
    const result = findCulmination('Jupiter', observer, ...JUPITER_NIGHT);
    assert.equal(result.status, 'found');
    assert.equal(result.method, 'sampled');
  }
});

test('a transit outside the window falls back to the highest point inside it', () => {
  // After Jupiter's ~04:00 transit it only sinks, so the window's start is its highest point.
  const observer = createObserver(SITES.greenwich);
  const start = at('2026-12-21T05:00:00Z');
  const result = findCulmination('Jupiter', observer, start, at('2026-12-21T08:00:00Z'));
  assert.equal(result.status, 'found');
  assert.equal(result.method, 'sampled');
  assert.equal(result.date.getTime(), start.getTime());
  assert.equal(result.altitude, bodyPosition('Jupiter', start, observer).altitude);
});

test('no culmination time is given when the body stays below the horizon all window', () => {
  // Saturn at Greenwich, 02:00–12:00 UTC on 2026-12-21: set before the window, rises after it.
  const greenwich = createObserver(SITES.greenwich);
  const saturnWindow = [at('2026-12-21T02:00:00Z'), at('2026-12-21T12:00:00Z')];
  assert.ok(altitudesOver('Saturn', greenwich, saturnWindow[0], 10).every((altitude) => altitude < 0), 'independent check');
  const saturn = findCulmination('Saturn', greenwich, ...saturnWindow);
  assert.deepEqual(
    { status: saturn.status, method: saturn.method, date: saturn.date, azimuth: saturn.azimuth, altitude: saturn.altitude },
    { status: 'below-horizon', method: 'sampled', date: null, azimuth: null, altitude: null },
  );

  // A Moon that never rises (Tromsø, 2026-12-09): its engine transit is below the horizon.
  const tromso = createObserver(SITES.tromso);
  const moon = findCulmination('Moon', tromso, at('2026-12-09T00:00:00Z'), at('2026-12-10T00:00:00Z'));
  assert.equal(moon.status, 'below-horizon');
  assert.equal(moon.date, null);
  assertNoInvalidValues(moon);
});

test('Southern Hemisphere culmination is due north for a body north of the zenith', () => {
  const observer = createObserver(SITES.sydney);
  const result = findCulmination('Jupiter', observer, at('2026-12-30T12:00:00Z'), at('2026-12-31T00:00:00Z'));
  assert.equal(result.status, 'found');
  assert.equal(result.method, 'hour-angle');
  assert.ok(azimuthGap(result.azimuth, 0) < 0.01, String(result.azimuth));
  assert.ok(result.altitude > 35 && result.altitude < 50);
});

test('culmination rejects invalid windows, the Sun, and bad observers', () => {
  const observer = createObserver(SITES.greenwich);
  const [start, end] = JUPITER_NIGHT;
  assert.throws(() => findCulmination('Jupiter', observer, end, start), RangeError);
  assert.throws(() => findCulmination('Jupiter', observer, start, start), RangeError);
  assert.throws(() => findCulmination('Jupiter', observer, start, new Date(start.getTime() + 49 * HOUR_MS)), RangeError);
  assert.throws(() => findCulmination('Jupiter', observer, start, 'tomorrow'), TypeError);
  assert.throws(() => findCulmination('Sun', observer, start, end), TypeError);
  assert.throws(() => findCulmination('Jupiter', null, start, end), TypeError);
  assert.throws(() => sampleHighestPosition('Sun', observer, start, end), TypeError);
});
