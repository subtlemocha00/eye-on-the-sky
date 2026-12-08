// The last good forecast (`eots.weather.v1`, see docs/DATA_SCHEMAS.md §5.3). Only a fully
// validated reply is ever saved, and every read validates the record again with the same
// rules as a live reply. A record for other coordinates is never used. No DOM.

import { STORAGE_KEYS, isPlainObject, readRecord, writeRecord } from './storage.js';
import { isValidElevation, isValidLatitude, isValidLongitude } from './location.js';
import { CURRENT_VARIABLES, FORECAST_DAYS, HOURLY_VARIABLES, UNIT_PARAMS, normalizeForecast } from './weather.js';

export const WEATHER_RECORD_VERSION = 1;

/**
 * Identifies what was asked for. A record saved for a different set of variables, units,
 * or time format is not compatible and is ignored.
 */
export const WEATHER_QUERY = [
  `current=${CURRENT_VARIABLES.join(',')}`,
  `hourly=${HOURLY_VARIABLES.join(',')}`,
  ...Object.entries(UNIT_PARAMS).map(([name, value]) => `${name}=${value}`),
  'timeformat=unixtime',
  `forecast_days=${FORECAST_DAYS}`,
].join('&');

const MINUTE_MS = 60_000;

/** The request coordinates for a location: elevation is null unless the location knows it. */
export function weatherRequestKey(location) {
  return {
    latitude: location.latitude,
    longitude: location.longitude,
    elevationMeters: location.elevationKnown === true && isValidElevation(location.elevationMeters)
      ? location.elevationMeters
      : null,
  };
}

export function sameWeatherRequest(a, b) {
  return a !== null && b !== null
    && a.latitude === b.latitude && a.longitude === b.longitude && a.elevationMeters === b.elevationMeters;
}

function isRequestKey(value) {
  return isPlainObject(value) && isValidLatitude(value.latitude) && isValidLongitude(value.longitude)
    && (value.elevationMeters === null || isValidElevation(value.elevationMeters));
}

/** The record to save after a successful request. */
export function createWeatherRecord({ location, source, fetchedAt }) {
  return {
    version: WEATHER_RECORD_VERSION,
    fetchedAt: fetchedAt.toISOString(),
    request: weatherRequestKey(location),
    query: WEATHER_QUERY,
    response: source,
  };
}

/** @returns {boolean} whether it was stored. Only the weather key is written. Never throws. */
export function saveWeatherRecord(storage, record) {
  return writeRecord(storage, STORAGE_KEYS.weather, record);
}

/**
 * The saved forecast for this location. Never throws.
 * @returns {{ status: 'ok', forecast: object, fetchedAt: Date } |
 *   { status: 'missing' | 'unavailable' | 'other-location' | 'incompatible' | 'corrupt' }}
 */
export function loadWeatherRecord(storage, location) {
  const read = readRecord(storage, STORAGE_KEYS.weather);
  if (read.status !== 'ok') return { status: read.status };

  const record = read.value;
  if (!isPlainObject(record) || record.version !== WEATHER_RECORD_VERSION || !isRequestKey(record.request)
    || typeof record.fetchedAt !== 'string') {
    return { status: 'corrupt' };
  }
  const fetchedAtMs = Date.parse(record.fetchedAt);
  if (!Number.isFinite(fetchedAtMs)) return { status: 'corrupt' };
  if (record.query !== WEATHER_QUERY) return { status: 'incompatible' };
  if (!sameWeatherRequest(record.request, weatherRequestKey(location))) return { status: 'other-location' };

  const result = normalizeForecast(record.response);
  if (!result.ok) return { status: 'corrupt' };
  return { status: 'ok', forecast: result.forecast, fetchedAt: new Date(fetchedAtMs) };
}

/** Whole minutes since the fetch; never negative, even when the device clock went backwards. */
export function weatherAgeMinutes(fetchedAt, now) {
  return Math.max(0, Math.floor((now.getTime() - fetchedAt.getTime()) / MINUTE_MS));
}

/** "just now", "5 min ago", "2 h 5 min ago", "1 day ago", "3 days ago". */
export function formatAge(minutes) {
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? `${hours} h ago` : `${hours} h ${rest} min ago`;
  }
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? '1 day ago' : `${days} days ago`;
}
