import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, MINUTE_MS, SITES, at } from './astro-fixtures.mjs';
import { createObserver } from '../js/astro-core.js';
import { TWILIGHT_ALTITUDES, searchTwilight } from '../js/twilight.js';

let engine;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
});
afterEach(() => {
  globalThis.Astronomy = engine;
});

// Test-only oracle: the Sun's airless (unrefracted) altitude straight from the engine.
function sunAltitude(date, observer) {
  const eq = engine.Equator(engine.Body.Sun, date, observer, true, true);
  return engine.Horizon(date, observer, eq.ra, eq.dec).altitude;
}

const LEVELS = ['civil', 'nautical', 'astronomical'];

test('twilight altitudes are −6°, −12°, and −18°', () => {
  assert.deepEqual({ ...TWILIGHT_ALTITUDES }, { civil: -6, nautical: -12, astronomical: -18 });
  assert.ok(Object.isFrozen(TWILIGHT_ALTITUDES));
});

test('every dusk and dawn is found at Greenwich in December, in the right order', () => {
  const observer = createObserver(SITES.greenwich);
  const start = at('2026-12-22T12:00:00Z');
  const result = searchTwilight(observer, start);

  for (const name of LEVELS) {
    const { altitude, dusk, dawn } = result[name];
    assert.equal(altitude, TWILIGHT_ALTITUDES[name]);
    assert.equal(dusk.found && dawn.found, true, name);
    assert.ok(dusk.date >= start && dusk.date <= dusk.searchEnd);
    assert.equal(dawn.searchStart.getTime(), dusk.date.getTime(), 'dawn is searched from that dusk');
  }
  const order = [
    result.civil.dusk, result.nautical.dusk, result.astronomical.dusk,
    result.astronomical.dawn, result.nautical.dawn, result.civil.dawn,
  ].map((event) => event.date.getTime());
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.deepEqual(result.darkness, {
    found: true,
    start: result.astronomical.dusk.date,
    end: result.astronomical.dawn.date,
  });
  assert.ok(result.darkness.end - result.darkness.start > 11 * HOUR_MS, 'a long winter night');
});

test('each event is where the unrefracted Sun crosses its altitude, sinking at dusk and rising at dawn', () => {
  for (const [site, iso] of [[SITES.greenwich, '2026-12-22T12:00:00Z'], [SITES.sydney, '2026-12-30T00:00:00Z'], [SITES.greenwich, '2026-06-21T12:00:00Z']]) {
    const observer = createObserver(site);
    const result = searchTwilight(observer, at(iso));
    for (const name of LEVELS) {
      for (const [kind, event] of [['dusk', result[name].dusk], ['dawn', result[name].dawn]]) {
        if (!event.found) continue;
        const altitude = sunAltitude(event.date, observer);
        assert.ok(Math.abs(altitude - TWILIGHT_ALTITUDES[name]) < 0.01, `${iso} ${name} ${kind}: ${altitude}`);
        const later = sunAltitude(new Date(event.date.getTime() + 5 * MINUTE_MS), observer);
        assert.ok(kind === 'dusk' ? later < altitude : later > altitude, `${name} ${kind} direction`);
      }
    }
  }
});

test('searches call SearchAltitude(Sun, observer, ±1, start, 1, altitude) with the exact thresholds', () => {
  const calls = [];
  globalThis.Astronomy = { ...engine, SearchAltitude: (...args) => { calls.push(args); return engine.SearchAltitude(...args); } };
  const observer = createObserver(SITES.greenwich);
  searchTwilight(observer, at('2026-12-22T12:00:00Z'));
  assert.deepEqual(
    calls.map(([body, obs, direction, , days, altitude]) => [body, obs === observer, direction, days, altitude]),
    [
      ['Sun', true, -1, 1, -6], ['Sun', true, 1, 1, -6],
      ['Sun', true, -1, 1, -12], ['Sun', true, 1, 1, -12],
      ['Sun', true, -1, 1, -18], ['Sun', true, 1, 1, -18],
    ],
  );
});

test('Greenwich at midsummer: civil and nautical found, no astronomical darkness', () => {
  // At 51.5° N in late June the Sun gets no lower than about −15°.
  const observer = createObserver(SITES.greenwich);
  const start = at('2026-06-21T12:00:00Z');
  const result = searchTwilight(observer, start);
  assert.equal(result.civil.dusk.found && result.civil.dawn.found, true);
  assert.equal(result.nautical.dusk.found && result.nautical.dawn.found, true);
  assert.deepEqual(result.astronomical.dusk, { found: false, date: null, searchStart: start, searchEnd: at('2026-06-22T12:00:00Z') });
  assert.equal(result.astronomical.dawn.found, false);
  assert.equal(result.astronomical.dawn.date, null);
  assert.deepEqual(result.darkness, { found: false, start: null, end: null });
});

test('high latitude at midsummer: no twilight crossings, no invented times, no crash (Tromsø)', () => {
  const observer = createObserver(SITES.tromso);
  const start = at('2026-06-21T12:00:00Z');
  const result = searchTwilight(observer, start);
  for (const name of LEVELS) {
    for (const event of [result[name].dusk, result[name].dawn]) {
      assert.deepEqual(event, { found: false, date: null, searchStart: start, searchEnd: at('2026-06-22T12:00:00Z') });
    }
  }
  assert.deepEqual(result.darkness, { found: false, start: null, end: null });
  // Independent check: the Sun stays above −6° all day.
  for (let t = start.getTime(); t <= start.getTime() + 24 * HOUR_MS; t += 10 * MINUTE_MS) {
    assert.ok(sunAltitude(new Date(t), observer) > -6);
  }
});

test('Southern Hemisphere summer twilight is found and finite (Sydney)', () => {
  const observer = createObserver(SITES.sydney);
  const result = searchTwilight(observer, at('2026-12-30T00:00:00Z'));
  for (const name of LEVELS) {
    for (const event of [result[name].dusk, result[name].dawn]) {
      assert.equal(event.found, true);
      assert.ok(Number.isFinite(event.date.getTime()));
    }
  }
  assert.equal(result.darkness.found, true);
  // Midsummer near 34° S: the astronomically dark part of the night is short (under 7 h).
  const hours = (result.darkness.end - result.darkness.start) / HOUR_MS;
  assert.ok(hours > 5 && hours < 7, String(hours));
});

test('twilight rejects invalid observers and instants', () => {
  assert.throws(() => searchTwilight({ latitude: 0, longitude: 0 }, at('2026-12-22T12:00:00Z')), TypeError);
  assert.throws(() => searchTwilight(createObserver(SITES.greenwich), new Date(Number.NaN)), TypeError);
});

// The Sun is private to twilight.js: no other app module may name it.
test('only js/twilight.js refers to the Sun body', async () => {
  const folder = new URL('../js/', import.meta.url);
  const sunReference = /Body\.Sun|['"`]Sun['"`]/;
  const offenders = [];
  for (const file of await readdir(folder)) {
    if (!file.endsWith('.js') || file === 'twilight.js') continue;
    if (sunReference.test(await readFile(new URL(file, folder), 'utf8'))) offenders.push(file);
  }
  assert.deepEqual(offenders, []);
  assert.match(await readFile(new URL('twilight.js', folder), 'utf8'), /engine\.Body\.Sun/);
});

test('twilight results expose no Sun position, only event times', () => {
  const result = searchTwilight(createObserver(SITES.greenwich), at('2026-12-22T12:00:00Z'));
  const text = JSON.stringify(result);
  assert.equal(/Sun|azimuth|raHours|decDeg|"body"/.test(text), false);
});
