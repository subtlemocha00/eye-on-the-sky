import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import {
  CURRENT_VARIABLES,
  FORECAST_DAYS,
  FORECAST_ENDPOINT,
  HOURLY_VARIABLES,
  WEATHER_TIMEOUT_MS,
  forecastSource,
  forecastUrl,
  normalizeForecast,
  requestForecast,
} from '../js/weather.js';
import { GREENWICH_LOCATION, forecastReply, jsonResponse, manualTimers, mockFetch } from './weather-fixtures.mjs';

const clone = (value) => structuredClone(value);
const params = (url) => Object.fromEntries(new URL(url).searchParams);

// ---- Request

test('the request uses the documented endpoint, variables, units, zone, time format, and range', () => {
  assert.equal(FORECAST_ENDPOINT, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(WEATHER_TIMEOUT_MS, 8000);
  assert.equal(FORECAST_DAYS, 3);
  const url = forecastUrl(GREENWICH_LOCATION);
  assert.equal(url.split('?')[0], FORECAST_ENDPOINT);
  assert.deepEqual(params(url), {
    latitude: '51.4779',
    longitude: '-0.0015',
    elevation: '46',
    current: 'temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m',
    hourly: 'cloud_cover,precipitation_probability,precipitation,temperature_2m,relative_humidity_2m,dew_point_2m',
    timezone: 'auto',
    timeformat: 'unixtime',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
    forecast_days: '3',
  });
  assert.deepEqual([...CURRENT_VARIABLES], ['temperature_2m', 'relative_humidity_2m', 'precipitation', 'cloud_cover', 'wind_speed_10m']);
  assert.deepEqual([...HOURLY_VARIABLES], ['cloud_cover', 'precipitation_probability', 'precipitation', 'temperature_2m', 'relative_humidity_2m', 'dew_point_2m']);
});

test('the request has no API key, proxy, or geocoder, and the query is properly encoded', () => {
  const url = new URL(forecastUrl(GREENWICH_LOCATION));
  assert.equal(url.origin, 'https://api.open-meteo.com');
  assert.equal(url.pathname, '/v1/forecast');
  assert.doesNotMatch(url.search, /key|apikey|token|geocod|proxy/i);
  assert.match(url.search, /current=temperature_2m%2Crelative_humidity_2m/);
});

test('elevation is sent only when the location marks it as known', () => {
  assert.equal(params(forecastUrl({ ...GREENWICH_LOCATION, elevationMeters: 0, elevationKnown: false })).elevation, undefined);
  assert.equal(params(forecastUrl({ ...GREENWICH_LOCATION, elevationMeters: 0, elevationKnown: true })).elevation, '0');
  assert.equal(params(forecastUrl({ ...GREENWICH_LOCATION, elevationMeters: 12.5 })).elevation, '12.5');
  assert.equal(params(forecastUrl({ latitude: 10, longitude: 20 })).elevation, undefined);
});

test('coordinates are plain decimals, never exponent notation', () => {
  const p = params(forecastUrl({ latitude: 0.0000001, longitude: -0.000002, elevationKnown: false }));
  assert.equal(p.latitude, '0');
  assert.equal(p.longitude, '-0.000002');
  assert.equal(params(forecastUrl({ latitude: -33.8597, longitude: 151.2049 })).longitude, '151.2049');
});

test('invalid coordinates are refused before any request', () => {
  for (const bad of [null, {}, { latitude: 91, longitude: 0 }, { latitude: 0, longitude: '10' }, { latitude: Number.NaN, longitude: 0 }]) {
    assert.throws(() => forecastUrl(bad), RangeError);
  }
});

// ---- Response validation

test('a valid reply is converted to instants and plain values', () => {
  const result = normalizeForecast(forecastReply());
  assert.equal(result.ok, true);
  const { forecast } = result;
  assert.equal(forecast.timeZone, 'Europe/London');
  assert.equal(forecast.elevation, 33);
  assert.deepEqual(forecast.current, {
    time: Date.parse('2026-12-22T18:00:00Z'),
    intervalSeconds: 900,
    temperatureC: 9,
    relativeHumidity: 87,
    precipitationMm: 0.13,
    cloudCover: 100,
    windSpeedKmh: 10.1,
  });
  assert.equal(forecast.hourly.length, 72);
  assert.deepEqual(forecast.hourly[0], {
    time: Date.parse('2026-12-22T00:00:00Z'),
    cloudCover: 10,
    precipitationProbability: 5,
    precipitationMm: 0,
    temperatureC: 6,
    relativeHumidity: 60,
    dewPointC: -1.2,
  });
  assert.equal(forecast.hourly[71].time - forecast.hourly[0].time, 71 * 3_600_000);
  assert.ok(Object.isFrozen(forecast) && Object.isFrozen(forecast.hourly[0]));
});

test('null readings stay null and are never turned into 0', () => {
  const reply = forecastReply({ hourly: (t, i) => (i === 19 ? { cloud_cover: null, dew_point_2m: null } : {}), current: { wind_speed_10m: null } });
  const { forecast } = normalizeForecast(reply);
  assert.equal(forecast.hourly[19].cloudCover, null);
  assert.equal(forecast.hourly[19].dewPointC, null);
  assert.equal(forecast.current.windSpeedKmh, null);
});

test('a fixed-offset or unknown provider zone is kept as no zone, not an error', () => {
  for (const zone of ['Etc/GMT+2', 'GMT', 'UTC', 'Not/AZone']) {
    const result = normalizeForecast(forecastReply({ timezone: zone }));
    assert.equal(result.ok, true, zone);
    assert.equal(result.forecast.timeZone, null, zone);
  }
});

test('an API error reply is reported with its reason', () => {
  const result = normalizeForecast({ error: true, reason: 'Latitude must be in range of -90 to 90°. Given: 99.0.' });
  assert.deepEqual(result, { ok: false, reason: 'api-error', message: 'Latitude must be in range of -90 to 90°. Given: 99.0.' });
  assert.equal(normalizeForecast({ error: true }).message, 'No reason was given.');
  assert.equal(normalizeForecast({ error: true, reason: 'x'.repeat(500) }).message.length, 200);
});

test('malformed replies are rejected as invalid data', () => {
  const base = forecastReply();
  const cases = {
    'not an object': [],
    'null': null,
    'no coordinates': { ...clone(base), latitude: undefined },
    'bad elevation': { ...clone(base), elevation: 'high' },
    'no time zone': { ...clone(base), timezone: undefined },
    'missing current': { ...clone(base), current: undefined },
    'missing hourly': { ...clone(base), hourly: undefined },
    'missing hourly units': { ...clone(base), hourly_units: undefined },
  };
  const mutate = (fn) => { const copy = clone(base); fn(copy); return copy; };
  Object.assign(cases, {
    'ISO times instead of unixtime': mutate((r) => { r.hourly_units.time = 'iso8601'; }),
    'Fahrenheit': mutate((r) => { r.current_units.temperature_2m = '°F'; }),
    'mph wind': mutate((r) => { r.current_units.wind_speed_10m = 'mp/h'; }),
    'inches': mutate((r) => { r.hourly_units.precipitation = 'inch'; }),
    'missing current variable': mutate((r) => { delete r.current.cloud_cover; }),
    'missing hourly variable': mutate((r) => { delete r.hourly.dew_point_2m; }),
    'mismatched array lengths': mutate((r) => { r.hourly.cloud_cover.pop(); }),
    'hourly not an array': mutate((r) => { r.hourly.precipitation_probability = '5,5,5'; }),
    'empty hourly': mutate((r) => { for (const key of Object.keys(r.hourly)) r.hourly[key] = []; }),
    'non-hourly step': mutate((r) => { r.hourly.time[5] += 60; }),
    'out of order': mutate((r) => { [r.hourly.time[3], r.hourly.time[4]] = [r.hourly.time[4], r.hourly.time[3]]; }),
    'millisecond timestamps': mutate((r) => { r.hourly.time = r.hourly.time.map((t) => t * 1000); }),
    'string timestamp': mutate((r) => { r.current.time = '2026-12-22T18:00'; }),
    'fractional timestamp': mutate((r) => { r.current.time += 0.5; }),
    'bad interval': mutate((r) => { r.current.interval = 0; }),
    'cloud cover above 100%': mutate((r) => { r.hourly.cloud_cover[20] = 101; }),
    'negative probability': mutate((r) => { r.hourly.precipitation_probability[20] = -1; }),
    'humidity above 100%': mutate((r) => { r.current.relative_humidity_2m = 100.5; }),
    'impossible temperature': mutate((r) => { r.hourly.temperature_2m[2] = 75; }),
    'negative precipitation': mutate((r) => { r.current.precipitation = -0.1; }),
    'string reading': mutate((r) => { r.hourly.cloud_cover[1] = '10'; }),
    'boolean reading': mutate((r) => { r.current.cloud_cover = true; }),
  });
  for (const [name, reply] of Object.entries(cases)) {
    const result = normalizeForecast(reply);
    assert.equal(result.ok, false, name);
    assert.equal(result.reason, 'invalid-data', name);
    assert.equal(typeof result.message, 'string', name);
  }
});

test('non-finite values cannot arrive through JSON, and are rejected if present', () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
    const reply = forecastReply();
    reply.hourly.temperature_2m[10] = value;
    assert.equal(normalizeForecast(reply).ok, false);
  }
  assert.equal(JSON.parse(JSON.stringify({ v: Number.NaN })).v, null, 'JSON turns NaN into null, which means unavailable');
});

