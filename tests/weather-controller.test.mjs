import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeatherController } from '../js/weather-controller.js';
import { createWeatherRecord, loadWeatherRecord } from '../js/weather-cache.js';
import { forecastSource, normalizeForecast } from '../js/weather.js';
import { LOCATION_KEY, memoryStorage } from './helpers.mjs';
import { GREENWICH_LOCATION, forecastReply } from './weather-fixtures.mjs';

const WEATHER_KEY = 'eots.weather.v1';
const settle = () => new Promise((resolve) => setImmediate(resolve));

// A request stand-in: each call is recorded and answered later by the test.
function requests() {
  const calls = [];
  const request = (location) => {
    let resolve;
    const call = { location, cancelled: false, promise: new Promise((r) => { resolve = r; }) };
    call.answer = (result) => resolve(result);
    call.cancel = () => { call.cancelled = true; resolve({ ok: false, reason: 'cancelled', message: '' }); };
    calls.push(call);
    return { promise: call.promise, cancel: call.cancel };
  };
  return { request, calls };
}

const success = (fetchedAt = new Date('2026-12-22T18:00:05Z'), reply = forecastReply()) => ({
  ok: true, forecast: normalizeForecast(reply).forecast, source: forecastSource(reply), fetchedAt,
});

function cachedStorage(location = GREENWICH_LOCATION, fetchedAt = new Date('2026-12-22T15:00:00Z')) {
  return memoryStorage({
    [WEATHER_KEY]: JSON.stringify(createWeatherRecord({ location, source: forecastSource(forecastReply()), fetchedAt })),
  });
}

test('the first location loads the saved forecast and asks for a new one, once', async () => {
  const { request, calls } = requests();
  const storage = cachedStorage();
  const changes = [];
  const weather = createWeatherController({ request, storage: () => storage, onChange: (s) => changes.push(s) });
  weather.setLocation(GREENWICH_LOCATION);
  assert.equal(calls.length, 1);
  let state = weather.state();
  assert.equal(state.pending, true);
  assert.equal(state.data.origin, 'cache');
  assert.equal(state.data.fetchedAt.toISOString(), '2026-12-22T15:00:00.000Z');

  calls[0].answer(success());
  await settle();
  state = weather.state();
  assert.equal(state.pending, false);
  assert.equal(state.data.origin, 'network');
  assert.equal(state.saved, true);
  assert.deepEqual(state.lastResult, { ok: true });
  assert.equal(loadWeatherRecord(storage, GREENWICH_LOCATION).fetchedAt.toISOString(), '2026-12-22T18:00:05.000Z');
  assert.ok(changes.length >= 2);
});

test('refresh is ignored while a request is running, so duplicate taps make one request', async () => {
  const { request, calls } = requests();
  const weather = createWeatherController({ request, storage: () => memoryStorage() });
  weather.setLocation(GREENWICH_LOCATION);
  assert.equal(weather.refresh(), false);
  assert.equal(weather.refresh(), false);
  assert.equal(calls.length, 1);
  calls[0].answer(success());
  await settle();
  assert.equal(weather.refresh(), true);
  assert.equal(weather.refresh(), false);
  assert.equal(calls.length, 2);
});

test('the same coordinates (a time-zone-only change, or the same record again) never fetch again', () => {
  const { request, calls } = requests();
  const weather = createWeatherController({ request, storage: () => memoryStorage() });
  weather.setLocation(GREENWICH_LOCATION);
  weather.setLocation({ ...GREENWICH_LOCATION });
  weather.setLocation({ ...GREENWICH_LOCATION, timeZone: 'America/Toronto', timeZoneSource: 'manual' });
  weather.setLocation({ ...GREENWICH_LOCATION, timeZone: 'Europe/London', timeZoneSource: 'device', timestamp: '2026-12-22T19:00:00.000Z' });
  assert.equal(calls.length, 1);
});

test('new coordinates cancel the old request, drop its result, and never show the old place’s weather', async () => {
  const { request, calls } = requests();
  const storage = cachedStorage();
  const weather = createWeatherController({ request, storage: () => storage });
  weather.setLocation(GREENWICH_LOCATION);
  const elsewhere = { ...GREENWICH_LOCATION, latitude: 43.6532, longitude: -79.3832, elevationMeters: 76 };
  weather.setLocation(elsewhere);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].cancelled, true);
  assert.equal(weather.state().data, null, 'the Greenwich cache is not shown for Toronto');
  assert.equal(weather.state().cacheStatus, 'other-location');

  calls[0].answer(success());
  await settle();
  assert.equal(weather.state().pending, true, 'the stale reply is ignored');
  assert.equal(weather.state().data, null);

  calls[1].answer(success(new Date('2026-12-22T18:01:00Z')));
  await settle();
  assert.equal(weather.state().data.origin, 'network');
  assert.deepEqual(JSON.parse(storage.data.get(WEATHER_KEY)).request, { latitude: 43.6532, longitude: -79.3832, elevationMeters: 76 });
});

