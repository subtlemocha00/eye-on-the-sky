import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { SITES, at, HOUR_MS, MINUTE_MS } from './astro-fixtures.mjs';
import { createObserver } from '../js/astro-core.js';
import { searchTwilight } from '../js/twilight.js';
import { normalizeForecast } from '../js/weather.js';
import {
  DEW_RISK_MAX_SPREAD_C,
  MIN_FORECAST_COVERAGE,
  OUTLOOK_THRESHOLDS,
  dewPointMagnus,
  evaluateDew,
  evaluateWeather,
  eveningWindow,
  expectedSampleCount,
  nextDate,
  outlookTier,
  startOfZonedDay,
  weatherTimeZone,
  windowSamples,
} from '../js/outlook.js';
import { forecastReply } from './weather-fixtures.mjs';

before(async () => {
  await loadAstronomyEngine();
});

const SANTIAGO = Object.freeze({ latitude: -33.4489, longitude: -70.6693, elevationMeters: 570 });

// An hourly series of plain samples, as normalizeForecast produces, starting at `first`.
function samples(first, rows) {
  return rows.map((row, i) => ({
    time: at(first).getTime() + i * HOUR_MS,
    cloudCover: 10,
    precipitationProbability: 5,
    precipitationMm: 0,
    temperatureC: 6,
    relativeHumidity: 60,
    dewPointC: -1,
    ...row,
  }));
}
const window = (start, end) => ({ start: at(start), end: at(end) });

// ---- Thresholds

test('the approved thresholds are the documented constants', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(OUTLOOK_THRESHOLDS)), {
    clear: { maxMeanCloudCover: 25, maxPrecipitationProbability: 20 },
    partlyCloudy: { maxMeanCloudCover: 60, maxPrecipitationProbability: 40 },
  });
  assert.equal(MIN_FORECAST_COVERAGE, 0.75);
  assert.equal(DEW_RISK_MAX_SPREAD_C, 3.0);
  assert.ok(Object.isFrozen(OUTLOOK_THRESHOLDS) && Object.isFrozen(OUTLOOK_THRESHOLDS.clear));
});

test('clear skies: below and at both limits, and just above each', () => {
  assert.equal(outlookTier(0, 0), 'clear');
  assert.equal(outlookTier(24.9, 19), 'clear');
  assert.equal(outlookTier(25, 20), 'clear', 'both limits are inclusive');
  assert.equal(outlookTier(25.0001, 20), 'partly-cloudy');
  assert.equal(outlookTier(25, 21), 'partly-cloudy');
  assert.equal(outlookTier(10, 20.5), 'partly-cloudy');
});

test('partly cloudy: below and at both limits, and stay inside just above each', () => {
  assert.equal(outlookTier(26, 0), 'partly-cloudy');
  assert.equal(outlookTier(59.9, 39), 'partly-cloudy');
  assert.equal(outlookTier(60, 40), 'partly-cloudy', 'both limits are inclusive');
  assert.equal(outlookTier(60.0001, 40), 'stay-inside');
  assert.equal(outlookTier(60, 41), 'stay-inside');
});

test('stay inside when either partly-cloudy limit is exceeded, even if the other is perfect', () => {
  assert.equal(outlookTier(0, 41), 'stay-inside');
  assert.equal(outlookTier(61, 0), 'stay-inside');
  assert.equal(outlookTier(100, 100), 'stay-inside');
});

test('the tier refuses missing values instead of treating them as 0', () => {
  for (const [cloud, chance] of [[null, 0], [0, null], [Number.NaN, 0], [0, undefined]]) {
    assert.throws(() => outlookTier(cloud, chance), TypeError);
  }
});

// ---- Window samples and coverage

