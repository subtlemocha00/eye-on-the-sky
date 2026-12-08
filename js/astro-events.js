// Rise, set, and culmination of observable bodies. Every search can find nothing;
// "nothing found" is an explicit result, never a made-up time. No DOM or storage.

import {
  astronomyEngine,
  bodyPosition,
  callEngine,
  normalizeAzimuth,
  requireFinite,
  requireInstant,
  requireObservableBody,
  requireObserver,
} from './astro-core.js';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/** Rise/set and twilight searches look this many days ahead of their start. */
export const EVENT_SEARCH_DAYS = 1;
/** Fallback culmination samples the altitude at this interval. */
export const CULMINATION_SAMPLE_MINUTES = 10;
/** Longest observing window accepted for a culmination search. */
export const MAX_CULMINATION_WINDOW_HOURS = 48;

/**
 * One event search. `date` is the event instant when found, otherwise null; the search
 * window is always reported so "nothing found" can be described truthfully.
 * @typedef {{ found: boolean, date: Date|null, searchStart: Date, searchEnd: Date }} EventResult
 */

/**
 * Converts an engine AstroTime-or-null into an EventResult for [searchStart, searchEnd].
 * An event outside that window, or without a valid instant, counts as not found.
 */
export function eventResult(astroTime, searchStart, searchEnd) {
  const start = new Date(searchStart.getTime());
  const end = new Date(searchEnd.getTime());
  const time = astroTime?.date instanceof Date ? astroTime.date.getTime() : Number.NaN;
  if (!Number.isFinite(time) || time < start.getTime() || time > end.getTime()) {
    return { found: false, date: null, searchStart: start, searchEnd: end };
  }
  return { found: true, date: new Date(time), searchStart: start, searchEnd: end };
}

export function searchWindowEnd(start, days = EVENT_SEARCH_DAYS) {
  return new Date(start.getTime() + days * MS_PER_DAY);
}

/**
 * Next rise and next set of a body within 24 hours after `start`.
 * A missing event only means none occurred in this search; it does not by itself show
 * that the body is always up or never rises.
 * @returns {{ body: string, rise: EventResult, set: EventResult }}
 */
export function searchRiseSet(body, observer, start) {
  requireObservableBody(body);
  requireObserver(observer);
  requireInstant(start, 'start');
  const engine = astronomyEngine();
  const end = searchWindowEnd(start);

  const rise = callEngine(() => engine.SearchRiseSet(body, observer, +1, start, EVENT_SEARCH_DAYS));
  const set = callEngine(() => engine.SearchRiseSet(body, observer, -1, start, EVENT_SEARCH_DAYS));
  return {
    body,
    rise: eventResult(rise, start, end),
    set: eventResult(set, start, end),
  };
}

/** Checks an observing window: it must end after it starts and last at most 48 hours. */
export function requireObservingWindow(windowStart, windowEnd) {
  requireInstant(windowStart, 'windowStart');
  requireInstant(windowEnd, 'windowEnd');
  const length = windowEnd.getTime() - windowStart.getTime();
  if (length <= 0) {
    throw new RangeError('The observing window must end after it starts.');
  }
  if (length > MAX_CULMINATION_WINDOW_HOURS * 60 * MS_PER_MINUTE) {
    throw new RangeError(`The observing window must be at most ${MAX_CULMINATION_WINDOW_HOURS} hours long.`);
  }
}

/**
 * Highest of the positions sampled in [windowStart, windowEnd]: every 10 minutes from the
 * start, plus the end itself. `positionAt(date)` gives `{ date, azimuth, altitude }`.
 * Deterministic; the earliest sample wins a tie.
 */
export function highestSample(windowStart, windowEnd, positionAt) {
  const step = CULMINATION_SAMPLE_MINUTES * MS_PER_MINUTE;
  const times = [];
  for (let t = windowStart.getTime(); t < windowEnd.getTime(); t += step) {
    times.push(t);
  }
  times.push(windowEnd.getTime());

  let best = null;
  for (const t of times) {
    const position = positionAt(new Date(t));
    if (best === null || position.altitude > best.altitude) {
      best = position;
    }
  }
  return { date: new Date(best.date.getTime()), azimuth: best.azimuth, altitude: best.altitude };
}

