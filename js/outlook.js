// Tonight's observing outlook: the evening window (astronomical dusk to the following local
// midnight), the three-tier weather recommendation, and the dew-risk warning. Pure functions:
// the darkness times come from the P2 twilight search and the forecast from weather.js.
// No DOM, storage, or network. See docs/PROJECT_SPEC.md §4.9.

import { searchTwilight } from './twilight.js';
import { instantAtZonedTime, zonedParts } from './time-zone.js';

/**
 * Recommendation thresholds (owner-approved P4 starting heuristic; docs/OPEN_DECISIONS.md).
 * Each tier needs both of its limits to be met; limits are inclusive. Tiers are checked in
 * order: clear, then partly cloudy; anything else is "stay inside".
 */
export const OUTLOOK_THRESHOLDS = Object.freeze({
  clear: Object.freeze({ maxMeanCloudCover: 25, maxPrecipitationProbability: 20 }),
  partlyCloudy: Object.freeze({ maxMeanCloudCover: 60, maxPrecipitationProbability: 40 }),
});

export const OUTLOOK_TIERS = Object.freeze(['clear', 'partly-cloudy', 'stay-inside']);

/** A tier or a dew verdict needs at least this share of the window's hourly samples. */
export const MIN_FORECAST_COVERAGE = 0.75;

/** Dew warning when the forecast air temperature comes this close to the dew point (°C, inclusive). */
export const DEW_RISK_MAX_SPREAD_C = 3.0;

/**
 * Magnus formula constants (Sonntag 1990, as given by the WMO), for saturation over liquid
 * water. They are stated as valid from −45 °C to 60 °C; outside that range no dew point is derived.
 */
export const MAGNUS = Object.freeze({ a: 17.62, b: 243.12, minTemperatureC: -45, maxTemperatureC: 60 });

const HOUR_MS = 3_600_000;
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
// Forecast temperatures are given to 0.1 °C; compare spreads at that precision so that
// 13.3 − 10.3 counts as exactly 3.0 rather than 3.0000000000000018.
const toTenths = (value) => Math.round(value * 10) / 10 + 0;

// ---- Calendar days in an IANA zone

/** The calendar date the zone's clocks show at an instant. */
export function zonedDate(instant, timeZone) {
  const { year, month, day } = zonedParts(instant, timeZone);
  return { year, month, day };
}

