import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { SITES, at } from './astro-fixtures.mjs';
import { memoryStorage, validLocationRecord, LOCATION_KEY } from './helpers.mjs';
import { loadLocation } from '../js/location.js';
import {
  AstronomyError,
  OBSERVABLE_BODIES,
  bodyIllumination,
  bodyPosition,
  createObserver,
  normalizeAzimuth,
  observableBodyPositions,
  observerInputError,
} from '../js/astro-core.js';

let engine;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
});
// Tests that swap in a modified engine restore the real one.
afterEach(() => {
  globalThis.Astronomy = engine;
});

/** Smallest angle between two azimuths, in degrees. */
const azimuthGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

// ---------------------------------------------------------------- observer

test('createObserver builds the engine Observer from a P1 location record', () => {
  const record = validLocationRecord();
  const observer = createObserver(record);
  assert.ok(observer instanceof engine.Observer);
  assert.equal(observer.latitude, record.latitude);
  assert.equal(observer.longitude, record.longitude);
  assert.equal(observer.height, record.elevationMeters);
});

test('the saved location flows from the P1 storage layer into an observer', () => {
  const storage = memoryStorage({ [LOCATION_KEY]: JSON.stringify(validLocationRecord({ latitude: SITES.sydney.latitude, longitude: SITES.sydney.longitude })) });
  const { location } = loadLocation(storage);
  const observer = createObserver(location);
  assert.equal(observer.latitude, SITES.sydney.latitude);
  assert.equal(observer.longitude, SITES.sydney.longitude);
});

test('unknown elevation uses 0 metres', () => {
  assert.equal(createObserver(validLocationRecord({ elevationMeters: 0, elevationKnown: false })).height, 0);
  assert.equal(createObserver({ latitude: 10, longitude: 20 }).height, 0);
  assert.equal(createObserver({ latitude: 10, longitude: 20, elevationMeters: null }).height, 0);
});

test('range edges are accepted', () => {
  for (const [latitude, longitude, elevationMeters] of [[90, 180, 9000], [-90, -180, -500], [0, 0, 0]]) {
    const observer = createObserver({ latitude, longitude, elevationMeters });
    assert.deepEqual([observer.latitude, observer.longitude, observer.height], [latitude, longitude, elevationMeters]);
  }
});

test('invalid latitude, longitude, and elevation are rejected before reaching the engine', () => {
  const cases = [
    [{ latitude: 90.0001, longitude: 0 }, /Latitude/],
    [{ latitude: -91, longitude: 0 }, /Latitude/],
    [{ latitude: Number.NaN, longitude: 0 }, /Latitude/],
    [{ latitude: '51.5', longitude: 0 }, /Latitude/],
    [{ longitude: 0 }, /Latitude/],
    [{ latitude: 0, longitude: 180.5 }, /Longitude/],
    [{ latitude: 0, longitude: -181 }, /Longitude/],
    [{ latitude: 0, longitude: Number.POSITIVE_INFINITY }, /Longitude/],
    [{ latitude: 0, longitude: 0, elevationMeters: 9001 }, /Elevation/],
    [{ latitude: 0, longitude: 0, elevationMeters: -501 }, /Elevation/],
    [{ latitude: 0, longitude: 0, elevationMeters: Number.NaN }, /Elevation/],
    [{ latitude: 0, longitude: 0, elevationMeters: '46' }, /Elevation/],
    [null, /location is required/],
    [undefined, /location is required/],
  ];
  for (const [input, message] of cases) {
    assert.match(observerInputError(input), message, JSON.stringify(input));
    assert.throws(() => createObserver(input), (error) => error instanceof RangeError && message.test(error.message));
  }
});

test('a missing engine is reported as an AstronomyError', () => {
  globalThis.Astronomy = undefined;
  assert.throws(() => createObserver(SITES.greenwich), AstronomyError);
});

// ------------------------------------------------- azimuth convention

test('normalizeAzimuth keeps navigational degrees in [0, 360)', () => {
  const cases = [[0, 0], [90, 90], [180, 180], [270, 270], [359.5, 359.5], [360, 0], [-0.5, 359.5], [-90, 270],
    [720.25, 0.25], [-360, 0], [-0, 0], [-1e-15, 0], [1e-12, 1e-12]];
  for (const [input, expected] of cases) {
    const result = normalizeAzimuth(input);
    assert.ok(Math.abs(result - expected) < 1e-9, `${input} -> ${result}`);
    assert.ok(result >= 0 && result < 360);
    assert.ok(!Object.is(result, -0));
  }
  assert.throws(() => normalizeAzimuth(Number.NaN), AstronomyError);
});

