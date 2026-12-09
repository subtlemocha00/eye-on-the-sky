// Fixed catalog objects (stars, constellation guide stars, deep-sky objects): position,
// rise/set, and culmination, through Astronomy Engine's user-defined star slots.
//
// The engine has only eight reusable slots (Star1…Star8). They are scratch space, not
// identities: DefineStar overwrites whatever a slot held. So every calculation for one
// object happens immediately after that object is put in the slot, synchronously, and only
// plain numbers and Dates leave this module. The next object is defined only after the
// previous one is finished. Results are labelled with the catalog id, never the slot name.
// See docs/ASTRONOMY_CONTRACT.md §9. Pure: no DOM or storage.

import {
  astronomyEngine,
  callEngine,
  normalizeAzimuth,
  requireFinite,
  requireInstant,
  requireObserver,
} from './astro-core.js';
import {
  EVENT_SEARCH_DAYS,
  culminationWithin,
  eventResult,
  requireObservingWindow,
  searchWindowEnd,
} from './astro-events.js';
import { isCatalogObject } from './catalog.js';
import { isSkyMapStar } from './sky-map-data.js';

/** The one slot used, sequentially, for every fixed object. */
export const STAR_SLOT = 'Star1';

/**
 * Distance used for the engine's tiny parallax term when a catalog entry has none
 * (docs/ASTRONOMY_CONTRACT.md §9). A calculation input only, never shown as a distance.
 */
export const FALLBACK_DISTANCE_LY = 1000;

export function requireCatalogObject(object) {
  if (!isCatalogObject(object)) {
    throw new TypeError('Not a validated catalog object');
  }
  return object;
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

// The highest point in the range depends only on the object, the observer, and the range,
// none of which change while the user scrubs the selected time, but it takes dozens of
// position samples. So the last result for each catalog object is kept, keyed by observer and
// range, and recalculated as soon as either changes. Only plain values are stored.
const bestCache = new WeakMap();

const bestKey = (observer, rangeStart, rangeEnd) =>
  `${observer.latitude},${observer.longitude},${observer.height}|${rangeStart.getTime()}|${rangeEnd.getTime()}`;

const copyBest = (best) => (best === null ? null : {
  ...best,
  windowStart: new Date(best.windowStart.getTime()),
  windowEnd: new Date(best.windowEnd.getTime()),
  date: best.date === null ? null : new Date(best.date.getTime()),
});

/**
 * Puts `object` in the slot and runs `calculate(engine)` at once. `calculate` must be
 * synchronous and must finish every slot-dependent call before returning.
 */
function withObjectInSlot(object, calculate) {
  const engine = astronomyEngine();
  callEngine(() => engine.DefineStar(
    STAR_SLOT,
    object.raHours,
    object.decDeg,
    object.distanceLightYears ?? FALLBACK_DISTANCE_LY,
  ));
  return calculate(engine);
}

/** Position of whatever the slot holds now (same contract as bodyPosition in astro-core.js). */
function slotPosition(engine, date, observer) {
  const { equator, horizon } = callEngine(() => {
    const eq = engine.Equator(STAR_SLOT, date, observer, true, true);
    const hor = engine.Horizon(date, observer, eq.ra, eq.dec, 'normal');
    return { equator: eq, horizon: hor };
  });
  return {
    date: new Date(date.getTime()),
    raHours: requireFinite(equator.ra, 'right ascension'),
    decDeg: requireFinite(equator.dec, 'declination'),
    azimuth: normalizeAzimuth(horizon.azimuth),
    altitude: requireFinite(horizon.altitude, 'altitude'),
  };
}

/**
 * Apparent topocentric position of a catalog object at an exact instant.
 * @returns {{ id: string, date: Date, raHours: number, decDeg: number, azimuth: number, altitude: number }}
 *   raHours/decDeg: equator of date (from the catalog's J2000 values); azimuth: degrees
 *   clockwise from true North in [0, 360); altitude: with normal refraction.
 */
export function fixedObjectPosition(object, date, observer) {
  requireCatalogObject(object);
  requireInstant(date);
  requireObserver(observer);
  return withObjectInSlot(object, (engine) => ({ id: object.id, ...slotPosition(engine, date, observer) }));
}

/**
 * Everything the sky list needs for one catalog object, all calculated while the slot holds
 * this object: the position at `selected`, the next rise and set within 24 hours after it,
 * and the highest point in [rangeStart, rangeEnd]. Rise, set, or best is null when the engine
 * could not calculate it. The highest point is reused while the observer and range stay the
 * same (it doesn't depend on `selected`).
 * @returns {{ id, position: { date, raHours, decDeg, azimuth, altitude },
 *   rise: object|null, set: object|null, best: object|null }}
 */
export function fixedObjectSky(object, { observer, selected, rangeStart, rangeEnd }) {
  requireCatalogObject(object);
  requireObserver(observer);
  requireInstant(selected, 'selected');
  requireObservingWindow(rangeStart, rangeEnd);

  return withObjectInSlot(object, (engine) => {
    const position = slotPosition(engine, selected, observer);
    const searchEnd = searchWindowEnd(selected);
    const rise = attempt(() => eventResult(
      callEngine(() => engine.SearchRiseSet(STAR_SLOT, observer, +1, selected, EVENT_SEARCH_DAYS)), selected, searchEnd,
    ));
    const set = attempt(() => eventResult(
      callEngine(() => engine.SearchRiseSet(STAR_SLOT, observer, -1, selected, EVENT_SEARCH_DAYS)), selected, searchEnd,
    ));
    const key = bestKey(observer, rangeStart, rangeEnd);
    const cached = bestCache.get(object);
    const best = cached?.key === key ? cached.best : attempt(() => ({
      id: object.id,
      windowStart: new Date(rangeStart.getTime()),
      windowEnd: new Date(rangeEnd.getTime()),
      ...culminationWithin(rangeStart, rangeEnd, {
        searchHourAngle: typeof engine.SearchHourAngle === 'function'
          ? () => engine.SearchHourAngle(STAR_SLOT, observer, 0, rangeStart, +1)
          : null,
        positionAt: (date) => slotPosition(engine, date, observer),
      }),
    }));
    if (best !== null) bestCache.set(object, { key, best: copyBest(best) });
    return { id: object.id, position, rise, set, best: copyBest(best) };
  });
}

/**
 * fixedObjectSky for each object in turn. Strictly sequential and synchronous: one object is
 * defined and fully calculated before the next is defined.
 */
export function fixedObjectsSky(objects, context) {
  const results = [];
  for (const object of objects) {
    results.push(fixedObjectSky(object, context));
  }
  return results;
}

/**
 * Sky Map background stars (validated records from sky-map-data.js) at one exact instant, with
 * the same slot rule as every other fixed object: each star is put in the slot and its
 * position calculated before the next star is defined. Strictly sequential and synchronous.
 * Each result is labelled with the star's Hipparcos number, never the slot.
 * @returns {{ hip: number, azimuth: number, altitude: number }[]} in the order given.
 */
export function skyMapStarPositions(stars, date, observer) {
  requireInstant(date);
  requireObserver(observer);
  const results = [];
  for (const star of stars) {
    if (!isSkyMapStar(star)) throw new TypeError('Not a validated sky map star');
    const { azimuth, altitude } = withObjectInSlot(star, (engine) => slotPosition(engine, date, observer));
    results.push({ hip: star.hip, azimuth, altitude });
  }
  return results;
}
