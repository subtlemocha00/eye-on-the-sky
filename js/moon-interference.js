// Moon interference: when a bright Moon is up, targets close to it in the sky may be washed
// out. Pure calculations on values the astronomy modules already produced for one observer
// and one instant. See docs/ASTRONOMY_CONTRACT.md §10 and docs/PROJECT_SPEC.md §4.11.

import { DEEP_SKY_TYPES } from './catalog.js';

/**
 * The approved trigger. Both limits are strict: illumination must be MORE than 60% and the
 * separation LESS than 30°, so exactly 0.6 or exactly 30° does not trigger.
 */
export const MOON_INTERFERENCE = Object.freeze({
  minIlluminationFraction: 0.6,
  maxSeparationDegrees: 30,
});

const RADIANS = Math.PI / 180;

/** Separations are rounded to a billionth of a degree (about 4 micro-arcseconds). */
const SEPARATION_STEPS_PER_DEGREE = 1e9;
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Great-circle angle between two equatorial positions, in degrees from 0 to 180:
 *   cos θ = sin δ1 sin δ2 + cos δ1 cos δ2 cos(α1 − α2)
 * Right ascensions are in sidereal hours (× 15 for degrees); declinations in degrees. The
 * cosine is clamped to [−1, 1] before acos, so rounding can never give NaN. The result is
 * rounded to a billionth of a degree, far below any real precision, so that an exact
 * geometric 30° compares as exactly 30° rather than 29.99999999999999°.
 */
export function angularSeparation(ra1Hours, dec1Deg, ra2Hours, dec2Deg) {
  for (const value of [ra1Hours, dec1Deg, ra2Hours, dec2Deg]) {
    if (!isNumber(value)) throw new TypeError('Angular separation needs four finite numbers.');
  }
  const d1 = dec1Deg * RADIANS;
  const d2 = dec2Deg * RADIANS;
  const deltaRa = (ra1Hours - ra2Hours) * 15 * RADIANS;
  const cosine = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(deltaRa);
  const degrees = Math.acos(Math.min(1, Math.max(-1, cosine))) / RADIANS;
  return Math.round(degrees * SEPARATION_STEPS_PER_DEGREE) / SEPARATION_STEPS_PER_DEGREE;
}

/**
 * Whether the Moon may wash out a target, both taken at the same instant for the same observer.
 * `moon`: { phaseFraction (0–1), altitude, raHours, decDeg } with RA/Dec of date.
 * `target`: { isMoon, altitude, raHours, decDeg } with RA/Dec of date.
 * @returns {{ applies: boolean, separation: number|null,
 *   reason: 'moon-itself'|'unknown'|'moon-dim'|'moon-down'|'target-down'|'far'|'close' }}
 *   applies only when every condition holds: illumination > 0.6, Moon altitude > 0°,
 *   target altitude > 0°, and separation < 30°.
 */
export function moonInterference(moon, target) {
  if (target.isMoon) return { applies: false, separation: null, reason: 'moon-itself' };
  if (moon === null || !isNumber(moon.phaseFraction) || !isNumber(moon.altitude)
    || !isNumber(moon.raHours) || !isNumber(moon.decDeg)
    || !isNumber(target.altitude) || !isNumber(target.raHours) || !isNumber(target.decDeg)) {
    return { applies: false, separation: null, reason: 'unknown' };
  }
  const separation = angularSeparation(moon.raHours, moon.decDeg, target.raHours, target.decDeg);
  let reason = 'close';
  if (!(moon.phaseFraction > MOON_INTERFERENCE.minIlluminationFraction)) reason = 'moon-dim';
  else if (!(moon.altitude > 0)) reason = 'moon-down';
  else if (!(target.altitude > 0)) reason = 'target-down';
  else if (!(separation < MOON_INTERFERENCE.maxSeparationDegrees)) reason = 'far';
  return { applies: reason === 'close', separation, reason };
}

/** True for a deep-sky object (nebula, cluster, or galaxy): faint, spread-out light. */
export function isDeepSky(entry) {
  return entry.kind === 'fixed' && DEEP_SKY_TYPES.includes(entry.catalogType);
}

/**
 * A copy of an already sorted list with deep-sky objects the Moon may wash out moved to the
 * end. Both parts keep their order, so the underlying sort is untouched and nothing is hidden.
 */
export function deprioritizeWashedOut(entries) {
  const affected = (entry) => isDeepSky(entry) && entry.moon?.applies === true;
  return [...entries.filter((entry) => !affected(entry)), ...entries.filter(affected)];
}