// Geometry oracle independent of the code under test: for local sidereal time LST, a
// point at right ascension LST is on the meridian; south of the zenith it must be at
// azimuth 180°, north of it at 0°. On the celestial equator, hour angle −6 h is the
// east point of the horizon (90°) and +6 h the west point (270°).
test('the pinned engine uses navigational azimuth: N 0°, E 90°, S 180°, W 270°', () => {
  for (const site of [SITES.greenwich, SITES.sydney]) {
    const observer = createObserver(site);
    const date = at('2026-12-22T21:00:00Z');
    const lst = (engine.SiderealTime(date) + site.longitude / 15 + 24) % 24;
    const horizon = (ra, dec) => engine.Horizon(date, observer, (ra + 24) % 24, dec);

    const south = horizon(lst, site.latitude - 30);
    assert.ok(azimuthGap(south.azimuth, 180) < 1e-3, `south: ${south.azimuth}`);
    assert.ok(Math.abs(south.altitude - 60) < 1e-3);

    const north = horizon(lst, site.latitude + 20 > 89 ? 89 : site.latitude + 20);
    assert.ok(azimuthGap(north.azimuth, 0) < 1e-3, `north: ${north.azimuth}`);

    const east = horizon(lst + 6, 0);
    assert.ok(azimuthGap(east.azimuth, 90) < 1e-3, `east: ${east.azimuth}`);
    assert.ok(Math.abs(east.altitude) < 1e-3);

    const west = horizon(lst - 6, 0);
    assert.ok(azimuthGap(west.azimuth, 270) < 1e-3, `west: ${west.azimuth}`);
  }
});

test('real bodies follow the convention: due south at a northern transit, due north at a southern one', () => {
  // Jupiter (declination about +15° in Dec 2026) crosses the meridian south of the zenith at
  // Greenwich (51.5° N) and north of the zenith at Sydney (33.9° S).
  const greenwich = createObserver(SITES.greenwich);
  const sydney = createObserver(SITES.sydney);
  const northernTransit = engine.SearchHourAngle('Jupiter', greenwich, 0, at('2026-12-21T00:00:00Z'), +1).time.date;
  const southernTransit = engine.SearchHourAngle('Jupiter', sydney, 0, at('2026-12-30T12:00:00Z'), +1).time.date;

  const fromGreenwich = bodyPosition('Jupiter', northernTransit, greenwich);
  assert.ok(azimuthGap(fromGreenwich.azimuth, 180) < 0.01, String(fromGreenwich.azimuth));
  const fromSydney = bodyPosition('Jupiter', southernTransit, sydney);
  assert.ok(azimuthGap(fromSydney.azimuth, 0) < 0.01, String(fromSydney.azimuth));
  assert.ok(fromSydney.azimuth >= 0 && fromSydney.azimuth < 360);
  // Transit altitude is 90° minus the angle between the zenith and the body's declination.
  assert.ok(Math.abs(fromGreenwich.altitude - (90 - (SITES.greenwich.latitude - fromGreenwich.decDeg))) < 0.05);
  assert.ok(Math.abs(fromSydney.altitude - (90 - (fromSydney.decDeg - SITES.sydney.latitude))) < 0.05);
});

test('bodies rise in the eastern half and set in the western half', () => {
  for (const [site, body, startIso] of [
    [SITES.greenwich, 'Moon', '2026-12-22T12:00:00Z'],
    [SITES.greenwich, 'Saturn', '2026-12-22T00:00:00Z'],
    [SITES.sydney, 'Jupiter', '2026-12-30T00:00:00Z'],
  ]) {
    const observer = createObserver(site);
    const rise = engine.SearchRiseSet(body, observer, +1, at(startIso), 1).date;
    const set = engine.SearchRiseSet(body, observer, -1, at(startIso), 1).date;
    const atRise = bodyPosition(body, rise, observer).azimuth;
    const atSet = bodyPosition(body, set, observer).azimuth;
    assert.ok(atRise > 0 && atRise < 180, `${body} rises at ${atRise}`);
    assert.ok(atSet > 180 && atSet < 360, `${body} sets at ${atSet}`);
  }
});

// ------------------------------------------------------------ positions