test('samples are chosen by instant in [start, end): start included, end excluded', () => {
  const hourly = samples('2026-12-22T00:00:00Z', Array(30).fill({}));
  const win = window('2026-12-22T18:00:00Z', '2026-12-23T00:00:00Z');
  const inside = windowSamples(hourly, win);
  assert.deepEqual(inside.map((s) => new Date(s.time).toISOString().slice(11, 16)), ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00']);
  assert.equal(expectedSampleCount(hourly, win), 6);
  const offGrid = window('2026-12-22T17:57:49Z', '2026-12-23T00:00:00Z');
  assert.equal(windowSamples(hourly, offGrid)[0].time, at('2026-12-22T18:00:00Z').getTime());
  assert.equal(expectedSampleCount(hourly, offGrid), 6);
  assert.equal(expectedSampleCount(hourly, window('2026-12-22T22:50:00Z', '2026-12-22T23:00:00Z')), 0);
  assert.equal(expectedSampleCount(hourly, window('2026-12-22T22:50:00Z', '2026-12-22T23:00:00.001Z')), 1);
  assert.equal(expectedSampleCount([], offGrid), 0);
});

test('a half-hour-offset grid is respected (zones such as Asia/Kolkata)', () => {
  const hourly = samples('2026-12-21T18:30:00Z', Array(30).fill({}));
  const win = window('2026-12-22T13:05:00Z', '2026-12-22T18:30:00Z');
  assert.equal(expectedSampleCount(hourly, win), 5);
  assert.deepEqual(windowSamples(hourly, win).map((s) => new Date(s.time).toISOString().slice(11, 16)), ['13:30', '14:30', '15:30', '16:30', '17:30']);
});

test('the evening mean uses cloud cover, and precipitation uses the highest hour, not the average', () => {
  const hourly = samples('2026-12-22T18:00:00Z', [
    { cloudCover: 0, precipitationProbability: 0 },
    { cloudCover: 10, precipitationProbability: 0 },
    { cloudCover: 20, precipitationProbability: 45 },
    { cloudCover: 30, precipitationProbability: 0 },
  ]);
  const result = evaluateWeather(hourly, window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z'));
  assert.equal(result.status, 'ok');
  assert.equal(result.meanCloudCover, 15);
  assert.equal(result.maxPrecipitationProbability, 45, 'the average would be 11.25');
  assert.equal(result.tier, 'stay-inside', 'one wet hour is enough');
  assert.deepEqual(result.coverage, { valid: 4, expected: 4, ratio: 1 });
});

test('exact boundaries reached through averaging are inclusive', () => {
  const win = window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z');
  const clear = evaluateWeather(samples('2026-12-22T18:00:00Z', [
    { cloudCover: 20, precipitationProbability: 20 }, { cloudCover: 30 }, { cloudCover: 25 }, { cloudCover: 25 },
  ]), win);
  assert.equal(clear.meanCloudCover, 25);
  assert.equal(clear.tier, 'clear');
  const partly = evaluateWeather(samples('2026-12-22T18:00:00Z', [
    { cloudCover: 50, precipitationProbability: 40 }, { cloudCover: 70 }, { cloudCover: 60 }, { cloudCover: 60 },
  ]), win);
  assert.equal(partly.meanCloudCover, 60);
  assert.equal(partly.tier, 'partly-cloudy');
});

test('missing samples are skipped, not counted as 0, while coverage stays at 75% or more', () => {
  const win = window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z');
  const hourly = samples('2026-12-22T18:00:00Z', [
    { cloudCover: 30, precipitationProbability: 0 },
    { cloudCover: null, precipitationProbability: null },
    { cloudCover: 30 },
    { cloudCover: 30 },
  ]);
  const result = evaluateWeather(hourly, win);
  assert.equal(result.status, 'ok');
  assert.equal(result.meanCloudCover, 30, 'a 0 for the missing hour would give 22.5 and "clear"');
  assert.equal(result.tier, 'partly-cloudy');
  assert.deepEqual(result.coverage, { valid: 3, expected: 4, ratio: 0.75 });
});

test('below 75% paired coverage there is no tier', () => {
  const win = window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z');
  const twoMissing = samples('2026-12-22T18:00:00Z', [{}, { cloudCover: null }, { precipitationProbability: null }, {}]);
  const result = evaluateWeather(twoMissing, win);
  assert.deepEqual(result, { status: 'unavailable', reason: 'incomplete', coverage: { valid: 2, expected: 4, ratio: 0.5 } });

  // Forecast ends part-way through the window: missing hours count against coverage.
  const short = samples('2026-12-22T18:00:00Z', [{}, {}]);
  assert.equal(evaluateWeather(short, win).reason, 'incomplete');
});

test('a window outside the forecast, or shorter than an hour step, gives no tier', () => {
  const hourly = samples('2026-12-20T00:00:00Z', Array(48).fill({}));
  assert.equal(evaluateWeather(hourly, window('2026-12-22T18:00:00Z', '2026-12-23T00:00:00Z')).reason, 'outside-forecast');
  assert.equal(evaluateWeather(hourly, window('2026-12-20T22:50:00Z', '2026-12-20T23:00:00Z')).reason, 'window-too-short');
  assert.equal(evaluateWeather([], window('2026-12-22T18:00:00Z', '2026-12-23T00:00:00Z')).reason, 'window-too-short');
});

test('a full reply from the API flows into a tier (normalized samples)', () => {
  const reply = forecastReply({
    hourly: (t) => (t >= at('2026-12-22T20:00:00Z').getTime() ? { cloud_cover: 30 } : {}),
  });
  const { forecast } = normalizeForecast(reply);
  const result = evaluateWeather(forecast.hourly, window('2026-12-22T17:57:49Z', '2026-12-23T00:00:00Z'));
  assert.equal(result.meanCloudCover, (10 * 2 + 30 * 4) / 6);
  assert.equal(result.tier, 'clear');
});

// ---- Magnus dew point

test('Magnus dew point for ordinary values', () => {
  // Commonly published values (20 °C at 50% is about 9.3 °C; 10 °C at 80% about 6.7 °C).
  assert.ok(Math.abs(dewPointMagnus(20, 50) - 9.3) < 0.1);
  assert.ok(Math.abs(dewPointMagnus(10, 80) - 6.7) < 0.1);
  // Independent check of the inversion: the saturation vapour pressure at the dew point is
  // RH × the saturation vapour pressure at the air temperature, e_s(T) = 6.112·exp(aT/(b+T)).
  const es = (t) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));
  for (const [t, rh] of [[20, 50], [10, 80], [-5, 70], [30, 30], [0.5, 95], [-30, 40], [45, 10]]) {
    const td = dewPointMagnus(t, rh);
    assert.ok(td < t, `${t}, ${rh}`);
    assert.ok(Math.abs(es(td) / es(t) - rh / 100) < 1e-12, `${t}, ${rh}`);
  }
});

