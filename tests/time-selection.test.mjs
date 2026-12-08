import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR_MS, MINUTE_MS, at } from './astro-fixtures.mjs';
import { formatClockInZone, instantAtZonedTime, zonedParts } from '../js/time-zone.js';
import {
  SCRUB_RANGE_MINUTES,
  SCRUB_STEP_MINUTES,
  advanceSelection,
  formatOffset,
  isLive,
  rangeEnd,
  rangeStart,
  selectedInstant,
  selectionAtInstant,
  selectionAtMinutes,
  selectionNow,
  sliderMinutes,
  tonightAt10,
} from '../js/time-selection.js';

const iso = (date) => date.toISOString();

// ------------------------------------------------------------- zoned wall time helpers

test('zonedParts reads the wall clock of the given zone, not the device zone', () => {
  assert.deepEqual(zonedParts(at('2026-12-22T21:00:00Z'), 'Europe/London'),
    { year: 2026, month: 12, day: 22, hour: 21, minute: 0, second: 0 });
  assert.deepEqual(zonedParts(at('2026-12-22T21:00:00Z'), 'Australia/Sydney'),
    { year: 2026, month: 12, day: 23, hour: 8, minute: 0, second: 0 });
  assert.deepEqual(zonedParts(at('2026-11-01T05:30:00Z'), 'America/Toronto'),
    { year: 2026, month: 11, day: 1, hour: 1, minute: 30, second: 0 });
});

test('instantAtZonedTime builds instants from the zone’s own offsets', () => {
  const instant = (parts, zone) => iso(instantAtZonedTime(parts, zone));
  assert.equal(instant({ year: 2026, month: 12, day: 22, hour: 22, minute: 0 }, 'Europe/London'), '2026-12-22T22:00:00.000Z');
  assert.equal(instant({ year: 2026, month: 6, day: 21, hour: 22, minute: 0 }, 'Europe/London'), '2026-06-21T21:00:00.000Z');
  assert.equal(instant({ year: 2026, month: 12, day: 22, hour: 22, minute: 0 }, 'Australia/Sydney'), '2026-12-22T11:00:00.000Z');
  assert.equal(instant({ year: 2026, month: 6, day: 21, hour: 22, minute: 0 }, 'Asia/Kathmandu'), '2026-06-21T16:15:00.000Z');
  // Toronto DST starts 2026-03-08: 10 PM that evening is already EDT (UTC−4).
  assert.equal(instant({ year: 2026, month: 3, day: 8, hour: 22, minute: 0 }, 'America/Toronto'), '2026-03-09T02:00:00.000Z');
  // DST ends 2026-11-01: 10 PM that evening is EST (UTC−5).
  assert.equal(instant({ year: 2026, month: 11, day: 1, hour: 22, minute: 0 }, 'America/Toronto'), '2026-11-02T03:00:00.000Z');
});

