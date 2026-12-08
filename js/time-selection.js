// The selected instant for the sky list, details, and pointing plans. Pure functions on
// plain values: the instant is always an explicit epoch-millisecond count captured from a
// Date, never parsed from a local-time string. No DOM, storage, or astronomy.

import { instantAtZonedTime, zonedParts } from './time-zone.js';

const MINUTE_MS = 60_000;

/** The scrubber covers the captured current instant through this many minutes ahead. */
export const SCRUB_RANGE_MINUTES = 12 * 60;
/** Slider steps are this many minutes. */
export const SCRUB_STEP_MINUTES = 5;
/** "Tonight at 10 PM" is this wall-clock hour in the observing time zone. */
export const TONIGHT_HOUR = 22;

const RANGE_MS = SCRUB_RANGE_MINUTES * MINUTE_MS;

function requireMs(value, name) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite time in milliseconds`);
  }
  return value;
}

function instantMs(date, name) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError(`${name} must be a valid Date`);
  }
  return date.getTime();
}

/**
 * A selection: `baseMs` is the captured current instant (the start of the range) and
 * `offsetMs` how far ahead of it the selected instant is, from 0 to 12 hours.
 * @typedef {{ baseMs: number, offsetMs: number }} TimeSelection
 */

/** "Now": the range starts at this captured instant and nothing is added to it. */
export function selectionNow(now) {
  return Object.freeze({ baseMs: instantMs(now, 'now'), offsetMs: 0 });
}

/** The selection at a slider position, in minutes after the range start (clamped to the range). */
export function selectionAtMinutes(selection, minutes) {
  requireMs(minutes, 'minutes');
  const clamped = Math.min(Math.max(minutes, 0), SCRUB_RANGE_MINUTES);
  return Object.freeze({ baseMs: selection.baseMs, offsetMs: clamped * MINUTE_MS });
}

/** The selection at an exact instant, or null when it falls outside the current range. */
export function selectionAtInstant(selection, instant) {
  const offsetMs = instantMs(instant, 'instant') - selection.baseMs;
  if (offsetMs < 0 || offsetMs > RANGE_MS) return null;
  return Object.freeze({ baseMs: selection.baseMs, offsetMs });
}

export function selectedInstant(selection) {
  return new Date(selection.baseMs + selection.offsetMs);
}

export function rangeStart(selection) {
  return new Date(selection.baseMs);
}

export function rangeEnd(selection) {
  return new Date(selection.baseMs + RANGE_MS);
}

/** True when the selection is the current instant rather than a planned future one. */
export function isLive(selection) {
  return selection.offsetMs === 0;
}

/** Nearest slider position, in whole steps of minutes. */
export function sliderMinutes(selection) {
  return Math.round(selection.offsetMs / (SCRUB_STEP_MINUTES * MINUTE_MS)) * SCRUB_STEP_MINUTES;
}

/**
 * Moves the range forward to a new current instant. A live selection follows the clock.
 * A planned selection keeps its exact instant; once that instant is reached it becomes live.
 * @returns {{ selection: TimeSelection, reachedPlan: boolean }}
 */
export function advanceSelection(selection, now) {
  const nowMs = instantMs(now, 'now');
  if (isLive(selection)) {
    return { selection: selectionNow(now), reachedPlan: false };
  }
  const selectedMs = selection.baseMs + selection.offsetMs;
  if (selectedMs <= nowMs) {
    return { selection: selectionNow(now), reachedPlan: true };
  }
  // selectedMs - nowMs is positive and never more than the original 12-hour offset.
  return { selection: Object.freeze({ baseMs: nowMs, offsetMs: selectedMs - nowMs }), reachedPlan: false };
}

/**
 * "Tonight at 10 PM": 10:00 PM on the observing zone's current calendar date, built from
 * the zone's own rules. It is offered only when it lies inside the current 12-hour range:
 * - before 10 AM local time it is more than 12 hours away ('beyond-range');
 * - from 10 PM to midnight it has already passed ('passed');
 * - without an observing time zone there is no local 10 PM ('no-zone');
 * - if the zone skips 10 PM that day, there is no such time ('no-such-time').
 * The range is never moved and a past instant is never selected.
 * @returns {{ ok: true, instant: Date } | { ok: false, reason: string, instant: Date|null }}
 */
export function tonightAt10(selection, timeZone) {
  if (typeof timeZone !== 'string' || timeZone === '') {
    return { ok: false, reason: 'no-zone', instant: null };
  }
  const today = zonedParts(new Date(selection.baseMs), timeZone);
  const instant = instantAtZonedTime(
    { year: today.year, month: today.month, day: today.day, hour: TONIGHT_HOUR, minute: 0 },
    timeZone,
  );
  if (instant === null) return { ok: false, reason: 'no-such-time', instant: null };
  const offsetMs = instant.getTime() - selection.baseMs;
  if (offsetMs < 0) return { ok: false, reason: 'passed', instant };
  if (offsetMs > RANGE_MS) return { ok: false, reason: 'beyond-range', instant };
  return { ok: true, instant };
}

/** "in 2 h 5 min", "in 45 min", or "now" for a planned offset in milliseconds. */
export function formatOffset(offsetMs) {
  const minutes = Math.round(requireMs(offsetMs, 'offset') / MINUTE_MS);
  if (minutes <= 0) return 'now';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `in ${rest} min`;
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${rest} min`;
}
