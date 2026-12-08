import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEATHER_QUERY,
  WEATHER_RECORD_VERSION,
  createWeatherRecord,
  formatAge,
  loadWeatherRecord,
  saveWeatherRecord,
  sameWeatherRequest,
  weatherAgeMinutes,
  weatherRequestKey,
} from '../js/weather-cache.js';
import { forecastSource, normalizeForecast } from '../js/weather.js';
import { LOCATION_KEY, SETTINGS_KEY, memoryStorage } from './helpers.mjs';
import { GREENWICH_LOCATION, forecastReply } from './weather-fixtures.mjs';

const WEATHER_KEY = 'eots.weather.v1';
const FETCHED_AT = new Date('2026-12-22T18:00:05.000Z');

function savedStorage(location = GREENWICH_LOCATION, reply = forecastReply()) {
  const storage = memoryStorage();
  const saved = saveWeatherRecord(storage, createWeatherRecord({ location, source: forecastSource(reply), fetchedAt: FETCHED_AT }));
  assert.equal(saved, true);
  return storage;
}

function storedRecord(storage) {
  return JSON.parse(storage.data.get(WEATHER_KEY));
}

test('a saved record has the version, fetch time, request coordinates, query, and validated source', () => {
  const storage = savedStorage();
  const record = storedRecord(storage);
  assert.equal(record.version, WEATHER_RECORD_VERSION);
  assert.equal(record.fetchedAt, '2026-12-22T18:00:05.000Z');
  assert.deepEqual(record.request, { latitude: 51.4779, longitude: -0.0015, elevationMeters: 46 });
  assert.equal(record.query, WEATHER_QUERY);
  assert.match(WEATHER_QUERY, /timeformat=unixtime/);
  assert.match(WEATHER_QUERY, /temperature_unit=celsius&wind_speed_unit=kmh&precipitation_unit=mm/);
  assert.equal(record.response.timezone, 'Europe/London');
  assert.equal(record.response.hourly_units.dew_point_2m, '°C');
  assert.deepEqual([...storage.data.keys()], [WEATHER_KEY], 'only the weather key is written');
});

test('the saved forecast loads back for the same location, identical to the live one', () => {
  const reply = forecastReply();
  const loaded = loadWeatherRecord(savedStorage(GREENWICH_LOCATION, reply), GREENWICH_LOCATION);
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.fetchedAt.getTime(), FETCHED_AT.getTime());
  assert.deepEqual(loaded.forecast, normalizeForecast(reply).forecast);
});

test('a time-zone-only change still matches; other coordinates or elevation do not', () => {
  const storage = savedStorage();
  assert.equal(loadWeatherRecord(storage, { ...GREENWICH_LOCATION, timeZone: 'America/Toronto' }).status, 'ok');
  assert.equal(loadWeatherRecord(storage, { ...GREENWICH_LOCATION, latitude: 51.48 }).status, 'other-location');
  assert.equal(loadWeatherRecord(storage, { ...GREENWICH_LOCATION, longitude: 0 }).status, 'other-location');
  assert.equal(loadWeatherRecord(storage, { ...GREENWICH_LOCATION, elevationMeters: 47 }).status, 'other-location');
  assert.equal(loadWeatherRecord(storage, { ...GREENWICH_LOCATION, elevationMeters: 0, elevationKnown: false }).status, 'other-location');
});

test('unknown elevation is stored as null and matches only unknown elevation', () => {
  const unknown = { ...GREENWICH_LOCATION, elevationMeters: 0, elevationKnown: false };
  assert.deepEqual(weatherRequestKey(unknown), { latitude: 51.4779, longitude: -0.0015, elevationMeters: null });
  const storage = savedStorage(unknown);
  assert.equal(storedRecord(storage).request.elevationMeters, null);
  assert.equal(loadWeatherRecord(storage, unknown).status, 'ok');
  assert.equal(loadWeatherRecord(storage, { ...unknown, elevationMeters: 0, elevationKnown: true }).status, 'other-location');
  assert.equal(sameWeatherRequest(weatherRequestKey(unknown), weatherRequestKey(GREENWICH_LOCATION)), false);
});