/** The following calendar date (month and year lengths handled by Date.UTC). */
export function nextDate({ year, month, day }) {
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

/**
 * The first instant at or after a whole-hour wall-clock time on a date in the zone. When a
 * daylight-saving change skips that time, the clocks' first time after the gap is used, found
 * in 15-minute steps (time-zone changes happen on quarter hours). Null if none within 6 hours
 * on that date.
 */
export function zonedInstantAtOrAfter(date, hour, timeZone) {
  for (let minutes = hour * 60; minutes <= hour * 60 + 6 * 60 && minutes < 24 * 60; minutes += 15) {
    const instant = instantAtZonedTime({ ...date, hour: Math.floor(minutes / 60), minute: minutes % 60 }, timeZone);
    if (instant !== null) return instant;
  }
  return null;
}

/**
 * The start of a calendar day in the zone: its local midnight, or the first instant of the
 * day when the clocks skip midnight. A local day is not always 24 hours long.
 */
export function startOfZonedDay(date, timeZone) {
  return zonedInstantAtOrAfter(date, 0, timeZone);
}

// ---- Evening window

/**
 * Tonight's evening window for the observing date (the zone's calendar date at `now`):
 * from astronomical dusk (Sun sinking through −18°, from the P2 twilight search) to the
 * start of the next calendar day in the zone, as the half-open interval [start, end).
 *
 * The twilight search starts at local noon of the observing date, so it finds this
 * evening's dusk rather than the end of the previous night.
 *
 * @returns {{ ok: true, date, start: Date, end: Date, twilight } |
 *   { ok: false, reason: 'no-zone' | 'no-dusk' | 'dusk-after-midnight', date?, end?, twilight? }}
 *   `twilight` is the full P2 searchTwilight result from local noon (darkness, civil and
 *   nautical times) for display.
 */
export function eveningWindow({ observer, timeZone, now }) {
  if (typeof timeZone !== 'string' || timeZone === '') return { ok: false, reason: 'no-zone' };
  const date = zonedDate(now, timeZone);
  const noon = zonedInstantAtOrAfter(date, 12, timeZone);
  const end = startOfZonedDay(nextDate(date), timeZone);
  if (noon === null || end === null) return { ok: false, reason: 'no-zone' };
  const twilight = searchTwilight(observer, noon);
  const dusk = twilight.astronomical.dusk;
  if (!dusk.found) return { ok: false, reason: 'no-dusk', date, end, twilight };
  if (dusk.date.getTime() >= end.getTime()) return { ok: false, reason: 'dusk-after-midnight', date, end, twilight };
  return { ok: true, date, start: new Date(dusk.date.getTime()), end, twilight };
}

/** Forecast samples whose instants fall in [start, end). Instants are compared, never local strings. */
export function windowSamples(hourly, { start, end }) {
  return hourly.filter((sample) => sample.time >= start.getTime() && sample.time < end.getTime());
}

/**
 * How many hourly samples the window should hold: every instant in [start, end) on the
 * forecast's hourly grid, whether or not the forecast actually covers it.
 */
export function expectedSampleCount(hourly, { start, end }) {
  if (hourly.length === 0) return 0;
  const phase = ((hourly[0].time % HOUR_MS) + HOUR_MS) % HOUR_MS;
  const offset = ((start.getTime() - phase) % HOUR_MS + HOUR_MS) % HOUR_MS;
  const first = offset === 0 ? start.getTime() : start.getTime() + (HOUR_MS - offset);
  return first >= end.getTime() ? 0 : Math.floor((end.getTime() - 1 - first) / HOUR_MS) + 1;
}

function coverage(valid, expected) {
  return { valid, expected, ratio: expected === 0 ? 0 : valid / expected };
}

// ---- Recommendation

/**
 * The tier for an evening's mean cloud cover and highest hourly precipitation probability
 * (both percentages). Exact threshold values belong to the better tier.
 */
export function outlookTier(meanCloudCover, maxPrecipitationProbability) {
  if (!isNumber(meanCloudCover) || !isNumber(maxPrecipitationProbability)) {
    throw new TypeError('The outlook needs a finite cloud cover and precipitation probability.');
  }
  const { clear, partlyCloudy } = OUTLOOK_THRESHOLDS;
  if (meanCloudCover <= clear.maxMeanCloudCover && maxPrecipitationProbability <= clear.maxPrecipitationProbability) {
    return 'clear';
  }
  if (meanCloudCover <= partlyCloudy.maxMeanCloudCover && maxPrecipitationProbability <= partlyCloudy.maxPrecipitationProbability) {
    return 'partly-cloudy';
  }
  return 'stay-inside';
}

/**
 * The weather recommendation for the window.
 * - `meanCloudCover`: mean of the valid hourly cloud-cover samples in the window.
 * - `maxPrecipitationProbability`: the highest valid hourly probability (not an average, so a
 *   short wet spell is not hidden by a dry rest of the evening).
 * A tier is given only when at least 75% of the expected samples have both values; missing
 * values are skipped, never counted as 0.
 * @returns {{ status: 'ok', tier, meanCloudCover, maxPrecipitationProbability, coverage } |
 *   { status: 'unavailable', reason: 'window-too-short' | 'outside-forecast' | 'incomplete', coverage }}
 */
export function evaluateWeather(hourly, window) {
  const expected = expectedSampleCount(hourly, window);
  const inside = windowSamples(hourly, window);
  const paired = inside.filter((s) => isNumber(s.cloudCover) && isNumber(s.precipitationProbability));
  const result = coverage(paired.length, expected);
  if (expected === 0) return { status: 'unavailable', reason: 'window-too-short', coverage: result };
  if (inside.length === 0) return { status: 'unavailable', reason: 'outside-forecast', coverage: result };
  if (paired.length < MIN_FORECAST_COVERAGE * expected) return { status: 'unavailable', reason: 'incomplete', coverage: result };

  const clouds = inside.map((s) => s.cloudCover).filter(isNumber);
  const chances = inside.map((s) => s.precipitationProbability).filter(isNumber);
  const meanCloudCover = clouds.reduce((sum, value) => sum + value, 0) / clouds.length;
  const maxPrecipitationProbability = Math.max(...chances);
  return {
    status: 'ok',
    tier: outlookTier(meanCloudCover, maxPrecipitationProbability),
    meanCloudCover,
    maxPrecipitationProbability,
    coverage: result,
  };
}

// ---- Dew

/**
 * Dew point (°C) from air temperature (°C) and relative humidity (%) by the Magnus formula:
 *   γ = ln(RH / 100) + a·T / (b + T),   Td = b·γ / (a − γ).
 * Returns null, never NaN or Infinity, for inputs outside its domain: a non-finite value,
 * humidity at or below 0% (no dew point exists) or above 100%, or a temperature outside the
 * formula's stated −45 °C to 60 °C range. Nothing is clamped.
 */
export function dewPointMagnus(temperatureC, relativeHumidity) {
  if (!isNumber(temperatureC) || !isNumber(relativeHumidity)) return null;
  if (relativeHumidity <= 0 || relativeHumidity > 100) return null;
  if (temperatureC < MAGNUS.minTemperatureC || temperatureC > MAGNUS.maxTemperatureC) return null;
  const { a, b } = MAGNUS;
  const gamma = Math.log(relativeHumidity / 100) + (a * temperatureC) / (b + temperatureC);
  if (!(a - gamma > 0)) return null;
  const dewPoint = (b * gamma) / (a - gamma);
  return isNumber(dewPoint) ? dewPoint : null;
}

/**
 * Dew risk over the window. Each hour uses the forecast dew point when it has one, otherwise
 * one derived from that hour's temperature and humidity. The warning is given when the
 * smallest temperature − dew point spread (to 0.1 °C) is 3.0 °C or less. With valid values for
 * under 75% of the expected hours, the result is unavailable, never an all-clear.
 * @returns {{ status: 'ok', warning: boolean, minSpreadC, minSpreadAt: Date, derivedCount, coverage } |
 *   { status: 'unavailable', reason: 'window-too-short' | 'outside-forecast' | 'incomplete', coverage }}
 */
export function evaluateDew(hourly, window) {
  const expected = expectedSampleCount(hourly, window);
  const inside = windowSamples(hourly, window);
  let derivedCount = 0;
  const spreads = [];
  for (const sample of inside) {
    if (!isNumber(sample.temperatureC)) continue;
    let dewPoint = sample.dewPointC;
    if (!isNumber(dewPoint)) {
      dewPoint = dewPointMagnus(sample.temperatureC, sample.relativeHumidity);
      if (dewPoint === null) continue;
      derivedCount += 1;
    }
    spreads.push({ time: sample.time, spread: toTenths(sample.temperatureC - dewPoint) });
  }
  const result = coverage(spreads.length, expected);
  if (expected === 0) return { status: 'unavailable', reason: 'window-too-short', coverage: result };
  if (inside.length === 0) return { status: 'unavailable', reason: 'outside-forecast', coverage: result };
  if (spreads.length < MIN_FORECAST_COVERAGE * expected) return { status: 'unavailable', reason: 'incomplete', coverage: result };

  const lowest = spreads.reduce((min, item) => (item.spread < min.spread ? item : min));
  return {
    status: 'ok',
    warning: lowest.spread <= DEW_RISK_MAX_SPREAD_C,
    minSpreadC: lowest.spread,
    minSpreadAt: new Date(lowest.time),
    derivedCount,
    coverage: result,
  };
}

/**
 * The time zone for weather times: the P1 observing zone when there is one; otherwise the
 * zone the forecast service resolved for the coordinates, used for the weather only and
 * labelled as such (never saved to the location); otherwise none.
 * @returns {{ timeZone: string|null, source: 'observing' | 'provider' | null }}
 */
export function weatherTimeZone(observingTimeZone, forecast) {
  if (typeof observingTimeZone === 'string' && observingTimeZone !== '') return { timeZone: observingTimeZone, source: 'observing' };
  if (forecast !== null && typeof forecast?.timeZone === 'string') return { timeZone: forecast.timeZone, source: 'provider' };
  return { timeZone: null, source: null };
}
