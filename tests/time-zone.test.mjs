import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTimeInZone, isValidTimeZone, normalizeTimeZone, timeZoneInputError } from '../js/time-zone.js';

test('valid Region/City IANA zones are accepted', () => {
  for (const zone of ['America/Toronto', 'Europe/London', 'Australia/Sydney', 'America/Argentina/Buenos_Aires', 'America/Port-au-Prince', 'Asia/Kolkata']) {
    assert.equal(normalizeTimeZone(zone), zone);
    assert.equal(isValidTimeZone(zone), true);
  }
});

test('case and surrounding spaces are corrected', () => {
  assert.equal(normalizeTimeZone('  america/toronto '), 'America/Toronto');
});

test('invalid, unsupported, and fixed-offset values are rejected', () => {
  for (const value of ['', '   ', 'Toronto', 'Mars/Olympus', 'America/Nowhere', 'UTC', 'GMT', 'utc', 'EST', 'EST5EDT',
    'Etc/GMT+5', 'Etc/UTC', '+05:00', '-04:00', 'UTC-5', 'GMT+1', 'America/Toronto/', '../etc', null, undefined, 42]) {
    assert.equal(normalizeTimeZone(value), null, String(value));
  }
});

test('rejection messages explain offsets separately', () => {
  assert.match(timeZoneInputError('UTC-5'), /Fixed offsets/);
  assert.match(timeZoneInputError('+05:00'), /Fixed offsets/);
  assert.match(timeZoneInputError('Etc/GMT+5'), /Fixed offsets/);
  assert.match(timeZoneInputError('Mars/Olympus'), /does not recognize/);
  assert.match(timeZoneInputError(''), /Enter a time zone/);
});

// Formatting uses the explicit zone, independent of the machine's own time zone.
// ICU may separate the time and AM/PM with a narrow no-break space, so spaces are normalized.
const shown = (iso, zone, locale) => formatTimeInZone(new Date(iso), zone, locale).replace(/\s/g, ' ');
test('formatting across the America/Toronto spring-forward transition (2026-03-08)', () => {
  assert.equal(shown('2026-03-08T06:59:00Z', 'America/Toronto', 'en-US'), 'Sun, 1:59 AM EST');
  assert.equal(shown('2026-03-08T07:00:00Z', 'America/Toronto', 'en-US'), 'Sun, 3:00 AM EDT');
});

test('formatting across the America/Toronto fall-back transition (2026-11-01)', () => {
  assert.equal(shown('2026-11-01T05:59:00Z', 'America/Toronto', 'en-US'), 'Sun, 1:59 AM EDT');
  assert.equal(shown('2026-11-01T06:00:00Z', 'America/Toronto', 'en-US'), 'Sun, 1:00 AM EST');
});

test('formatting across the Europe/London and Australia/Sydney transitions', () => {
  assert.equal(shown('2026-03-29T00:59:00Z', 'Europe/London', 'en-GB'), 'Sun, 00:59 GMT');
  assert.equal(shown('2026-03-29T01:00:00Z', 'Europe/London', 'en-GB'), 'Sun, 02:00 BST');
  // Sydney leaves daylight saving on 2026-04-05 at 03:00 AEDT (16:00 UTC on 4 April).
  assert.equal(shown('2026-04-04T15:59:00Z', 'Australia/Sydney', 'en-AU'), 'Sun, 2:59 am AEDT');
  assert.equal(shown('2026-04-04T16:00:00Z', 'Australia/Sydney', 'en-AU'), 'Sun, 2:00 am AEST');
});
