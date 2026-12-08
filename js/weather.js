// Open-Meteo forecast: the request URL, one fetch with an 8-second limit, and strict
// validation of the reply. No DOM, storage, or astronomy. See docs/PROJECT_SPEC.md §4.9.

import { isPlainObject } from './storage.js';
import { isValidElevation, isValidLatitude, isValidLongitude } from './location.js';
import { normalizeTimeZone } from './time-zone.js';

export const FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
/** A weather request is abandoned after this long. */
export const WEATHER_TIMEOUT_MS = 8000;
/** Today, tomorrow, and the day after: enough for tonight's dusk-to-midnight window. */
export const FORECAST_DAYS = 3;

export const CURRENT_VARIABLES = Object.freeze([
  'temperature_2m', 'relative_humidity_2m', 'precipitation', 'cloud_cover', 'wind_speed_10m',
]);
export const HOURLY_VARIABLES = Object.freeze([
  'cloud_cover', 'precipitation_probability', 'precipitation', 'temperature_2m', 'relative_humidity_2m', 'dew_point_2m',
]);

/** Units requested from the API and required in its reply. */
export const UNIT_PARAMS = Object.freeze({ temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm' });

const UNITS = Object.freeze({
  temperature_2m: '°C',
  dew_point_2m: '°C',
  relative_humidity_2m: '%',
  cloud_cover: '%',
  precipitation_probability: '%',
  precipitation: 'mm',
  wind_speed_10m: 'km/h',
});

// Plausible limits. A value outside them means the reply is broken, not that the weather is
// extreme: Earth's recorded air temperatures lie within −90 to 60 °C, percentages within
// 0 to 100, and no hour or quarter-hour has brought anywhere near 1,000 mm of precipitation
// or 500 km/h of wind.
const RANGES = Object.freeze({
  temperature_2m: [-90, 60],
  dew_point_2m: [-100, 60],
  relative_humidity_2m: [0, 100],
  cloud_cover: [0, 100],
  precipitation_probability: [0, 100],
  precipitation: [0, 1000],
  wind_speed_10m: [0, 500],
});

/** Normalized field name for each API variable. */
const FIELDS = Object.freeze({
  temperature_2m: 'temperatureC',
  dew_point_2m: 'dewPointC',
  relative_humidity_2m: 'relativeHumidity',
  cloud_cover: 'cloudCover',
  precipitation_probability: 'precipitationProbability',
  precipitation: 'precipitationMm',
  wind_speed_10m: 'windSpeedKmh',
});

// Unix seconds from 2000-01-01 to 2100-01-01: anything else is not a forecast time.
const MIN_TIME_S = 946_684_800;
const MAX_TIME_S = 4_102_444_800;
const HOUR_S = 3600;
const MAX_HOURLY_SAMPLES = 16 * 24 + 1;
const MAX_MESSAGE_LENGTH = 200;

// A decimal string without exponent notation (6 places is about 0.1 m on the ground).
function coordinateParam(value) {
  return String(Number(value.toFixed(6)) + 0);
}

/**
 * The forecast URL for a saved observing location (a P1 `eots.location.v1` record).
 * Elevation is sent only when the location marks it as known. Throws RangeError for
 * invalid coordinates.
 */
export function forecastUrl(location) {
  if (!isPlainObject(location) || !isValidLatitude(location.latitude) || !isValidLongitude(location.longitude)) {
    throw new RangeError('A valid latitude and longitude are required.');
  }
  const url = new URL(FORECAST_ENDPOINT);
  const params = url.searchParams;
  params.set('latitude', coordinateParam(location.latitude));
  params.set('longitude', coordinateParam(location.longitude));
  if (location.elevationKnown === true && isValidElevation(location.elevationMeters)) {
    params.set('elevation', String(location.elevationMeters + 0));
  }
  params.set('current', CURRENT_VARIABLES.join(','));
  params.set('hourly', HOURLY_VARIABLES.join(','));
  params.set('timezone', 'auto');
  params.set('timeformat', 'unixtime');
  for (const [name, value] of Object.entries(UNIT_PARAMS)) params.set(name, value);
  params.set('forecast_days', String(FORECAST_DAYS));
  return url.href;
}

class InvalidForecast extends Error {}

function fail(message) {
  throw new InvalidForecast(message);
}

function requireObject(value, name) {
  if (!isPlainObject(value)) fail(`${name} is missing or not an object.`);
  return value;
}

function unixTime(value, name) {
  if (!Number.isInteger(value) || value < MIN_TIME_S || value > MAX_TIME_S) fail(`${name} is not a valid Unix time.`);
  return value * 1000;
}

// null (or a missing sample) means "not available"; it is never turned into 0.
function reading(value, variable, name) {
  if (value === null) return null;
  const [min, max] = RANGES[variable];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(`${name} has an invalid value.`);
  }
  return value + 0;
}

function requireUnits(units, variables, name) {
  requireObject(units, name);
  if (units.time !== 'unixtime') fail(`${name}.time is not unixtime.`);
  for (const variable of variables) {
    if (units[variable] !== UNITS[variable]) fail(`${name}.${variable} is not in ${UNITS[variable]}.`);
  }
}

function normalizeCurrent(units, current) {
  requireUnits(units, CURRENT_VARIABLES, 'current_units');
  requireObject(current, 'current');
  const result = { time: unixTime(current.time, 'current.time') };
  const interval = current.interval;
  if (!Number.isInteger(interval) || interval < 60 || interval > HOUR_S) fail('current.interval is not a valid number of seconds.');
  result.intervalSeconds = interval;
  for (const variable of CURRENT_VARIABLES) {
    if (!Object.hasOwn(current, variable)) fail(`current.${variable} is missing.`);
    result[FIELDS[variable]] = reading(current[variable], variable, `current.${variable}`);
  }
  return Object.freeze(result);
}

function normalizeHourly(units, hourly) {
  requireUnits(units, HOURLY_VARIABLES, 'hourly_units');
  requireObject(hourly, 'hourly');
  const times = hourly.time;
  if (!Array.isArray(times) || times.length === 0 || times.length > MAX_HOURLY_SAMPLES) fail('hourly.time is not a valid list.');
  const instants = times.map((value, index) => unixTime(value, `hourly.time[${index}]`));
  for (let i = 1; i < instants.length; i += 1) {
    if (instants[i] - instants[i - 1] !== HOUR_S * 1000) fail('hourly.time is not a sequence of whole hours.');
  }
  for (const variable of HOURLY_VARIABLES) {
    const values = hourly[variable];
    if (!Array.isArray(values)) fail(`hourly.${variable} is missing.`);
    if (values.length !== instants.length) fail(`hourly.${variable} has ${values.length} values for ${instants.length} times.`);
  }
  return Object.freeze(instants.map((time, index) => {
    const sample = { time };
    for (const variable of HOURLY_VARIABLES) {
      sample[FIELDS[variable]] = reading(hourly[variable][index], variable, `hourly.${variable}[${index}]`);
    }
    return Object.freeze(sample);
  }));
}

/**
 * Validates an Open-Meteo reply and converts it to plain values. Never throws.
 *
 * Times are Unix instants in epoch milliseconds. Each reading is a number, or null when the
 * API has no value; nothing missing is ever turned into 0. `timeZone` is the IANA zone the
 * API resolved for the coordinates, or null when it gave a fixed offset (such as
 * "Etc/GMT+2" over the ocean) or a name this browser does not know.
 *
 * @returns {{ ok: true, forecast: object } |
 *   { ok: false, reason: 'api-error' | 'invalid-data', message: string }}
 */
export function normalizeForecast(data) {
  if (isPlainObject(data) && data.error === true) {
    const message = typeof data.reason === 'string' && data.reason.trim() !== ''
      ? data.reason.trim().slice(0, MAX_MESSAGE_LENGTH)
      : 'No reason was given.';
    return { ok: false, reason: 'api-error', message };
  }
  try {
    requireObject(data, 'The reply');
    if (!isValidLatitude(data.latitude) || !isValidLongitude(data.longitude)) fail('The reply has no valid coordinates.');
    const elevation = data.elevation ?? null;
    if (elevation !== null && (typeof elevation !== 'number' || !Number.isFinite(elevation) || elevation < -1000 || elevation > 9000)) {
      fail('The reply has an invalid elevation.');
    }
    if (typeof data.timezone !== 'string') fail('The reply has no time zone.');
    return {
      ok: true,
      forecast: Object.freeze({
        latitude: data.latitude,
        longitude: data.longitude,
        elevation,
        timeZone: normalizeTimeZone(data.timezone),
        current: normalizeCurrent(data.current_units, data.current),
        hourly: normalizeHourly(data.hourly_units, data.hourly),
      }),
    };
  } catch (error) {
    if (error instanceof InvalidForecast) return { ok: false, reason: 'invalid-data', message: error.message };
    return { ok: false, reason: 'invalid-data', message: 'The reply could not be checked.' };
  }
}

/**
 * The parts of a reply that are kept in the weather cache: exactly the fields
 * normalizeForecast reads, so a cached copy is validated by the same rules on every read.
 */
export function forecastSource(data) {
  const pick = (object, keys) => Object.fromEntries(keys.filter((key) => Object.hasOwn(object, key)).map((key) => [key, object[key]]));
  return {
    latitude: data.latitude,
    longitude: data.longitude,
    elevation: data.elevation ?? null,
    timezone: data.timezone,
    current_units: pick(data.current_units, ['time', ...CURRENT_VARIABLES]),
    current: pick(data.current, ['time', 'interval', ...CURRENT_VARIABLES]),
    hourly_units: pick(data.hourly_units, ['time', ...HOURLY_VARIABLES]),
    hourly: pick(data.hourly, ['time', ...HOURLY_VARIABLES]),
  };
}

/**
 * Starts one forecast request. The returned promise always resolves, never rejects:
 *   { ok: true, forecast, source, fetchedAt } on a valid reply, or
 *   { ok: false, reason, message, status? } where reason is one of
 *   'offline' (the browser reports no connection, so nothing is sent), 'network',
 *   'timeout' (no complete reply within 8 seconds), 'http', 'api-error', 'invalid-json',
 *   'invalid-data', 'invalid-location', or 'cancelled'.
 * `cancel()` abandons the request.
 *
 * Dependencies are injectable for tests; the defaults are the browser's own.
 */
export function requestForecast(location, {
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = WEATHER_TIMEOUT_MS,
  setTimer = (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
  isOnline = () => globalThis.navigator?.onLine !== false,
  now = () => new Date(),
} = {}) {
  const controller = new AbortController();
  let stopped = null; // 'timeout' or 'cancelled', once the request has been aborted
  let timer = null;

  const failure = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });

  const run = async () => {
    let url;
    try {
      url = forecastUrl(location);
    } catch (error) {
      return failure('invalid-location', error.message);
    }
    if (!isOnline()) {
      return failure('offline', 'This device is offline.');
    }

    timer = setTimer(() => {
      stopped ??= 'timeout';
      controller.abort();
    }, timeoutMs);

    let response;
    try {
      response = await fetchImpl(url, { signal: controller.signal, credentials: 'omit', cache: 'no-store' });
    } catch {
      return stopped === null ? failure('network', 'The weather service could not be reached.') : failure(stopped, '');
    }

    let body;
    try {
      body = await response.json();
    } catch {
      if (stopped !== null) return failure(stopped, '');
      return response.ok
        ? failure('invalid-json', 'The weather service sent a reply that could not be read.')
        : failure('http', `The weather service answered with HTTP ${response.status}.`, { status: response.status });
    }
    if (stopped !== null) return failure(stopped, '');

    const result = normalizeForecast(body);
    if (!response.ok) {
      return result.ok === false && result.reason === 'api-error'
        ? failure('api-error', result.message, { status: response.status })
        : failure('http', `The weather service answered with HTTP ${response.status}.`, { status: response.status });
    }
    if (!result.ok) return failure(result.reason, result.message);
    return { ok: true, forecast: result.forecast, source: forecastSource(body), fetchedAt: now() };
  };

  const promise = run()
    .catch(() => failure('network', 'The weather request failed.'))
    .then((result) => {
      if (timer !== null) clearTimer(timer);
      if (result.reason === 'timeout') return { ...result, message: `The weather service did not answer within ${Math.round(timeoutMs / 1000)} seconds.` };
      if (result.reason === 'cancelled') return { ...result, message: 'The weather request was cancelled.' };
      return result;
    });

  return {
    promise,
    cancel() {
      stopped ??= 'cancelled';
      controller.abort();
    },
  };
}