test('the cached source holds exactly the fields that are validated, and validates the same', () => {
  const reply = forecastReply({ extra: { generationtime_ms: 1, daily: { time: [] }, minutely_15: {} } });
  const source = forecastSource(reply);
  assert.deepEqual(Object.keys(source).sort(), ['current', 'current_units', 'elevation', 'hourly', 'hourly_units', 'latitude', 'longitude', 'timezone']);
  assert.deepEqual(normalizeForecast(JSON.parse(JSON.stringify(source))), normalizeForecast(reply));
});

// ---- Fetch lifecycle (fetch is always mocked; no live request)

test('a successful request returns the forecast, the source to cache, and the fetch time', async () => {
  const { fetchImpl, calls } = mockFetch(() => jsonResponse(forecastReply()));
  const timers = manualTimers();
  const fetchedAt = new Date('2026-12-22T18:00:05Z');
  const result = await requestForecast(GREENWICH_LOCATION, { fetchImpl, ...timers, now: () => fetchedAt }).promise;
  assert.equal(result.ok, true);
  assert.equal(result.fetchedAt, fetchedAt);
  assert.equal(result.forecast.hourly.length, 72);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, forecastUrl(GREENWICH_LOCATION));
  assert.equal(calls[0].init.credentials, 'omit');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.equal(timers.pending().length, 0, 'the 8-second timer is cleared');
});

