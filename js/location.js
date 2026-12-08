// The observing location (`eots.location.v1`, see docs/DATA_SCHEMAS.md): input
// validation, GPS-result conversion, time-zone provenance rules, and guarded
// load/save. No DOM access, so every rule here is unit-testable.

import { STORAGE_KEYS, isPlainObject, readRecord, writeRecord } from './storage.js';
import { isValidTimeZone } from './time-zone.js';

const LOCATION_SOURCES = Object.freeze(['gps', 'manual']);
const TIME_ZONE_SOURCES = Object.freeze(['device', 'manual']);
const ELEVATION_RANGE = Object.freeze({ min: -500, max: 9000 });
const UNKNOWN_ELEVATION_M = 0;

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

const FIELD_RULES = {
  latitude: {
    min: -90,
    max: 90,
    empty: 'Enter a latitude.',
    format: 'Use a decimal number, such as 43.6532. Use a minus sign for south.',
    range: 'Latitude must be between −90 and 90.',
  },
  longitude: {
    min: -180,
    max: 180,
    empty: 'Enter a longitude.',
    format: 'Use a decimal number, such as -79.3832. Use a minus sign for west.',
    range: 'Longitude must be between −180 and 180.',
  },
  elevation: {
    min: ELEVATION_RANGE.min,
    max: ELEVATION_RANGE.max,
    format: 'Use a number of metres, such as 120, or leave it blank.',
    range: 'Elevation must be between −500 and 9,000 metres.',
  },
};

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const inRange = (value, { min, max }) => isFiniteNumber(value) && value >= min && value <= max;

export const isValidLatitude = (value) => inRange(value, FIELD_RULES.latitude);
export const isValidLongitude = (value) => inRange(value, FIELD_RULES.longitude);
export const isValidElevation = (value) => inRange(value, ELEVATION_RANGE);

/**
 * Parses one typed decimal. Never clamps, wraps, or repairs a value.
 * @returns {{ value: number|null, error: string|null }} value is null for an allowed blank.
 */
function parseDecimalField(text, field, { required }) {
  const rules = FIELD_RULES[field];
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') {
    return required ? { value: null, error: rules.empty } : { value: null, error: null };
  }
  if (!DECIMAL.test(trimmed)) {
    return { value: null, error: trimmed.includes(',') ? 'Use a dot for decimals, such as 43.6532.' : rules.format };
  }
  const value = Number(trimmed) + 0; // `+ 0` turns -0 into 0
  if (!inRange(value, rules)) {
    return { value: null, error: rules.range };
  }
  return { value, error: null };
}

/**
 * Validates the manual-entry form. A blank elevation means unknown and uses 0 m.
 * @returns {{ ok: true, value: object } | { ok: false, errors: object }}
 */
export function validateLocationInput({ latitude, longitude, elevation }) {
  const lat = parseDecimalField(latitude, 'latitude', { required: true });
  const lon = parseDecimalField(longitude, 'longitude', { required: true });
  const elev = parseDecimalField(elevation, 'elevation', { required: false });

  const errors = {};
  if (lat.error) errors.latitude = lat.error;
  if (lon.error) errors.longitude = lon.error;
  if (elev.error) errors.elevation = elev.error;
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const elevationKnown = elev.value !== null;
  return {
    ok: true,
    value: {
      latitude: lat.value,
      longitude: lon.value,
      elevationMeters: elevationKnown ? elev.value : UNKNOWN_ELEVATION_M,
      elevationKnown,
    },
  };
}

/**
 * Converts a Geolocation API position. Latitude and longitude must be valid; altitude is
 * used only when finite and plausible. Browser altitude is height above the WGS 84
 * ellipsoid and is often missing or imprecise, so it is an approximation the user may edit.
 */
export function locationFromGpsPosition(position) {
  const coords = position?.coords;
  const latitude = coords?.latitude;
  const longitude = coords?.longitude;
  if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) {
    return { ok: false };
  }
  const altitude = coords.altitude;
  const elevationKnown = isValidElevation(altitude);
  return {
    ok: true,
    value: {
      latitude: latitude + 0,
      longitude: longitude + 0,
      elevationMeters: elevationKnown ? altitude : UNKNOWN_ELEVATION_M,
      elevationKnown,
    },
    accuracyMeters: isFiniteNumber(coords.accuracy) && coords.accuracy >= 0 ? coords.accuracy : null,
  };
}

function deviceFallback(deviceTimeZone) {
  return isValidTimeZone(deviceTimeZone)
    ? { timeZone: deviceTimeZone, timeZoneSource: 'device' }
    : { timeZone: null, timeZoneSource: null };
}