test('an elevation change is a new request', () => {
  const { request, calls } = requests();
  const weather = createWeatherController({ request, storage: () => memoryStorage() });
  weather.setLocation(GREENWICH_LOCATION);
  weather.setLocation({ ...GREENWICH_LOCATION, elevationMeters: 60 });
  assert.equal(calls.length, 2);
});

test('a failure keeps the last good forecast on screen and in storage', async () => {
  const { request, calls } = requests();
  const storage = cachedStorage();
  const before = storage.data.get(WEATHER_KEY);
  const weather = createWeatherController({ request, storage: () => storage });
  weather.setLocation(GREENWICH_LOCATION);
  calls[0].answer({ ok: false, reason: 'timeout', message: 'The weather service did not answer within 8 seconds.' });
  await settle();
  const state = weather.state();
  assert.equal(state.data.origin, 'cache');
  assert.deepEqual(state.lastResult, { ok: false, reason: 'timeout', message: 'The weather service did not answer within 8 seconds.' });
  assert.equal(storage.data.get(WEATHER_KEY), before, 'not overwritten');

  // A later network success, then a failed refresh: the network data stays.
  weather.refresh();
  calls[1].answer(success());
  await settle();
  weather.refresh();
  calls[2].answer({ ok: false, reason: 'invalid-data', message: 'hourly.time is not a valid list.' });
  await settle();
  assert.equal(weather.state().data.origin, 'network');
  assert.equal(weather.state().lastResult.reason, 'invalid-data');
  assert.equal(loadWeatherRecord(storage, GREENWICH_LOCATION).fetchedAt.toISOString(), '2026-12-22T18:00:05.000Z');
});

test('without any saved forecast a failure leaves no data, and nothing is written', async () => {
  const { request, calls } = requests();
  const storage = memoryStorage({ [LOCATION_KEY]: JSON.stringify(GREENWICH_LOCATION) });
  const weather = createWeatherController({ request, storage: () => storage });
  weather.setLocation(GREENWICH_LOCATION);
  calls[0].answer({ ok: false, reason: 'offline', message: 'This device is offline.' });
  await settle();
  assert.equal(weather.state().data, null);
  assert.equal(weather.state().cacheStatus, 'missing');
  assert.equal(storage.data.has(WEATHER_KEY), false);
  assert.equal(storage.data.get(LOCATION_KEY), JSON.stringify(GREENWICH_LOCATION));
});

test('a corrupt saved forecast is treated as none', () => {
  const { request } = requests();
  const storage = memoryStorage({ [WEATHER_KEY]: '{"version":1,' });
  const weather = createWeatherController({ request, storage: () => storage });
  weather.setLocation(GREENWICH_LOCATION);
  assert.equal(weather.state().data, null);
  assert.equal(weather.state().cacheStatus, 'corrupt');
});

test('a reply that cannot be saved is still shown, and the save failure is reported', async () => {
  const { request, calls } = requests();
  const weather = createWeatherController({ request, storage: () => memoryStorage({}, { failSet: true }) });
  weather.setLocation(GREENWICH_LOCATION);
  calls[0].answer(success());
  await settle();
  assert.equal(weather.state().data.origin, 'network');
  assert.equal(weather.state().saved, false);
});

test('storage unavailable: weather still works for the session', async () => {
  const { request, calls } = requests();
  const weather = createWeatherController({ request, storage: () => null });
  weather.setLocation(GREENWICH_LOCATION);
  assert.equal(weather.state().cacheStatus, 'unavailable');
  calls[0].answer(success());
  await settle();
  assert.equal(weather.state().data.origin, 'network');
  assert.equal(weather.state().saved, false);
});

test('clearing the location cancels the request and clears the weather; refresh needs a location', () => {
  const { request, calls } = requests();
  const weather = createWeatherController({ request, storage: () => memoryStorage() });
  assert.equal(weather.refresh(), false);
  weather.setLocation(GREENWICH_LOCATION);
  weather.setLocation(null);
  assert.equal(calls[0].cancelled, true);
  assert.equal(weather.state().location, null);
  assert.equal(weather.state().pending, false);
  assert.equal(weather.refresh(), false);
  assert.equal(calls.length, 1);
});