test('Magnus at 100% humidity equals the air temperature', () => {
  for (const t of [-40, -5, 0, 12.3, 35]) {
    assert.ok(Math.abs(dewPointMagnus(t, 100) - t) < 1e-9, String(t));
  }
});

test('Magnus edge cases return null rather than NaN, Infinity, or a clamped value', () => {
  assert.equal(dewPointMagnus(15, 0), null, '0% humidity has no dew point');
  assert.equal(dewPointMagnus(15, -5), null);
  assert.equal(dewPointMagnus(15, 100.1), null, 'over 100% is invalid, not clamped');
  assert.equal(dewPointMagnus(-46, 50), null, 'below the formula range');
  assert.equal(dewPointMagnus(61, 50), null, 'above the formula range');
  for (const [t, rh] of [[Number.NaN, 50], [15, Number.NaN], [Number.POSITIVE_INFINITY, 50], [15, null], [null, 50], ['15', 50]]) {
    assert.equal(dewPointMagnus(t, rh), null, `${t}, ${rh}`);
  }
  const veryDry = dewPointMagnus(30, 0.5);
  assert.ok(Number.isFinite(veryDry) && veryDry < -30, String(veryDry));
});

// ---- Dew risk

test('the returned dew point is preferred; Magnus is used only when it is missing', () => {
  const win = window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z');
  const hourly = samples('2026-12-22T18:00:00Z', [
    { temperatureC: 8, dewPointC: 2, relativeHumidity: 99 },
    { temperatureC: 8, dewPointC: 2, relativeHumidity: 99 },
    { temperatureC: 8, dewPointC: 2, relativeHumidity: 99 },
    { temperatureC: 8, dewPointC: 2, relativeHumidity: 99 },
  ]);
  const result = evaluateDew(hourly, win);
  assert.equal(result.minSpreadC, 6, 'the 99% humidity would give a spread near 0.1 °C');
  assert.equal(result.warning, false);
  assert.equal(result.derivedCount, 0);

  const derived = evaluateDew(samples('2026-12-22T18:00:00Z', [
    { temperatureC: 10, dewPointC: null, relativeHumidity: 80 }, {}, {}, {},
  ]), win);
  assert.equal(derived.derivedCount, 1);
  assert.equal(derived.minSpreadC, 3.3, '10 − 6.71 = 3.29, to 0.1 °C');
  assert.equal(derived.warning, false);
  assert.equal(derived.minSpreadAt.toISOString(), '2026-12-22T18:00:00.000Z');
});

