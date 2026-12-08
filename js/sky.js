// The sky list's data: the Moon and planets for one observer, selected instant, and
// 12-hour range, built only from the P2 calculation modules. Pure: no DOM or storage.
// The Sun is never part of it; OBSERVABLE_BODIES is the allowlist.

import { OBSERVABLE_BODIES, bodyIllumination, bodyPosition, isObservableBody } from './astro-core.js';
import { findCulmination, searchRiseSet } from './astro-events.js';

export const SKY_SORTS = Object.freeze({
  altitude: 'Highest',
  magnitude: 'Brightest',
  best: 'Best time',
});

/** Highest first: objects high in the sky are clearest and easiest to find. */
export const DEFAULT_SKY_SORT = 'altitude';

/** URL-safe id for a body, e.g. "jupiter". */
export function bodyId(body) {
  return body.toLowerCase();
}

/** The observable body for an id, or null (an unknown id, or anything not allowlisted). */
export function bodyFromId(id) {
  if (typeof id !== 'string') return null;
  const body = OBSERVABLE_BODIES.find((name) => bodyId(name) === id);
  return body !== undefined && isObservableBody(body) ? body : null;
}

export function bodyType(body) {
  return body === 'Moon' ? 'Earth’s moon' : 'Planet';
}

// A value the engine could not provide is reported as missing, never invented.
function attempt(calculate) {
  try {
    return calculate();
  } catch (error) {
    console.warn('Eye on the Sky: a value could not be calculated.', error);
    return null;
  }
}

/**
 * One body at the selected instant.
 * @returns {{ id: string, body: string, name: string, type: string,
 *   azimuth: number, altitude: number, magnitude: number|null,
 *   state: 'up'|'rising'|'down', rise: object|null, set: object|null, best: object|null }}
 *   state: 'up' when above the horizon at the selected instant; 'rising' when below it but
 *   rising before the range ends; otherwise 'down'. rise/set: the next events within 24 hours
 *   after the selected instant (astro-events EventResult), or null if they could not be
 *   calculated. best: the highest point within the 12-hour range (findCulmination result).
 */
export function skyEntry(body, { observer, selected, rangeStart, rangeEnd }) {
  const position = bodyPosition(body, selected, observer);
  const brightness = attempt(() => bodyIllumination(body, selected));
  const events = attempt(() => searchRiseSet(body, observer, selected));
  const best = attempt(() => findCulmination(body, observer, rangeStart, rangeEnd));

  let state = 'down';
  if (position.altitude > 0) {
    state = 'up';
  } else if (events?.rise.found && events.rise.date.getTime() <= rangeEnd.getTime()) {
    state = 'rising';
  }

  return {
    id: bodyId(body),
    body,
    name: body,
    type: bodyType(body),
    azimuth: position.azimuth,
    altitude: position.altitude,
    magnitude: brightness === null ? null : brightness.magnitude,
    state,
    rise: events === null ? null : events.rise,
    set: events === null ? null : events.set,
    best,
  };
}

/** Every observable body at the selected instant (never the Sun). */
export function skySnapshot(context) {
  return OBSERVABLE_BODIES.map((body) => skyEntry(body, context));
}

const listOrder = (entry) => OBSERVABLE_BODIES.indexOf(entry.body);

function missingLast(a, b) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

const bestTime = (entry) => (entry.best?.status === 'found' ? entry.best.date.getTime() : null);

const COMPARATORS = {
  altitude: (a, b) => b.altitude - a.altitude,
  magnitude: (a, b) => missingLast(a.magnitude, b.magnitude),
  best: (a, b) => missingLast(bestTime(a), bestTime(b)),
};

/**
 * A sorted copy. Missing magnitudes or best times go last; ties keep the list order.
 * An unknown key falls back to the default sort.
 */
export function sortSkyEntries(entries, key) {
  const compare = COMPARATORS[key] ?? COMPARATORS[DEFAULT_SKY_SORT];
  return [...entries].sort((a, b) => compare(a, b) || listOrder(a) - listOrder(b));
}

/**
 * Splits a snapshot for display: objects up now in the chosen order, objects rising later in
 * order of rising, and objects that stay below the horizon for the rest of the range.
 */
export function groupSkyEntries(entries, sortKey) {
  return {
    up: sortSkyEntries(entries.filter((entry) => entry.state === 'up'), sortKey),
    rising: entries
      .filter((entry) => entry.state === 'rising')
      .sort((a, b) => a.rise.date.getTime() - b.rise.date.getTime() || listOrder(a) - listOrder(b)),
    down: entries.filter((entry) => entry.state === 'down'),
  };
}