/** The time zone in effect: the saved choice, or else the provisional device zone (or unset). */
export function effectiveTimeZone(location, deviceTimeZone) {
  if (location.timeZoneSource !== null) {
    return { timeZone: location.timeZone, timeZoneSource: location.timeZoneSource };
  }
  return deviceFallback(deviceTimeZone);
}

function sameCoordinates(a, b) {
  return a !== null && b !== null && a.latitude === b.latitude && a.longitude === b.longitude;
}

/**
 * Builds the record for a newly acquired or edited location.
 * New coordinates never inherit the previous time zone (a manual zone may belong to the
 * old place); they start from the provisional device zone. An edit that keeps the same
 * coordinates (for example elevation only) keeps the time zone in effect.
 */
export function createLocation(input, source, { previous, deviceTimeZone, now }) {
  const zone = sameCoordinates(previous, input)
    ? effectiveTimeZone(previous, deviceTimeZone)
    : deviceFallback(deviceTimeZone);
  return {
    latitude: input.latitude,
    longitude: input.longitude,
    elevationMeters: input.elevationMeters,
    elevationKnown: input.elevationKnown,
    source,
    timestamp: now.toISOString(),
    ...zone,
  };
}

/** Returns a copy with the time zone replaced. The source must be 'device' or 'manual'. */
export function withTimeZone(location, timeZone, timeZoneSource) {
  if (!TIME_ZONE_SOURCES.includes(timeZoneSource) || !isValidTimeZone(timeZone)) {
    throw new TypeError('Invalid time zone');
  }
  return { ...location, timeZone, timeZoneSource };
}

/**
 * Validates a stored record. Latitude, longitude, and source are required; without them
 * the location is unusable. Elevation and time zone fall back on their own.
 * @returns {{ location: object|null, issue: string|null }}
 */
function interpretLocation(read) {
  if (read.status === 'missing' || read.status === 'unavailable') {
    return { location: null, issue: null };
  }
  const unreadable = 'Your saved location could not be read, so it is not being used. Please set it again.';
  if (read.status === 'corrupt' || !isPlainObject(read.value)) {
    return { location: null, issue: unreadable };
  }

  const value = read.value;
  if (!isValidLatitude(value.latitude) || !isValidLongitude(value.longitude) || !LOCATION_SOURCES.includes(value.source)) {
    return { location: null, issue: unreadable };
  }

  const problems = [];
  let elevationMeters = value.elevationMeters;
  let elevationKnown = value.elevationKnown;
  if (!isValidElevation(elevationMeters) || typeof elevationKnown !== 'boolean') {
    problems.push('elevation');
    elevationMeters = UNKNOWN_ELEVATION_M;
    elevationKnown = false;
  }

  let timeZone = null;
  let timeZoneSource = null;
  if (TIME_ZONE_SOURCES.includes(value.timeZoneSource) && isValidTimeZone(value.timeZone)) {
    timeZone = value.timeZone;
    timeZoneSource = value.timeZoneSource;
  } else if ((value.timeZone ?? null) !== null || (value.timeZoneSource ?? null) !== null) {
    problems.push('time zone');
  }

  const timestamp = typeof value.timestamp === 'string' && !Number.isNaN(Date.parse(value.timestamp))
    ? value.timestamp
    : null;

  return {
    location: {
      latitude: value.latitude,
      longitude: value.longitude,
      elevationMeters,
      elevationKnown,
      source: value.source,
      timestamp,
      timeZone,
      timeZoneSource,
    },
    issue: problems.length === 0
      ? null
      : `Part of your saved location (${problems.join(' and ')}) could not be read, so a default is in use.`,
  };
}

/** @returns {{ location: object|null, issue: string|null, available: boolean }} Never throws. */
export function loadLocation(storage) {
  const read = readRecord(storage, STORAGE_KEYS.location);
  return { ...interpretLocation(read), available: read.status !== 'unavailable' };
}

/** @returns {boolean} whether the location was stored. Only the location key is written. */
export function saveLocation(storage, location) {
  return writeRecord(storage, STORAGE_KEYS.location, location);
}

/** "43.6532° N" style display; the raw signed value is kept in the record and the form. */
export function formatCoordinate(value, axis) {
  const [positive, negative] = axis === 'latitude' ? ['N', 'S'] : ['E', 'W'];
  const text = `${Math.abs(value).toFixed(4)}°`;
  if (value > 0) return `${text} ${positive}`;
  if (value < 0) return `${text} ${negative}`;
  return text;
}