test('bodyPosition returns the documented shape with finite, in-range values', () => {
  const observer = createObserver(SITES.greenwich);
  const date = at('2026-12-22T21:00:00Z');
  const moon = bodyPosition('Moon', date, observer);
  assert.deepEqual(Object.keys(moon).sort(), ['altitude', 'azimuth', 'body', 'date', 'decDeg', 'raHours']);
  assert.equal(moon.body, 'Moon');
  assert.equal(moon.date.getTime(), date.getTime());
  assert.notEqual(moon.date, date, 'the result holds its own Date copy');
  assert.ok(moon.raHours >= 0 && moon.raHours < 24);
  assert.ok(moon.decDeg >= -90 && moon.decDeg <= 90);
  assert.ok(moon.azimuth >= 0 && moon.azimuth < 360);
  assert.ok(moon.altitude >= -90 && moon.altitude <= 90);
});

test('positions call Equator(body, date, observer, true, true) then Horizon(..., "normal")', () => {
  const calls = [];
  globalThis.Astronomy = {
    ...engine,
    Equator: (...args) => { calls.push(['Equator', ...args]); return engine.Equator(...args); },
    Horizon: (...args) => { calls.push(['Horizon', ...args]); return engine.Horizon(...args); },
  };
  const observer = createObserver(SITES.greenwich);
  const date = at('2026-12-22T21:00:00Z');
  const result = bodyPosition('Saturn', date, observer);

  assert.equal(calls.length, 2);
  const [equatorCall, horizonCall] = calls;
  assert.deepEqual(equatorCall.slice(0, 2), ['Equator', 'Saturn']);
  assert.equal(equatorCall[2], date, 'the Date is passed directly, unshifted');
  assert.equal(equatorCall[3], observer);
  assert.deepEqual(equatorCall.slice(4), [true, true]);
  assert.equal(horizonCall[1], date);
  assert.equal(horizonCall[2], observer);
  assert.equal(horizonCall[3], result.raHours);
  assert.equal(horizonCall[4], result.decDeg);
  assert.equal(horizonCall[5], 'normal');

  // Same numbers as the documented call sequence made directly.
  const eq = engine.Equator('Saturn', date, observer, true, true);
  const hor = engine.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  assert.equal(result.azimuth, hor.azimuth);
  assert.equal(result.altitude, hor.altitude);
});

test('altitude includes normal refraction (it differs from the airless value near the horizon)', () => {
  const observer = createObserver(SITES.greenwich);
  // Moonrise: the body sits on the horizon, where refraction is about half a degree.
  const rise = engine.SearchRiseSet('Moon', observer, +1, at('2026-12-22T12:00:00Z'), 1).date;
  const eq = engine.Equator('Moon', rise, observer, true, true);
  const airless = engine.Horizon(rise, observer, eq.ra, eq.dec).altitude;
  const refracted = bodyPosition('Moon', rise, observer).altitude;
  assert.ok(refracted - airless > 0.3 && refracted - airless < 0.7, `${refracted} vs ${airless}`);
});

test('invalid bodies, instants, and observers are rejected', () => {
  const observer = createObserver(SITES.greenwich);
  const date = at('2026-12-22T21:00:00Z');
  for (const body of ['Sun', 'Earth', 'Pluto', 'moon', 'Star1', '', undefined, null]) {
    assert.throws(() => bodyPosition(body, date, observer), TypeError, String(body));
  }
  for (const bad of [new Date(Number.NaN), '2026-12-22T21:00:00Z', Date.parse('2026-12-22T21:00:00Z'), null, undefined]) {
    assert.throws(() => bodyPosition('Moon', bad, observer), TypeError, String(bad));
  }
  assert.throws(() => bodyPosition('Moon', date, { latitude: 51, longitude: 0, height: 0 }), TypeError);
  const mutated = createObserver(SITES.greenwich);
  mutated.longitude = 500;
  assert.throws(() => bodyPosition('Moon', date, mutated), TypeError);
});

test('engine failures and non-finite results become AstronomyError', () => {
  const observer = createObserver(SITES.greenwich);
  const date = at('2026-12-22T21:00:00Z');
  globalThis.Astronomy = { ...engine, Equator: () => { throw 'engine refused'; } };
  assert.throws(() => bodyPosition('Moon', date, observer), (error) => error instanceof AstronomyError && error.message === 'engine refused');
  globalThis.Astronomy = { ...engine, Horizon: () => ({ azimuth: Number.NaN, altitude: 10 }) };
  assert.throws(() => bodyPosition('Moon', date, observer), AstronomyError);
  globalThis.Astronomy = { ...engine, Horizon: () => ({ azimuth: 10, altitude: Number.POSITIVE_INFINITY }) };
  assert.throws(() => bodyPosition('Moon', date, observer), AstronomyError);
});

