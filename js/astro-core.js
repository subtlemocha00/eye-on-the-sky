// Astronomy calculation core: observer construction, solar-system body positions,
// and brightness. Pure calculations on the pinned Astronomy Engine global (loaded by
// index.html as a classic script). No DOM, storage, GPS, or time-zone access: callers
// pass the observer and the exact instant. See docs/ASTRONOMY_CONTRACT.md §14.

import { isValidElevation, isValidLatitude, isValidLongitude } from './location.js';

/**
 * Bodies the app may offer as observing targets. The Sun is deliberately absent: it is
 * used only privately by twilight.js and never becomes a target.
 */
export const OBSERVABLE_BODIES = Object.freeze([
  'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune',
]);

/** A calculation could not be completed (engine missing, or it rejected or broke a result). */
export class AstronomyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AstronomyError';
  }
}

/** The pinned Astronomy Engine API. Throws AstronomyError when the script is not loaded. */
export function astronomyEngine() {
  const engine = globalThis.Astronomy;
  if (engine === null || typeof engine !== 'object' || typeof engine.Observer !== 'function') {
    throw new AstronomyError('Astronomy Engine is not loaded.');
  }
  return engine;
}

/** Runs an engine call. The engine throws plain strings; turn them into AstronomyError. */
export function callEngine(calculate) {
  try {
    return calculate();
  } catch (error) {
    if (error instanceof AstronomyError) throw error;
    throw new AstronomyError(typeof error === 'string' ? error : String(error?.message ?? error));
  }
}

export function isObservableBody(body) {
  return OBSERVABLE_BODIES.includes(body);
}

export function requireObservableBody(body) {
  if (!isObservableBody(body)) {
    throw new TypeError(`Not an observable body: ${String(body)}`);
  }
  return body;
}

/** A Date holding a real instant. Dates are never shifted by a time-zone offset. */
export function requireInstant(date, name = 'date') {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError(`${name} must be a valid Date`);
  }
  return date;
}

export function requireFinite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AstronomyError(`The calculation gave no usable ${name}.`);
  }
  return value;
}

/**
 * Explains why a location cannot become an observer, or returns null when it can.
 * Latitude and longitude follow the P1 rules (degrees; north and east positive).
 * Elevation is metres above sea level; a missing elevation means unknown and uses 0.
 */
export function observerInputError(location) {
  if (location === null || typeof location !== 'object') {
    return 'A location is required.';
  }
  if (!isValidLatitude(location.latitude)) {
    return 'Latitude must be a number from −90 to 90.';
  }
  if (!isValidLongitude(location.longitude)) {
    return 'Longitude must be a number from −180 to 180.';
  }
  const elevation = location.elevationMeters;
  if (elevation !== undefined && elevation !== null && !isValidElevation(elevation)) {
    return 'Elevation must be a number of metres from −500 to 9,000.';
  }
  return null;
}

/**
 * Builds the engine observer from a location such as a P1 `eots.location.v1` record.
 * Throws RangeError for an invalid location.
 */
export function createObserver(location) {
  const error = observerInputError(location);
  if (error !== null) {
    throw new RangeError(error);
  }
  const elevationMeters = location.elevationMeters ?? 0;
  const engine = astronomyEngine();
  return callEngine(() => new engine.Observer(location.latitude, location.longitude, elevationMeters));
}

/** An observer made by createObserver (checked again, since engine observers are mutable). */
export function requireObserver(observer) {
  const engine = astronomyEngine();
  if (
    !(observer instanceof engine.Observer)
    || observerInputError({
      latitude: observer.latitude,
      longitude: observer.longitude,
      elevationMeters: observer.height,
    }) !== null
  ) {
    throw new TypeError('observer must come from createObserver');
  }
  return observer;
}

/** Navigational azimuth in [0, 360): 0 North, 90 East, 180 South, 270 West. */
export function normalizeAzimuth(degrees) {
  requireFinite(degrees, 'azimuth');
  if (degrees >= 0 && degrees < 360) {
    return degrees + 0; // unchanged (`+ 0` turns -0 into 0)
  }
  const wrapped = ((degrees % 360) + 360) % 360;
  // Tiny negative inputs round up to exactly 360 in floating point.
  return wrapped === 360 ? 0 : wrapped + 0;
}

/**
 * Apparent topocentric position of an observable body at an exact instant.
 * @returns {{ body: string, date: Date, raHours: number, decDeg: number,
 *   azimuth: number, altitude: number }}
 *   raHours/decDeg: equator of date; azimuth: degrees clockwise from true North in
 *   [0, 360); altitude: degrees above the horizon, corrected for normal refraction.
 */
export function bodyPosition(body, date, observer) {
  requireObservableBody(body);
  requireInstant(date);
  requireObserver(observer);
  const engine = astronomyEngine();

  const { equator, horizon } = callEngine(() => {
    const eq = engine.Equator(body, date, observer, true, true);
    const hor = engine.Horizon(date, observer, eq.ra, eq.dec, 'normal');
    return { equator: eq, horizon: hor };
  });

  return {
    body,
    date: new Date(date.getTime()),
    raHours: requireFinite(equator.ra, 'right ascension'),
    decDeg: requireFinite(equator.dec, 'declination'),
    azimuth: normalizeAzimuth(horizon.azimuth),
    altitude: requireFinite(horizon.altitude, 'altitude'),
  };
}

/** Positions of every observable body (never the Sun) at one instant. */
export function observableBodyPositions(date, observer) {
  return OBSERVABLE_BODIES.map((body) => bodyPosition(body, date, observer));
}

/**
 * Brightness of an observable body at an exact instant.
 * @returns {{ body: string, date: Date, magnitude: number, phaseFraction: number }}
 *   magnitude: apparent visual magnitude (lower is brighter); phaseFraction: illuminated
 *   fraction of the disc from 0 to 1 (a fraction, not a percentage).
 */
export function bodyIllumination(body, date) {
  requireObservableBody(body);
  requireInstant(date);
  const engine = astronomyEngine();

  const info = callEngine(() => engine.Illumination(body, date));
  const phaseFraction = requireFinite(info.phase_fraction, 'illuminated fraction');
  if (phaseFraction < 0 || phaseFraction > 1) {
    throw new AstronomyError('The calculation gave an illuminated fraction outside 0 to 1.');
  }
  return {
    body,
    date: new Date(date.getTime()),
    magnitude: requireFinite(info.mag, 'magnitude'),
    phaseFraction,
  };
}
