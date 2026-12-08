// DST and time-zone fixtures: astronomy runs on exact instants; the observing zone only
// changes how those instants are displayed (through the P1 formatTimeInZone helper).

import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, MINUTE_MS, SITES, at } from './astro-fixtures.mjs';
import { bodyPosition, createObserver } from '../js/astro-core.js';
import { searchRiseSet } from '../js/astro-events.js';
import { searchTwilight } from '../js/twilight.js';
import { formatTimeInZone } from '../js/time-zone.js';

let engine;
const originalTz = process.env.TZ;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
});
afterEach(() => {
  globalThis.Astronomy = engine;
});
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ICU may separate time and AM/PM with a narrow no-break space.
const shown = (date, zone) => formatTimeInZone(date, zone, 'en-US').replace(/\s/g, ' ');

/**
 * Independent oracle for the local display: shift the UTC instant by the offset the
 * zone's published rules give for it, then read the clock with UTC getters.
 */
function expectedDisplay(date, offsetHours, abbreviation) {
  const local = new Date(date.getTime() + offsetHours * HOUR_MS);
  const hour24 = local.getUTCHours();
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const minute = String(local.getUTCMinutes()).padStart(2, '0');
  return `${WEEKDAYS[local.getUTCDay()]}, ${hour12}:${minute} ${hour24 < 12 ? 'AM' : 'PM'} ${abbreviation}`;
}

function dawnAfter(observer, iso) {
  const dawn = searchTwilight(observer, at(iso)).astronomical.dawn;
  assert.equal(dawn.found, true);
  return dawn.date;
}

// --------------------------------------------------- instant invariance

test('one instant written with different UTC offsets gives identical positions', () => {
  const observer = createObserver(SITES.toronto);
  const spellings = ['2026-03-08T06:59:00Z', '2026-03-08T01:59:00-05:00', '2026-03-08T07:59:00+01:00', '2026-03-08T17:59:00+11:00'];
  const results = spellings.map((iso) => bodyPosition('Moon', new Date(iso), observer));
  for (const result of results.slice(1)) assert.deepEqual(result, results[0]);
});

test('positions and events do not depend on the machine time zone', () => {
  const observer = createObserver(SITES.sydney);
  const instant = at('2026-04-04T16:30:00Z'); // during Sydney's repeated 02:00–03:00 hour
  const outputs = [];
  for (const zone of ['UTC', 'America/Toronto', 'Australia/Sydney', 'Asia/Kathmandu']) {
    process.env.TZ = zone; // Node applies this to Date at once
    outputs.push({
      zone,
      offset: new Date('2026-01-15T12:00:00Z').getTimezoneOffset(),
      position: bodyPosition('Jupiter', instant, observer),
      riseSet: searchRiseSet('Moon', observer, instant),
      twilight: searchTwilight(observer, instant),
    });
  }
  assert.deepEqual(outputs.map((output) => output.offset), [0, 300, -660, -345], 'the machine zone really changed');
  for (const output of outputs.slice(1)) {
    assert.deepEqual(output.position, outputs[0].position, output.zone);
    assert.deepEqual(output.riseSet, outputs[0].riseSet, output.zone);
    assert.deepEqual(output.twilight, outputs[0].twilight, output.zone);
  }
});

test('the engine receives the caller\'s instant unshifted', () => {
  const seen = [];
  globalThis.Astronomy = { ...engine, Equator: (body, date, ...rest) => { seen.push(date); return engine.Equator(body, date, ...rest); } };
  const instant = new Date('2026-11-01T01:30:00-04:00'); // the first of Toronto's two 1:30 AMs
  bodyPosition('Saturn', instant, createObserver(SITES.toronto));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].getTime(), Date.parse('2026-11-01T05:30:00Z'));
});

test('positions move smoothly across a DST change: no one-hour jump', () => {
  const observer = createObserver(SITES.toronto);
  // 06:59Z is 1:59 AM EST; 07:01Z is 3:01 AM EDT. Two real minutes apart.
  const before = bodyPosition('Jupiter', at('2026-03-08T06:59:00Z'), observer);
  const after = bodyPosition('Jupiter', at('2026-03-08T07:01:00Z'), observer);
  const anHourLater = bodyPosition('Jupiter', at('2026-03-08T07:59:00Z'), observer);
  const gap = (a, b) => Math.abs((((a.azimuth - b.azimuth) % 360) + 540) % 360 - 180) + Math.abs(a.altitude - b.altitude);
  assert.ok(gap(before, after) < 1.5, `two minutes moved ${gap(before, after)}°`);
  assert.ok(gap(before, anHourLater) > 5, 'an hour really does move it further');
});

// ------------------------------------------- display in the observing zone

test('America/Toronto spring forward (2026-03-08): EST before, EDT after', () => {
  assert.equal(shown(at('2026-03-08T06:59:00Z'), 'America/Toronto'), 'Sun, 1:59 AM EST');
  assert.equal(shown(at('2026-03-08T07:01:00Z'), 'America/Toronto'), 'Sun, 3:01 AM EDT');

  const observer = createObserver(SITES.toronto);
  const saturdayDawn = dawnAfter(observer, '2026-03-06T17:00:00Z');
  const sundayDawn = dawnAfter(observer, '2026-03-07T17:00:00Z');
  assert.equal(shown(saturdayDawn, 'America/Toronto'), expectedDisplay(saturdayDawn, -5, 'EST'));
  assert.equal(shown(sundayDawn, 'America/Toronto'), expectedDisplay(sundayDawn, -4, 'EDT'));
  assert.equal(shown(sundayDawn, 'America/Toronto'), 'Sun, 6:06 AM EDT');
  // A day apart in real time (dawn comes ~2 minutes earlier), yet the clock reads ~an hour later.
  const realGap = sundayDawn - saturdayDawn;
  assert.ok(realGap < 24 * HOUR_MS && realGap > 24 * HOUR_MS - 5 * MINUTE_MS, String(realGap));
});