// ---------------------------------------------------------- illumination

test('Moon illumination is a 0–1 fraction: about 0 at new moon and about 1 at full moon', () => {
  // The engine's own lunar-phase search is the reference for when new and full moon occur.
  const newMoon = engine.SearchMoonPhase(0, at('2026-12-01T00:00:00Z'), 40).date;
  const fullMoon = engine.SearchMoonPhase(180, at('2026-12-01T00:00:00Z'), 40).date;
  assert.ok(bodyIllumination('Moon', newMoon).phaseFraction < 0.01);
  assert.ok(bodyIllumination('Moon', fullMoon).phaseFraction > 0.99);

  for (let day = 0; day < 30; day += 1) {
    const { phaseFraction } = bodyIllumination('Moon', new Date(Date.parse('2026-12-01T00:00:00Z') + day * 86_400_000));
    assert.ok(phaseFraction >= 0 && phaseFraction <= 1, String(phaseFraction));
  }
});

test('illumination returns the documented shape and plausible magnitudes (lower is brighter)', () => {
  const date = at('2026-12-24T00:00:00Z');
  const moon = bodyIllumination('Moon', date);
  assert.deepEqual(Object.keys(moon).sort(), ['body', 'date', 'magnitude', 'phaseFraction']);
  assert.equal(moon.date.getTime(), date.getTime());
  const jupiter = bodyIllumination('Jupiter', date);
  const saturn = bodyIllumination('Saturn', date);
  const neptune = bodyIllumination('Neptune', date);
  assert.ok(moon.magnitude < -11 && moon.magnitude > -13.5, `Moon ${moon.magnitude}`);
  assert.ok(jupiter.magnitude < -1.5 && jupiter.magnitude > -3.2, `Jupiter ${jupiter.magnitude}`);
  assert.ok(saturn.magnitude < 1.5 && saturn.magnitude > -0.6, `Saturn ${saturn.magnitude}`);
  assert.ok(neptune.magnitude > 7.5 && neptune.magnitude < 8.1, `Neptune ${neptune.magnitude}`);
  assert.ok(moon.magnitude < jupiter.magnitude && jupiter.magnitude < saturn.magnitude && saturn.magnitude < neptune.magnitude);
  assert.equal(moon.magnitude, engine.Illumination('Moon', date).mag);
  assert.equal(moon.phaseFraction, engine.Illumination('Moon', date).phase_fraction);
});

test('Illumination is never called for the Sun', () => {
  const bodies = [];
  globalThis.Astronomy = { ...engine, Illumination: (body, date) => { bodies.push(body); return engine.Illumination(body, date); } };
  assert.throws(() => bodyIllumination('Sun', at('2026-12-24T00:00:00Z')), TypeError);
  for (const body of OBSERVABLE_BODIES) bodyIllumination(body, at('2026-12-24T00:00:00Z'));
  assert.equal(bodies.includes('Sun'), false);
  assert.deepEqual(bodies, [...OBSERVABLE_BODIES]);
});

test('an out-of-range or non-finite illumination result is an AstronomyError', () => {
  globalThis.Astronomy = { ...engine, Illumination: () => ({ mag: 1, phase_fraction: 1.5 }) };
  assert.throws(() => bodyIllumination('Moon', at('2026-12-24T00:00:00Z')), AstronomyError);
  globalThis.Astronomy = { ...engine, Illumination: () => ({ mag: Number.NaN, phase_fraction: 0.5 }) };
  assert.throws(() => bodyIllumination('Moon', at('2026-12-24T00:00:00Z')), AstronomyError);
});

// ---------------------------------------------------------- Sun exclusion

test('the observable-body list excludes the Sun and Earth and cannot be changed', () => {
  assert.deepEqual([...OBSERVABLE_BODIES], ['Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']);
  assert.ok(Object.isFrozen(OBSERVABLE_BODIES));
  assert.throws(() => { OBSERVABLE_BODIES.push('Sun'); }, TypeError);
});

test('observableBodyPositions returns every observable body and never the Sun', () => {
  for (const site of [SITES.greenwich, SITES.sydney]) {
    const results = observableBodyPositions(at('2026-12-22T21:00:00Z'), createObserver(site));
    assert.deepEqual(results.map((result) => result.body), [...OBSERVABLE_BODIES]);
    assert.equal(results.some((result) => result.body === 'Sun'), false);
    for (const result of results) {
      assert.ok(Number.isFinite(result.azimuth) && Number.isFinite(result.altitude));
    }
  }
});
