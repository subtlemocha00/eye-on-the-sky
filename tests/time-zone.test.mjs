import test from 'node:test';
import assert from 'node:assert/strict';
import { displayZoneNames, formatTimeInZone, isValidTimeZone, normalizeTimeZone, timeZoneInputError } from '../js/time-zone.js';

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

// P7: Chrome 159 writes a zero offset as "GMT+0"; it is shown as "GMT". Display only.
test('a whole "GMT+0" zone name is shown as "GMT", and nothing else changes', () => {
  assert.equal(displayZoneNames('Tue, 9:00 PM GMT+0'), 'Tue, 9:00 PM GMT');
  assert.equal(displayZoneNames('GMT+0'), 'GMT');
  for (const unchanged of [
    'Tue, 9:00 PM GMT', 'Wed, 8:00 AM GMT+11', 'Wed, 10:00 PM GMT+1', 'Tue, 2:30 AM GMT+05:30',
    'Tue, 9:00 PM GMT+0:30', 'Tue, 4:00 PM EST', 'Tue, 9:00 PM GMT-3', 'Tue, 9:00 PM UTC',
  ]) {
    assert.equal(displayZoneNames(unchanged), unchanged);
  }
});

test('London winter times read GMT and summer times keep their offset; the instant is unchanged', () => {
  const winter = new Date('2026-12-22T21:00:00Z');
  const summer = new Date('2026-07-22T21:00:00Z');
  const london = formatTimeInZone(winter, 'Europe/London', 'en-US');
  assert.equal(london, 'Tue, 9:00 PM GMT');
  assert.doesNotMatch(london, /GMT\+0\b/);
  assert.match(formatTimeInZone(summer, 'Europe/London', 'en-US'), /^Wed, 10:00 PM (BST|GMT\+1)$/);
  assert.equal(formatTimeInZone(winter, 'Australia/Sydney', 'en-US'), 'Wed, 8:00 AM GMT+11');
  assert.equal(winter.toISOString(), '2026-12-22T21:00:00.000Z');
});