test('America/Toronto fall back (2026-11-01): EDT before, EST after', () => {
  assert.equal(shown(at('2026-11-01T05:59:00Z'), 'America/Toronto'), 'Sun, 1:59 AM EDT');
  assert.equal(shown(at('2026-11-01T06:01:00Z'), 'America/Toronto'), 'Sun, 1:01 AM EST');

  const observer = createObserver(SITES.toronto);
  const twilight = searchTwilight(observer, at('2026-10-31T16:00:00Z'));
  const { dusk, dawn } = twilight.astronomical;
  assert.equal(shown(dusk.date, 'America/Toronto'), expectedDisplay(dusk.date, -4, 'EDT'));
  assert.equal(shown(dawn.date, 'America/Toronto'), expectedDisplay(dawn.date, -5, 'EST'));
  assert.equal(shown(dusk.date, 'America/Toronto'), 'Sat, 7:46 PM EDT');
  assert.equal(shown(dawn.date, 'America/Toronto'), 'Sun, 5:16 AM EST');
  // The night includes the repeated hour: 10.5 h of real time, though the clocks show 9.5 h.
  const hours = (dawn.date - dusk.date) / HOUR_MS;
  assert.ok(hours > 10.4 && hours < 10.6, String(hours));
});

test('Europe/London transitions (2026-03-29 and 2026-10-25)', () => {
  assert.equal(shown(at('2026-03-29T00:59:00Z'), 'Europe/London'), 'Sun, 12:59 AM GMT');
  assert.equal(shown(at('2026-03-29T01:00:00Z'), 'Europe/London'), 'Sun, 2:00 AM GMT+1');
  assert.equal(shown(at('2026-10-25T00:59:00Z'), 'Europe/London'), 'Sun, 1:59 AM GMT+1');
  assert.equal(shown(at('2026-10-25T01:00:00Z'), 'Europe/London'), 'Sun, 1:00 AM GMT');

  const observer = createObserver(SITES.greenwich);
  const spring = searchTwilight(observer, at('2026-03-28T12:00:00Z')).astronomical;
  assert.equal(shown(spring.dusk.date, 'Europe/London'), expectedDisplay(spring.dusk.date, 0, 'GMT'));
  assert.equal(shown(spring.dawn.date, 'Europe/London'), expectedDisplay(spring.dawn.date, 1, 'GMT+1'));
  const autumn = searchTwilight(observer, at('2026-10-24T12:00:00Z')).astronomical;
  assert.equal(shown(autumn.dusk.date, 'Europe/London'), expectedDisplay(autumn.dusk.date, 1, 'GMT+1'));
  assert.equal(shown(autumn.dawn.date, 'Europe/London'), expectedDisplay(autumn.dawn.date, 0, 'GMT'));
});

test('Australia/Sydney transitions and a local date that differs from the UTC date', () => {
  // DST ends 2026-04-05 03:00 AEDT (16:00Z on the 4th); starts 2026-10-04 02:00 AEST (16:00Z on the 3rd).
  assert.equal(shown(at('2026-04-04T15:59:00Z'), 'Australia/Sydney'), 'Sun, 2:59 AM GMT+11');
  assert.equal(shown(at('2026-04-04T16:00:00Z'), 'Australia/Sydney'), 'Sun, 2:00 AM GMT+10');
  assert.equal(shown(at('2026-10-03T15:59:00Z'), 'Australia/Sydney'), 'Sun, 1:59 AM GMT+10');
  assert.equal(shown(at('2026-10-03T16:00:00Z'), 'Australia/Sydney'), 'Sun, 3:00 AM GMT+11');

  const observer = createObserver(SITES.sydney);
  const autumn = searchTwilight(observer, at('2026-04-04T02:00:00Z')).astronomical;
  assert.equal(shown(autumn.dusk.date, 'Australia/Sydney'), expectedDisplay(autumn.dusk.date, 11, 'GMT+11'));
  assert.equal(shown(autumn.dawn.date, 'Australia/Sydney'), expectedDisplay(autumn.dawn.date, 10, 'GMT+10'));
  // That dawn is still Saturday in UTC but already Sunday morning in Sydney.
  assert.equal(autumn.dawn.date.getUTCDay(), 6);
  assert.equal(shown(autumn.dawn.date, 'Australia/Sydney'), 'Sun, 4:47 AM GMT+10');

  const spring = searchTwilight(observer, at('2026-10-03T02:00:00Z')).astronomical;
  assert.equal(shown(spring.dawn.date, 'Australia/Sydney'), expectedDisplay(spring.dawn.date, 11, 'GMT+11'));
});

test('the same event shows differently per observing zone but is one instant', () => {
  const dusk = searchTwilight(createObserver(SITES.sydney), at('2026-12-30T00:00:00Z')).astronomical.dusk.date;
  const inSydney = shown(dusk, 'Australia/Sydney');
  const inToronto = shown(dusk, 'America/Toronto');
  assert.equal(inSydney, expectedDisplay(dusk, 11, 'GMT+11'));
  assert.equal(inToronto, expectedDisplay(dusk, -5, 'EST'));
  assert.notEqual(inSydney, inToronto);
});