test('instantAtZonedTime: a skipped wall time is null, a repeated one is the earlier instant', () => {
  assert.equal(instantAtZonedTime({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, 'America/Toronto'), null);
  assert.equal(iso(instantAtZonedTime({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, 'America/Toronto')), '2026-11-01T05:30:00.000Z');
});

test('formatClockInZone shows the observing zone’s clock time', () => {
  const instant = at('2026-12-22T21:00:00Z');
  assert.match(formatClockInZone(instant, 'Europe/London', 'en-US'), /^9:00\sPM$/);
  assert.match(formatClockInZone(instant, 'Australia/Sydney', 'en-US'), /^8:00\sAM$/);
  assert.match(formatClockInZone(instant, 'America/Toronto', 'en-US'), /^4:00\sPM$/);
});

// ------------------------------------------------------------- range and slider

test('Now captures the exact current instant; the range ends exactly 12 hours later', () => {
  const now = at('2026-12-22T18:03:27.123Z');
  const selection = selectionNow(now);
  assert.equal(iso(selectedInstant(selection)), '2026-12-22T18:03:27.123Z');
  assert.equal(iso(rangeStart(selection)), '2026-12-22T18:03:27.123Z');
  assert.equal(iso(rangeEnd(selection)), '2026-12-23T06:03:27.123Z');
  assert.equal(SCRUB_RANGE_MINUTES, 720);
  assert.equal(isLive(selection), true);
  assert.equal(sliderMinutes(selection), 0);
  now.setTime(0);
  assert.equal(iso(selectedInstant(selection)), '2026-12-22T18:03:27.123Z', 'the captured instant is a copy');
});

test('slider endpoints and steps map to exact instants, clamped to the range', () => {
  const selection = selectionNow(at('2026-12-22T18:00:00Z'));
  assert.equal(iso(selectedInstant(selectionAtMinutes(selection, 0))), '2026-12-22T18:00:00.000Z');
  assert.equal(iso(selectedInstant(selectionAtMinutes(selection, SCRUB_STEP_MINUTES))), '2026-12-22T18:05:00.000Z');
  assert.equal(iso(selectedInstant(selectionAtMinutes(selection, 720))), '2026-12-23T06:00:00.000Z');
  assert.equal(iso(selectedInstant(selectionAtMinutes(selection, 9999))), '2026-12-23T06:00:00.000Z');
  assert.equal(iso(selectedInstant(selectionAtMinutes(selection, -30))), '2026-12-22T18:00:00.000Z');
  assert.equal(isLive(selectionAtMinutes(selection, 5)), false);
  assert.equal(isLive(selectionAtMinutes(selection, 0)), true);
  assert.throws(() => selectionAtMinutes(selection, Number.NaN), TypeError);
});

test('an exact instant is selected only inside the range', () => {
  const selection = selectionNow(at('2026-12-22T18:00:00Z'));
  assert.equal(iso(selectedInstant(selectionAtInstant(selection, at('2026-12-22T22:00:00Z')))), '2026-12-22T22:00:00.000Z');
  assert.equal(sliderMinutes(selectionAtInstant(selection, at('2026-12-22T22:02:00Z'))), 240);
  assert.equal(selectionAtInstant(selection, at('2026-12-22T17:59:59Z')), null);
  assert.equal(selectionAtInstant(selection, at('2026-12-23T06:00:01Z')), null);
  assert.notEqual(selectionAtInstant(selection, at('2026-12-23T06:00:00Z')), null);
});

test('the clock moving on: Now follows it; a plan keeps its instant until it arrives', () => {
  const start = at('2026-12-22T18:00:00Z');
  const live = advanceSelection(selectionNow(start), at('2026-12-22T18:00:30Z'));
  assert.equal(iso(selectedInstant(live.selection)), '2026-12-22T18:00:30.000Z');
  assert.equal(live.reachedPlan, false);

  const plan = selectionAtMinutes(selectionNow(start), 120);
  const later = advanceSelection(plan, at('2026-12-22T19:00:00Z'));
  assert.equal(iso(selectedInstant(later.selection)), '2026-12-22T20:00:00.000Z');
  assert.equal(iso(rangeStart(later.selection)), '2026-12-22T19:00:00.000Z');
  assert.equal(later.selection.offsetMs, HOUR_MS);
  assert.equal(later.reachedPlan, false);

  const arrived = advanceSelection(plan, at('2026-12-22T20:00:00Z'));
  assert.equal(arrived.reachedPlan, true);
  assert.equal(isLive(arrived.selection), true);
  assert.equal(iso(selectedInstant(arrived.selection)), '2026-12-22T20:00:00.000Z');
});

test('relative wording for planned times', () => {
  assert.equal(formatOffset(0), 'now');
  assert.equal(formatOffset(45 * MINUTE_MS), 'in 45 min');
  assert.equal(formatOffset(2 * HOUR_MS), 'in 2 h');
  assert.equal(formatOffset(2 * HOUR_MS + 5 * MINUTE_MS), 'in 2 h 5 min');
  assert.equal(formatOffset(12 * HOUR_MS), 'in 12 h');
});

// ------------------------------------------------------------- Tonight at 10 PM

test('Tonight at 10 PM selects 10 PM in the observing zone when it is inside the range', () => {
  const evening = selectionNow(at('2026-12-22T18:00:00Z')); // 6 PM in London
  const result = tonightAt10(evening, 'Europe/London');
  assert.equal(result.ok, true);
  assert.equal(iso(result.instant), '2026-12-22T22:00:00.000Z');

  // Same instant, Sydney observing zone: it is 5 AM there, so 10 PM tonight is 17 h away.
  assert.deepEqual(tonightAt10(evening, 'Australia/Sydney'),
    { ok: false, reason: 'beyond-range', instant: at('2026-12-23T11:00:00Z') });
});

test('Tonight at 10 PM at the edges: exactly 10 AM, exactly 10 PM, after 10 PM, after midnight', () => {
  const zone = 'Europe/London';
  assert.equal(tonightAt10(selectionNow(at('2026-12-22T10:00:00Z')), zone).ok, true, '10 AM: exactly 12 hours ahead');
  assert.equal(tonightAt10(selectionNow(at('2026-12-22T09:59:00Z')), zone).reason, 'beyond-range');
  assert.equal(tonightAt10(selectionNow(at('2026-12-22T22:00:00Z')), zone).ok, true, 'at 10 PM itself');
  const late = tonightAt10(selectionNow(at('2026-12-22T22:30:00Z')), zone);
  assert.equal(late.ok, false);
  assert.equal(late.reason, 'passed');
  assert.equal(iso(late.instant), '2026-12-22T22:00:00.000Z');
  // 1 AM: the calendar date has changed, so "tonight" is the coming evening, 21 h away.
  assert.equal(tonightAt10(selectionNow(at('2026-12-23T01:00:00Z')), zone).reason, 'beyond-range');
});

test('Tonight at 10 PM across daylight-saving changes uses the zone’s rules for that date', () => {
  // Toronto, 2026-03-08 (spring forward at 2 AM): 6 PM EDT is 22:00Z; 10 PM EDT is 02:00Z.
  const spring = tonightAt10(selectionNow(at('2026-03-08T22:00:00Z')), 'America/Toronto');
  assert.equal(iso(spring.instant), '2026-03-09T02:00:00.000Z');
  // 2026-11-01 (fall back): 6 PM EST is 23:00Z; 10 PM EST is 03:00Z.
  const fall = tonightAt10(selectionNow(at('2026-11-01T23:00:00Z')), 'America/Toronto');
  assert.equal(iso(fall.instant), '2026-11-02T03:00:00.000Z');
});

test('Tonight at 10 PM needs an observing zone and never falls back to UTC', () => {
  const selection = selectionNow(at('2026-12-22T18:00:00Z'));
  assert.deepEqual(tonightAt10(selection, null), { ok: false, reason: 'no-zone', instant: null });
  assert.deepEqual(tonightAt10(selection, ''), { ok: false, reason: 'no-zone', instant: null });
});
