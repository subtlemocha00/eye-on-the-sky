// The sky list's data: the Moon, planets, and catalog objects for one observer, selected
// instant, and 12-hour range, built only from the calculation modules. Pure: no DOM or storage.
// The Sun is never part of it: OBSERVABLE_BODIES is the allowlist for solar-system bodies and
// the catalog rejects solar-system names.

import { OBSERVABLE_BODIES, bodyIllumination, bodyPosition, isObservableBody } from './astro-core.js';
import { findCulmination, searchRiseSet } from './astro-events.js';
import { DEEP_SKY_TYPES } from './catalog.js';
import { fixedObjectsSky } from './fixed-objects.js';
import { moonInterference } from './moon-interference.js';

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

/** Plain-language labels for catalog types. */
export const FIXED_TYPE_LABELS = Object.freeze({
  star: 'Star',
  constellation: 'Constellation guide star',
  nebula: 'Nebula',
  cluster: 'Star cluster',
  galaxy: 'Galaxy',
});

/**
 * The sky list's groups: the Moon and planets, then the catalog by kind. A constellation is
 * listed by one real guide star (its anchor), never an invented centre.
 */
export const SKY_CATEGORIES = Object.freeze({
  planets: (entry) => entry.kind === 'body',
  deepSky: (entry) => entry.kind === 'fixed' && DEEP_SKY_TYPES.includes(entry.catalogType),
  stars: (entry) => entry.kind === 'fixed' && entry.catalogType === 'star',
  constellations: (entry) => entry.kind === 'fixed' && entry.catalogType === 'constellation',
});

function skyState(altitude, rise, rangeEnd) {
  if (altitude > 0) return 'up';
  if (rise?.found && rise.date.getTime() <= rangeEnd.getTime()) return 'rising';
  return 'down';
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
 * @returns {{ id: string, kind: 'body', body: string, name: string, type: string, order: number,
 *   azimuth: number, altitude: number, raHours: number, decDeg: number,
 *   magnitude: number|null, phaseFraction: number|null,
 *   state: 'up'|'rising'|'down', rise: object|null, set: object|null, best: object|null }}
 *   raHours/decDeg: equator of date at the selected instant.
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

  return {
    id: bodyId(body),
    kind: 'body',
    body,
    name: body,
    type: bodyType(body),
    order: OBSERVABLE_BODIES.indexOf(body),
    azimuth: position.azimuth,
    altitude: position.altitude,
    raHours: position.raHours,
    decDeg: position.decDeg,
    magnitude: brightness === null ? null : brightness.magnitude,
    phaseFraction: brightness === null ? null : brightness.phaseFraction,
    state: skyState(position.altitude, events?.rise ?? null, rangeEnd),
    rise: events === null ? null : events.rise,
    set: events === null ? null : events.set,
    best,
  };
}

/**
 * One catalog object, from the plain values fixedObjectsSky calculated for it.
 * `object` is kept as a reference so details and pointing can use the validated entry.
 */
function fixedEntry(object, result, order, rangeEnd) {
  return {
    id: object.id,
    kind: 'fixed',
    body: null,
    object,
    name: object.name,
    type: FIXED_TYPE_LABELS[object.type],
    catalogType: object.type,
    order,
    azimuth: result.position.azimuth,
    altitude: result.position.altitude,
    raHours: result.position.raHours,
    decDeg: result.position.decDeg,
    magnitude: object.mag,
    phaseFraction: null,
    constellation: object.constellation,
    note: object.note,
    anchorStar: object.anchorStar,
    nakedEye: object.nakedEye,
    telescope: object.telescope,
    state: skyState(result.position.altitude, result.rise, rangeEnd),
    rise: result.rise,
    set: result.set,
    best: result.best,
  };
}

/**
 * Every observable body (never the Sun), then each catalog object in catalog order, at the
 * selected instant. Each entry also says whether the Moon may wash it out (`moon`, from
 * moon-interference.js), using the Moon's position at the same instant.
 * `context.catalog`: validated catalog objects (default none).
 */
export function skySnapshot({ catalog = [], ...context }) {
  const bodies = OBSERVABLE_BODIES.map((body) => skyEntry(body, context));
  const fixed = fixedObjectsSky(catalog, context)
    .map((result, index) => fixedEntry(catalog[index], result, OBSERVABLE_BODIES.length + index, context.rangeEnd));
  const moon = bodies.find((entry) => entry.body === 'Moon') ?? null;
  return [...bodies, ...fixed].map((entry) => ({
    ...entry,
    moon: moonInterference(moon, { isMoon: entry.body === 'Moon', ...entry }),
  }));
}

/** The entry with a stable id (a body or catalog id), or null. */
export function findSkyEntry(entries, id) {
  return entries.find((entry) => entry.id === id) ?? null;
}

const listOrder = (entry) => entry.order ?? OBSERVABLE_BODIES.indexOf(entry.body);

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