/**
 * Highest sampled position in [windowStart, windowEnd]: altitude every 10 minutes from
 * the start, plus the end itself. Deterministic; the earliest sample wins a tie.
 * @returns {{ date: Date, azimuth: number, altitude: number }}
 */
export function sampleHighestPosition(body, observer, windowStart, windowEnd) {
  requireObservableBody(body);
  requireObserver(observer);
  requireObservingWindow(windowStart, windowEnd);
  return highestSample(windowStart, windowEnd, (date) => bodyPosition(body, date, observer));
}

/** A culmination event from `search()` (an engine SearchHourAngle call) inside the window, or null. */
function hourAngleCulmination(search, windowStart, windowEnd) {
  let event;
  try {
    event = search();
  } catch {
    return null;
  }
  const time = event?.time?.date instanceof Date ? event.time.date.getTime() : Number.NaN;
  const altitude = event?.hor?.altitude;
  const azimuth = event?.hor?.azimuth;
  if (
    !Number.isFinite(time) || !Number.isFinite(altitude) || !Number.isFinite(azimuth)
    || time < windowStart.getTime() || time > windowEnd.getTime()
  ) {
    return null;
  }
  return { date: new Date(time), azimuth: normalizeAzimuth(azimuth), altitude };
}

/**
 * The culmination rule of findCulmination for any target, given two calculations for it:
 * `searchHourAngle()` (the engine's hour-angle-0 search from windowStart, or null when the
 * engine has none) and `positionAt(date)`. The caller checks the window.
 * @returns {{ status: 'found'|'below-horizon', method: 'hour-angle'|'sampled',
 *   date: Date|null, azimuth: number|null, altitude: number|null }}
 */
export function culminationWithin(windowStart, windowEnd, { searchHourAngle, positionAt }) {
  const transit = searchHourAngle === null ? null : hourAngleCulmination(searchHourAngle, windowStart, windowEnd);
  if (transit !== null && transit.altitude > 0) {
    return { status: 'found', method: 'hour-angle', ...transit };
  }

  const highest = highestSample(windowStart, windowEnd, positionAt);
  if (requireFinite(highest.altitude, 'altitude') > 0) {
    return { status: 'found', method: 'sampled', ...highest };
  }
  return { status: 'below-horizon', method: 'sampled', date: null, azimuth: null, altitude: null };
}

/**
 * Best (highest) moment for a body within an explicit observing window.
 *
 * Uses the engine's culmination (hour angle 0) when it falls inside the window with the
 * body above the horizon (method "hour-angle"). Otherwise samples the altitude every
 * 10 minutes across the window and takes the maximum (method "sampled"). When the body
 * stays at or below the horizon for the whole window, status is "below-horizon" and no
 * time is given.
 *
 * @returns {{ body: string, windowStart: Date, windowEnd: Date,
 *   status: 'found'|'below-horizon', method: 'hour-angle'|'sampled',
 *   date: Date|null, azimuth: number|null, altitude: number|null }}
 */
export function findCulmination(body, observer, windowStart, windowEnd) {
  requireObservableBody(body);
  requireObserver(observer);
  requireObservingWindow(windowStart, windowEnd);
  const engine = astronomyEngine();

  return {
    body,
    windowStart: new Date(windowStart.getTime()),
    windowEnd: new Date(windowEnd.getTime()),
    ...culminationWithin(windowStart, windowEnd, {
      searchHourAngle: typeof engine.SearchHourAngle === 'function'
        ? () => engine.SearchHourAngle(body, observer, 0, windowStart, +1)
        : null,
      positionAt: (date) => bodyPosition(body, date, observer),
    }),
  };
}
