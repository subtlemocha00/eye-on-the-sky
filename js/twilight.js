// Twilight and astronomical darkness. This is the only module that uses the Sun, and
// only to find when it crosses the twilight altitudes; the Sun never leaves this file as
// a position, target, or body. No DOM or storage.

import { astronomyEngine, callEngine, requireInstant, requireObserver } from './astro-core.js';
import { EVENT_SEARCH_DAYS, eventResult, searchWindowEnd } from './astro-events.js';

/**
 * Solar altitudes (degrees) that end and begin each twilight. By convention these
 * crossings are not corrected for refraction, and none is applied here.
 */
export const TWILIGHT_ALTITUDES = Object.freeze({
  civil: -6,
  nautical: -12,
  astronomical: -18,
});

const DESCENDING = -1; // dusk: the Sun sinks through the altitude
const ASCENDING = +1; // dawn: the Sun climbs through the altitude

function searchSunAltitude(engine, observer, direction, start, altitude) {
  const result = callEngine(() => engine.SearchAltitude(
    engine.Body.Sun, observer, direction, start, EVENT_SEARCH_DAYS, altitude,
  ));
  return eventResult(result, start, searchWindowEnd(start));
}

/**
 * Dusk and dawn for each twilight altitude.
 *
 * For each level, dusk is the first time within 24 hours after `start` that the Sun sinks
 * through the altitude. Dawn is the first time it climbs back through it within 24 hours
 * after that dusk (or after `start` when no dusk was found). Near the poles some crossings
 * do not happen, and are reported as not found.
 *
 * `darkness` is the headline observing window, astronomical dusk to astronomical dawn
 * (Sun below −18°); it is found only when both of those events are.
 *
 * @returns {{
 *   civil: { altitude: number, dusk: EventResult, dawn: EventResult },
 *   nautical: { altitude: number, dusk: EventResult, dawn: EventResult },
 *   astronomical: { altitude: number, dusk: EventResult, dawn: EventResult },
 *   darkness: { found: boolean, start: Date|null, end: Date|null },
 * }}
 */
export function searchTwilight(observer, start) {
  requireObserver(observer);
  requireInstant(start, 'start');
  const engine = astronomyEngine();

  const levels = {};
  for (const [name, altitude] of Object.entries(TWILIGHT_ALTITUDES)) {
    const dusk = searchSunAltitude(engine, observer, DESCENDING, start, altitude);
    const dawnStart = dusk.found ? dusk.date : start;
    const dawn = searchSunAltitude(engine, observer, ASCENDING, dawnStart, altitude);
    levels[name] = { altitude, dusk, dawn };
  }

  const { dusk, dawn } = levels.astronomical;
  const darkness = dusk.found && dawn.found
    ? { found: true, start: new Date(dusk.date.getTime()), end: new Date(dawn.date.getTime()) }
    : { found: false, start: null, end: null };

  return { ...levels, darkness };
}
