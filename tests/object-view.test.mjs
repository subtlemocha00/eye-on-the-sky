import test from 'node:test';
import assert from 'node:assert/strict';
import { at } from './astro-fixtures.mjs';
import { formatTimeInZone } from '../js/time-zone.js';
import {
  altitudeText,
  azimuthText,
  bestText,
  eventText,
  eventsNote,
  guidanceReference,
  magnitudeText,
} from '../js/object-view.js';
import { parseRoute } from '../js/router.js';
import { bodyFromId } from '../js/sky.js';

const fmtIn = (timeZone) => ({ full: (date) => formatTimeInZone(date, timeZone, 'en-US') });
const found = (iso) => ({ found: true, date: at(iso), searchStart: at('2026-01-01T00:00:00Z'), searchEnd: at('2026-01-02T00:00:00Z') });
const none = { found: false, date: null, searchStart: at('2026-01-01T00:00:00Z'), searchEnd: at('2026-01-02T00:00:00Z') };
const BAD = /Invalid Date|NaN|Infinity|undefined|null/;

// ------------------------------------------------------------- detail values

test('altitude, azimuth, and magnitude text carry units and plain meaning', () => {
  assert.equal(altitudeText(58.44), '58.4° above the horizon');
  assert.equal(altitudeText(-12.34), '12.3° below the horizon');
  assert.equal(altitudeText(0.02), '0.0° (on the horizon)');
  assert.equal(azimuthText(131.56), '131.6° (south-east)');
  assert.equal(azimuthText(359.97), '0.0° (north)');
  assert.equal(magnitudeText(-2.43), 'Magnitude −2.4 (lower is brighter)');
  assert.equal(magnitudeText(5.71), 'Magnitude 5.7 (lower is brighter)');
  assert.equal(magnitudeText(null), 'Not available');
  assert.equal(magnitudeText(Number.NaN), 'Not available');
  assert.equal(magnitudeText(Infinity), 'Not available');
});

test('event times are shown in the observing zone, across both DST changes', () => {
  // Toronto: 2026-03-08 springs forward at 2 AM; 2026-11-01 falls back at 2 AM.
  assert.equal(eventText(found('2026-03-08T06:59:00Z'), fmtIn('America/Toronto')), 'Sun, 1:59 AM EST');
  assert.equal(eventText(found('2026-03-08T07:01:00Z'), fmtIn('America/Toronto')), 'Sun, 3:01 AM EDT');
  assert.equal(eventText(found('2026-11-01T05:59:00Z'), fmtIn('America/Toronto')), 'Sun, 1:59 AM EDT');
  assert.equal(eventText(found('2026-11-01T06:01:00Z'), fmtIn('America/Toronto')), 'Sun, 1:01 AM EST');
  // The same instant in another observing zone, never the machine's own zone or UTC.
  assert.equal(eventText(found('2026-12-22T21:00:00Z'), fmtIn('Australia/Sydney')), 'Wed, 8:00 AM GMT+11');
});

test('missing events read as honest statements, never as an invalid time', () => {
  const fmt = fmtIn('Europe/London');
  assert.equal(eventText(none, fmt), 'None in the 24 hours after the selected time');
  assert.equal(eventText(null, fmt), 'Couldn’t be calculated');
  const circumpolar = { altitude: 8.5, rise: none, set: none };
  const neverRises = { altitude: -8.2, rise: none, set: none };
  assert.equal(eventsNote(circumpolar), 'It stays above the horizon for the whole 24 hours after the selected time.');
  assert.equal(eventsNote(neverRises), 'It stays below the horizon for the whole 24 hours after the selected time.');
  assert.equal(eventsNote({ altitude: 10, rise: none, set: found('2026-12-22T23:00:00Z') }), 'Rise and set are the next ones after the selected time.');
  assert.equal(eventsNote({ altitude: 10, rise: null, set: null }), 'Rise and set are the next ones after the selected time.');
  for (const text of [eventText(none, fmt), eventText(null, fmt), eventsNote(circumpolar), eventsNote(neverRises)]) {
    assert.doesNotMatch(text, BAD);
  }
});

test('highest point text: found, below the horizon all along, or not calculable', () => {
  const fmt = fmtIn('Europe/London');
  assert.equal(bestText({ status: 'found', date: at('2026-12-23T03:50:00Z'), altitude: 51.9 }, fmt), 'Wed, 3:50 AM GMT, 52° up');
  assert.equal(bestText({ status: 'found', date: at('2026-12-23T03:50:00Z'), altitude: 0.3 }, fmt), 'Wed, 3:50 AM GMT, less than 1° up');
  assert.equal(bestText({ status: 'below-horizon', date: null, altitude: null }, fmt), 'Not above the horizon in the next 12 hours');
  assert.equal(bestText(null, fmt), 'Couldn’t be calculated');
});

test('guidance uses the stored reference numbers unchanged', () => {
  const stored = Object.freeze({ mode: 'object', body: 'Saturn', azimuth: 225.47, altitude: 30.2, capturedAtMs: 1 });
  assert.deepEqual(guidanceReference(stored), { mode: 'object', name: 'Saturn', azimuth: 225.47, altitude: 30.2 });
  assert.deepEqual(guidanceReference({ mode: 'north', confirmedAtMs: 1 }), { mode: 'north' });
});

// ------------------------------------------------------------- routes

test('routes: details only for allowlisted object ids; everything else is home', () => {
  const accept = (name, param) => name === 'object' && bodyFromId(param) !== null;
  assert.deepEqual(parseRoute('#object/jupiter', accept), { name: 'object', param: 'jupiter', key: 'object/jupiter' });
  assert.deepEqual(parseRoute('#pointing', accept), { name: 'pointing', param: null, key: 'pointing' });
  assert.deepEqual(parseRoute('#settings', accept), { name: 'settings', param: null, key: 'settings' });
  assert.deepEqual(parseRoute('', accept), { name: '', param: null, key: '' });
  for (const hash of ['#object/sun', '#object/Sun', '#object/', '#object', '#object/jupiter/x', '#pointing/moon', '#help/x', '#nope', '#__proto__', '#constructor']) {
    assert.deepEqual(parseRoute(hash, accept), { name: '', param: null, key: '' }, hash);
  }
});