test('missing, unavailable, and unreadable storage are safe', () => {
  assert.deepEqual(loadWeatherRecord(memoryStorage(), GREENWICH_LOCATION), { status: 'missing' });
  assert.deepEqual(loadWeatherRecord(null, GREENWICH_LOCATION), { status: 'unavailable' });
  assert.deepEqual(loadWeatherRecord(memoryStorage({ [WEATHER_KEY]: '{}' }, { failGet: true }), GREENWICH_LOCATION), { status: 'unavailable' });
  assert.equal(saveWeatherRecord(null, {}), false);
  assert.equal(saveWeatherRecord(memoryStorage({}, { failSet: true }), createWeatherRecord({
    location: GREENWICH_LOCATION, source: forecastSource(forecastReply()), fetchedAt: FETCHED_AT,
  })), false);
});

test('corrupt or tampered records are ignored, never used', () => {
  const good = storedRecord(savedStorage());
  const variants = {
    'invalid JSON': '{"version": 1, "fetchedAt"',
    'array': '[]',
    'wrong version': JSON.stringify({ ...good, version: 2 }),
    'bad fetchedAt': JSON.stringify({ ...good, fetchedAt: 'yesterday' }),
    'numeric fetchedAt': JSON.stringify({ ...good, fetchedAt: 1797962405000 }),
    'no request': JSON.stringify({ ...good, request: undefined }),
    'bad request latitude': JSON.stringify({ ...good, request: { ...good.request, latitude: 'x' } }),
    'no response': JSON.stringify({ ...good, response: undefined }),
    'mismatched hourly arrays': JSON.stringify({ ...good, response: { ...good.response, hourly: { ...good.response.hourly, cloud_cover: [1, 2] } } }),
    'cloud cover out of range': JSON.stringify({ ...good, response: { ...good.response, current: { ...good.response.current, cloud_cover: 250 } } }),
    'wrong units': JSON.stringify({ ...good, response: { ...good.response, current_units: { ...good.response.current_units, temperature_2m: '°F' } } }),
  };
  for (const [name, raw] of Object.entries(variants)) {
    assert.equal(loadWeatherRecord(memoryStorage({ [WEATHER_KEY]: raw }), GREENWICH_LOCATION).status, 'corrupt', name);
  }
  assert.equal(loadWeatherRecord(memoryStorage({ [WEATHER_KEY]: JSON.stringify({ ...good, query: 'older-query' }) }), GREENWICH_LOCATION).status, 'incompatible');
});

test('weather storage is independent: a corrupt weather record does not touch location or settings', () => {
  const location = JSON.stringify(GREENWICH_LOCATION);
  const settings = '{"nightMode":true}';
  const storage = memoryStorage({ [LOCATION_KEY]: location, [SETTINGS_KEY]: settings, [WEATHER_KEY]: '{corrupt' });
  assert.equal(loadWeatherRecord(storage, GREENWICH_LOCATION).status, 'corrupt');
  saveWeatherRecord(storage, createWeatherRecord({ location: GREENWICH_LOCATION, source: forecastSource(forecastReply()), fetchedAt: FETCHED_AT }));
  assert.equal(storage.data.get(LOCATION_KEY), location);
  assert.equal(storage.data.get(SETTINGS_KEY), settings);
  assert.equal(loadWeatherRecord(storage, GREENWICH_LOCATION).status, 'ok');
});

test('age is whole minutes and never negative, even when the clock goes backwards', () => {
  const at = (iso) => new Date(iso);
  assert.equal(weatherAgeMinutes(FETCHED_AT, at('2026-12-22T18:00:05Z')), 0);
  assert.equal(weatherAgeMinutes(FETCHED_AT, at('2026-12-22T18:01:04Z')), 0);
  assert.equal(weatherAgeMinutes(FETCHED_AT, at('2026-12-22T18:01:05Z')), 1);
  assert.equal(weatherAgeMinutes(FETCHED_AT, at('2026-12-22T20:15:05Z')), 135);
  assert.equal(weatherAgeMinutes(FETCHED_AT, at('2026-12-25T18:00:05Z')), 3 * 24 * 60);
  assert.equal(weatherAgeMinutes(FETCHED_AT, at('2026-12-22T17:00:00Z')), 0, 'clock skew');
});

test('age text: minutes, hours, and days', () => {
  assert.equal(formatAge(0), 'just now');
  assert.equal(formatAge(1), '1 min ago');
  assert.equal(formatAge(59), '59 min ago');
  assert.equal(formatAge(60), '1 h ago');
  assert.equal(formatAge(135), '2 h 15 min ago');
  assert.equal(formatAge(24 * 60 - 1), '23 h 59 min ago');
  assert.equal(formatAge(24 * 60), '1 day ago');
  assert.equal(formatAge(3 * 24 * 60 + 70), '3 days ago');
});