test('the warning boundary is 3.0 °C inclusive, compared at forecast precision', () => {
  const win = window('2026-12-22T18:00:00Z', '2026-12-22T19:00:00Z');
  const one = (temperatureC, dewPointC) => evaluateDew(samples('2026-12-22T18:00:00Z', [{ temperatureC, dewPointC }]), win);
  assert.equal(one(13.3, 10.3).warning, true, '13.3 − 10.3 is 3.0000000000000018 in floating point');
  assert.equal(one(13.3, 10.3).minSpreadC, 3);
  assert.equal(one(10, 7).warning, true);
  assert.equal(one(10, 7.1).warning, true);
  assert.equal(one(10.1, 7).warning, false);
  assert.equal(one(10.1, 7).minSpreadC, 3.1);
  assert.equal(one(5, 5.2).warning, true, 'a dew point above the air temperature (fog) warns');
});

test('the minimum spread over the window is reported, with its time', () => {
  const result = evaluateDew(samples('2026-12-22T18:00:00Z', [
    { temperatureC: 9, dewPointC: 3 },
    { temperatureC: 7, dewPointC: 3.5 },
    { temperatureC: 6, dewPointC: 3.6 },
    { temperatureC: 6, dewPointC: 3 },
  ]), window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z'));
  assert.equal(result.minSpreadC, 2.4);
  assert.equal(result.minSpreadAt.toISOString(), '2026-12-22T20:00:00.000Z');
  assert.equal(result.warning, true);
});

test('insufficient dew data is unavailable, never an all-clear', () => {
  const win = window('2026-12-22T18:00:00Z', '2026-12-22T22:00:00Z');
  const sparse = samples('2026-12-22T18:00:00Z', [
    {}, { temperatureC: null }, { dewPointC: null, relativeHumidity: null }, { dewPointC: null, relativeHumidity: 0 },
  ]);
  assert.deepEqual(evaluateDew(sparse, win), { status: 'unavailable', reason: 'incomplete', coverage: { valid: 1, expected: 4, ratio: 0.25 } });
  assert.equal(evaluateDew(samples('2026-12-20T00:00:00Z', [{}]), win).reason, 'outside-forecast');
  assert.equal(evaluateDew([], win).status, 'unavailable');
});

// ---- Calendar days and the evening window (real engine)

test('local midnight is a calendar boundary, not start + 24 hours (Toronto DST)', () => {
  const day = (y, m, d) => startOfZonedDay({ year: y, month: m, day: d }, 'America/Toronto');
  assert.equal(day(2026, 3, 8).toISOString(), '2026-03-08T05:00:00.000Z');
  assert.equal((day(2026, 3, 9) - day(2026, 3, 8)) / HOUR_MS, 23, 'spring forward');
  assert.equal((day(2026, 11, 2) - day(2026, 11, 1)) / HOUR_MS, 25, 'fall back');
  assert.equal((day(2026, 12, 23) - day(2026, 12, 22)) / HOUR_MS, 24);
  assert.deepEqual(nextDate({ year: 2026, month: 12, day: 31 }), { year: 2027, month: 1, day: 1 });
  assert.deepEqual(nextDate({ year: 2028, month: 2, day: 28 }), { year: 2028, month: 2, day: 29 });
});

test('a skipped midnight starts the day at the first instant after the gap (America/Santiago)', () => {
  const start = startOfZonedDay({ year: 2026, month: 9, day: 6 }, 'America/Santiago');
  assert.equal(start.toISOString(), '2026-09-06T04:00:00.000Z', '01:00 −03, as 00:00 does not exist');
  const result = eveningWindow({ observer: createObserver(SANTIAGO), timeZone: 'America/Santiago', now: at('2026-09-05T20:00:00Z') });
  assert.equal(result.ok, true);
  assert.equal(result.end.toISOString(), '2026-09-06T04:00:00.000Z');
});

test('Greenwich: astronomical dusk from the P2 twilight search through the following local midnight', () => {
  const observer = createObserver(SITES.greenwich);
  const result = eveningWindow({ observer, timeZone: 'Europe/London', now: at('2026-12-22T18:00:00Z') });
  assert.equal(result.ok, true);
  assert.deepEqual(result.date, { year: 2026, month: 12, day: 22 });
  const twilight = searchTwilight(observer, at('2026-12-22T12:00:00Z'));
  assert.equal(result.start.getTime(), twilight.astronomical.dusk.date.getTime(), 'the P2 dusk, not a reimplementation');
  assert.equal(result.start.toISOString().slice(0, 16), '2026-12-22T17:57');
  assert.equal(result.end.toISOString(), '2026-12-23T00:00:00.000Z');
  assert.equal(result.twilight.darkness.found, true);
});

test('the observing date is the zone’s calendar date: after midnight it is the coming evening', () => {
  const observer = createObserver(SITES.greenwich);
  const result = eveningWindow({ observer, timeZone: 'Europe/London', now: at('2026-12-23T01:00:00Z') });
  assert.deepEqual(result.date, { year: 2026, month: 12, day: 23 });
  assert.equal(result.end.toISOString(), '2026-12-24T00:00:00.000Z');
});

test('a window that crosses the UTC date (Toronto), with instants independent of the display zone', () => {
  const observer = createObserver(SITES.toronto);
  const evening = eveningWindow({ observer, timeZone: 'America/Toronto', now: at('2026-12-22T21:00:00Z') });
  const late = eveningWindow({ observer, timeZone: 'America/Toronto', now: at('2026-12-23T04:30:00Z') });
  assert.deepEqual(late.date, { year: 2026, month: 12, day: 22 }, '23:30 in Toronto is still the 22nd');
  assert.equal(late.end.toISOString(), '2026-12-23T05:00:00.000Z');
  assert.equal(evening.start.getTime(), late.start.getTime());
  assert.ok(late.start.toISOString().startsWith('2026-12-22T23:'), 'dusk is on the 22nd in UTC, midnight on the 23rd');
});

test('Toronto windows on both 2026 DST dates end at that zone’s midnight', () => {
  const observer = createObserver(SITES.toronto);
  const cases = [
    ['2026-03-07T20:00:00Z', '2026-03-08T05:00:00.000Z'],
    ['2026-03-08T20:00:00Z', '2026-03-09T04:00:00.000Z'],
    ['2026-10-31T20:00:00Z', '2026-11-01T04:00:00.000Z'],
    ['2026-11-01T20:00:00Z', '2026-11-02T05:00:00.000Z'],
  ];
  for (const [now, end] of cases) {
    const result = eveningWindow({ observer, timeZone: 'America/Toronto', now: at(now) });
    assert.equal(result.ok, true, now);
    assert.equal(result.end.toISOString(), end, now);
    assert.ok(result.start < result.end);
  }
});

test('the window follows the zone it is given: P1 manual and device zones are used as passed', () => {
  const observer = createObserver(SITES.greenwich);
  const london = eveningWindow({ observer, timeZone: 'Europe/London', now: at('2026-12-22T18:00:00Z') });
  const toronto = eveningWindow({ observer, timeZone: 'America/Toronto', now: at('2026-12-22T18:00:00Z') });
  assert.equal(london.end.toISOString(), '2026-12-23T00:00:00.000Z');
  assert.equal(toronto.end.toISOString(), '2026-12-23T05:00:00.000Z', 'a different zone gives a different local midnight');
  // The search starts from each zone's local noon; the engine's search converges to the same
  // instant within its own precision.
  assert.ok(Math.abs(london.start - toronto.start) < 1000, 'the dusk instant does not depend on the zone');
});

test('missing zone, no dusk, dusk after midnight, and a too-short window are explicit, with no invented times', () => {
  const greenwich = createObserver(SITES.greenwich);
  assert.deepEqual(eveningWindow({ observer: greenwich, timeZone: null, now: at('2026-12-22T18:00:00Z') }), { ok: false, reason: 'no-zone' });

  const midsummer = eveningWindow({ observer: greenwich, timeZone: 'Europe/London', now: at('2026-06-21T15:00:00Z') });
  assert.equal(midsummer.ok, false);
  assert.equal(midsummer.reason, 'no-dusk');
  assert.equal(midsummer.start, undefined);
  assert.equal(midsummer.twilight.astronomical.dusk.found, false);

  const may20 = eveningWindow({ observer: greenwich, timeZone: 'Europe/London', now: at('2026-05-20T15:00:00Z') });
  assert.equal(may20.reason, 'dusk-after-midnight', 'dusk at 00:22 BST');
  assert.equal(may20.start, undefined);

  const may15 = eveningWindow({ observer: greenwich, timeZone: 'Europe/London', now: at('2026-05-15T15:00:00Z') });
  assert.equal(may15.ok, true);
  assert.equal((may15.end - may15.start) / MINUTE_MS < 11, true, 'about 10 minutes');
  const hourly = samples('2026-05-15T00:00:00Z', Array(48).fill({}));
  assert.equal(evaluateWeather(hourly, may15).reason, 'window-too-short');
});

test('high latitude: no twilight at midsummer is handled; the polar-night evening still has a window (Tromsø)', () => {
  const observer = createObserver(SITES.tromso);
  const summer = eveningWindow({ observer, timeZone: 'Europe/Oslo', now: at('2026-06-21T12:00:00Z') });
  assert.equal(summer.reason, 'no-dusk');
  const winter = eveningWindow({ observer, timeZone: 'Europe/Oslo', now: at('2026-12-21T12:00:00Z') });
  assert.equal(winter.ok, true);
  assert.equal(winter.end.toISOString(), '2026-12-21T23:00:00.000Z');
});

// ---- Weather time zone

test('weather times use the P1 zone; the provider zone only when P1 has none; otherwise no zone', () => {
  const forecast = normalizeForecast(forecastReply({ timezone: 'Europe/London' })).forecast;
  assert.deepEqual(weatherTimeZone('America/Toronto', forecast), { timeZone: 'America/Toronto', source: 'observing' });
  assert.deepEqual(weatherTimeZone(null, forecast), { timeZone: 'Europe/London', source: 'provider' });
  assert.deepEqual(weatherTimeZone(null, null), { timeZone: null, source: null });
  const ocean = normalizeForecast(forecastReply({ timezone: 'Etc/GMT+2' })).forecast;
  assert.deepEqual(weatherTimeZone(null, ocean), { timeZone: null, source: null }, 'a fixed offset is never used');
});