test('the request is aborted after 8 seconds and reported as a timeout', async () => {
  const timers = manualTimers();
  let signal;
  const fetchImpl = (url, init) => {
    signal = init.signal;
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  };
  const handle = requestForecast(GREENWICH_LOCATION, { fetchImpl, ...timers });
  await Promise.resolve();
  assert.deepEqual(timers.pending().map((t) => t.ms), [8000]);
  assert.equal(signal.aborted, false);
  timers.fire();
  const result = await handle.promise;
  assert.equal(signal.aborted, true);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'timeout');
  assert.match(result.message, /8 seconds/);
});

test('a timeout while reading the body is still a timeout', async () => {
  const timers = manualTimers();
  const fetchImpl = async (url, init) => ({
    ok: true,
    status: 200,
    json: () => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
  });
  const handle = requestForecast(GREENWICH_LOCATION, { fetchImpl, ...timers });
  await new Promise((resolve) => setImmediate(resolve));
  timers.fire();
  assert.equal((await handle.promise).reason, 'timeout');
});

test('the real 8-second timer is used by default and cleared after a reply', async () => {
  const set = [];
  const cleared = [];
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => { set.push(ms); return realSet(fn, ms); };
  globalThis.clearTimeout = (id) => { cleared.push(id); return realClear(id); };
  try {
    const { fetchImpl } = mockFetch(() => jsonResponse(forecastReply()));
    const result = await requestForecast(GREENWICH_LOCATION, { fetchImpl }).promise;
    assert.equal(result.ok, true);
  } finally {
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
  }
  assert.deepEqual(set, [8000]);
  assert.equal(cleared.length, 1);
});

test('HTTP errors, API errors, invalid JSON, invalid data, and network failures resolve, never throw', async () => {
  const cases = [
    [() => jsonResponse('<html>Bad gateway</html>', 502), 'http', 502],
    [() => jsonResponse({ error: true, reason: 'Parameter hourly has invalid value' }, 400), 'api-error', 400],
    [() => jsonResponse('{"latitude": 51.4', 200), 'invalid-json'],
    [() => jsonResponse(forecastReply({ extra: { hourly_units: { time: 'iso8601' } } })), 'invalid-data'],
    [() => jsonResponse({ ok: true }, 500), 'http', 500],
    [() => { throw new TypeError('Failed to fetch'); }, 'network'],
  ];
  for (const [reply, reason, status] of cases) {
    const timers = manualTimers();
    const { fetchImpl } = mockFetch(reply);
    const result = await requestForecast(GREENWICH_LOCATION, { fetchImpl, ...timers }).promise;
    assert.equal(result.ok, false, reason);
    assert.equal(result.reason, reason);
    if (status !== undefined) assert.equal(result.status, status);
    assert.equal(typeof result.message, 'string');
    assert.equal(timers.pending().length, 0, `${reason}: timer cleared`);
  }
  const api = await requestForecast(GREENWICH_LOCATION, { fetchImpl: mockFetch(() => jsonResponse({ error: true, reason: 'Bad value' }, 400)).fetchImpl, ...manualTimers() }).promise;
  assert.equal(api.message, 'Bad value');
});

test('when the browser reports no connection nothing is sent', async () => {
  const { fetchImpl, calls } = mockFetch(() => jsonResponse(forecastReply()));
  const timers = manualTimers();
  const result = await requestForecast(GREENWICH_LOCATION, { fetchImpl, ...timers, isOnline: () => false }).promise;
  assert.equal(result.reason, 'offline');
  assert.equal(calls.length, 0);
  assert.equal(timers.pending().length, 0);
});

test('an invalid location makes no request', async () => {
  const { fetchImpl, calls } = mockFetch(() => jsonResponse(forecastReply()));
  const result = await requestForecast({ latitude: 200, longitude: 0 }, { fetchImpl, ...manualTimers() }).promise;
  assert.equal(result.reason, 'invalid-location');
  assert.equal(calls.length, 0);
});

test('cancel() aborts the request and reports it as cancelled', async () => {
  const timers = manualTimers();
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
  const handle = requestForecast(GREENWICH_LOCATION, { fetchImpl, ...timers });
  await Promise.resolve();
  handle.cancel();
  const result = await handle.promise;
  assert.equal(result.reason, 'cancelled');
  assert.equal(timers.pending().length, 0);
});

// ---- Isolation

test('only js/weather.js talks to the weather service, and the scrubber and views never load weather', async () => {
  const folder = new URL('../js/', import.meta.url);
  const sources = {};
  for (const file of await readdir(folder)) {
    if (file.endsWith('.js')) sources[file] = await readFile(new URL(file, folder), 'utf8');
  }
  const code = (file) => sources[file].replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual(Object.keys(sources).filter((file) => /open-meteo/i.test(code(file))), ['weather.js']);
  // P5: the bundled catalog is also fetched, but only from its own relative URL.
  // P6: the bundled facts are fetched the same way, only from their own relative URL.
  // P8: the bundled Sky Map star and constellation files are fetched the same way.
  assert.deepEqual(Object.keys(sources).filter((file) => /fetch\(/.test(code(file))), ['catalog.js', 'facts.js', 'sky-map-data.js', 'weather.js']);
  assert.match(sources['catalog.js'], /export const CATALOG_URL = '\.\/catalog\.json';/);
  assert.doesNotMatch(code('catalog.js'), /https?:/, 'the catalog is never fetched from another site');
  assert.match(sources['facts.js'], /export const FACTS_URL = '\.\/facts\.json';/);
  assert.doesNotMatch(code('facts.js'), /https?:/, 'the facts are never fetched from another site');
  assert.match(sources['sky-map-data.js'], /export const SKY_STARS_URL = '\.\/sky-stars\.json';/);
  assert.match(sources['sky-map-data.js'], /export const SKY_CONSTELLATIONS_URL = '\.\/sky-constellations\.json';/);
  assert.doesNotMatch(code('sky-map-data.js'), /https?:/, 'the sky map data is never fetched from another site');
  for (const file of ['observing-ui.js', 'object-view.js', 'pointing-view.js', 'sky.js', 'time-selection.js', 'pointing.js', 'pointing-reference.js', 'router.js',
    'catalog.js', 'fixed-objects.js', 'bortle.js', 'moon-interference.js', 'facts.js', 'fact-selection.js', 'fact-history.js', 'facts-ui.js',
    'sky-map.js', 'sky-map-data.js', 'sky-map-export.js', 'sky-map-ui.js', 'sky-projection.js']) {
    assert.doesNotMatch(sources[file], /weather|outlook|tonight-ui/, file);
  }
  for (const file of ['astro-core.js', 'astro-events.js', 'twilight.js']) {
    assert.doesNotMatch(sources[file], /weather|outlook/, `${file}: astronomy does not depend on weather`);
  }
});
