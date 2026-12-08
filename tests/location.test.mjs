import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLocation,
  effectiveTimeZone,
  formatCoordinate,
  loadLocation,
  locationFromGpsPosition,
  saveLocation,
  validateLocationInput,
  withTimeZone,
} from '../js/location.js';
import { loadSettings } from '../js/settings.js';
import { GREENWICH, LOCATION_KEY, SETTINGS_KEY, SYDNEY, memoryStorage, validLocationRecord } from './helpers.mjs';

const NOW = new Date('2026-12-08T20:00:00Z');
const input = (latitude, longitude, elevation = '') => ({ latitude, longitude, elevation });

test('latitude bounds are inclusive and out-of-range values are rejected', () => {
  for (const value of ['-90', '90', '0', '51.4779', '+12.5', '.5', '-0']) {
    assert.equal(validateLocationInput(input(value, '0')).ok, true, value);
  }
  for (const value of ['-90.0001', '90.0001', '91', '-180']) {
    const result = validateLocationInput(input(value, '0'));
    assert.equal(result.ok, false, value);
    assert.equal(result.errors.latitude, 'Latitude must be between −90 and 90.');
  }
});

test('longitude bounds are inclusive and out-of-range values are rejected', () => {
  for (const value of ['-180', '180', '-0.0015', '151.2049']) {
    assert.equal(validateLocationInput(input('0', value)).ok, true, value);
  }
  for (const value of ['-180.0001', '180.0001', '360']) {
    const result = validateLocationInput(input('0', value));
    assert.equal(result.errors.longitude, 'Longitude must be between −180 and 180.');
  }
});

test('values are never clamped, wrapped, or swapped', () => {
  const result = validateLocationInput(input('51.4779', '-0.0015', '46'));
  assert.deepEqual(result.value, { latitude: 51.4779, longitude: -0.0015, elevationMeters: 46, elevationKnown: true });
  assert.equal(validateLocationInput(input('0', '190')).ok, false);
});

test('empty required fields get field-specific messages', () => {
  const result = validateLocationInput(input('  ', ''));
  assert.equal(result.errors.latitude, 'Enter a latitude.');
  assert.equal(result.errors.longitude, 'Enter a longitude.');
  assert.equal(result.errors.elevation, undefined);
});

test('malformed and non-finite input is rejected', () => {
  for (const value of ['abc', 'NaN', 'Infinity', '-Infinity', '1e2', '12..5', '--3', '43.6 N', '0x10', '1 2', '.', '-']) {
    const result = validateLocationInput(input(value, value, value));
    assert.equal(result.ok, false, value);
    assert.ok(result.errors.latitude && result.errors.longitude && result.errors.elevation, value);
  }
  assert.equal(validateLocationInput(input('43,65', '0')).errors.latitude, 'Use a dot for decimals, such as 43.6532.');
  assert.equal(validateLocationInput(input('1'.repeat(400), '0')).ok, false);
});

test('elevation is optional: blank means unknown and 0 m', () => {
  assert.deepEqual(validateLocationInput(input('1', '2', '')).value, { latitude: 1, longitude: 2, elevationMeters: 0, elevationKnown: false });
  assert.deepEqual(validateLocationInput(input('1', '2', '0')).value, { latitude: 1, longitude: 2, elevationMeters: 0, elevationKnown: true });
  assert.equal(validateLocationInput(input('1', '2', '1250.5')).value.elevationMeters, 1250.5);
  assert.equal(validateLocationInput(input('1', '2', '-430')).value.elevationMeters, -430);
  assert.equal(validateLocationInput(input('1', '2', '9001')).errors.elevation, 'Elevation must be between −500 and 9,000 metres.');
  assert.equal(validateLocationInput(input('1', '2', '-501')).ok, false);
});

test('GPS: valid fix with altitude', () => {
  const result = locationFromGpsPosition({ coords: { ...SYDNEY, altitude: 39.4, accuracy: 12.6 } });
  assert.deepEqual(result, { ok: true, value: { ...SYDNEY, elevationMeters: 39.4, elevationKnown: true }, accuracyMeters: 12.6 });
});

test('GPS: missing or implausible altitude keeps the fix and uses the unknown-elevation default', () => {
  for (const altitude of [null, undefined, Number.NaN, Infinity, 20000, -9000]) {
    const result = locationFromGpsPosition({ coords: { ...GREENWICH, altitude, accuracy: 30 } });
    assert.equal(result.ok, true);
    assert.equal(result.value.elevationMeters, 0);
    assert.equal(result.value.elevationKnown, false);
  }
});

test('GPS: invalid coordinates are refused', () => {
  for (const coords of [{ latitude: 91, longitude: 0 }, { latitude: 0, longitude: -181 }, { latitude: Number.NaN, longitude: 0 }, { latitude: '1', longitude: 2 }, {}]) {
    assert.equal(locationFromGpsPosition({ coords }).ok, false);
  }
  assert.equal(locationFromGpsPosition(null).ok, false);
});

test('new location uses the device zone as a provisional fallback', () => {
  const value = validateLocationInput(input('51.4779', '-0.0015', '46')).value;
  const location = createLocation(value, 'manual', { previous: null, deviceTimeZone: 'Europe/London', now: NOW });
  assert.deepEqual(location, {
    latitude: 51.4779,
    longitude: -0.0015,
    elevationMeters: 46,
    elevationKnown: true,
    source: 'manual',
    timestamp: '2026-12-08T20:00:00.000Z',
    timeZone: 'Europe/London',
    timeZoneSource: 'device',
  });
});

test('without a valid device zone the time zone is unset, never UTC', () => {
  for (const deviceTimeZone of [null, 'UTC', 'Etc/UTC', 'Not/AZone']) {
    const location = createLocation({ ...SYDNEY, elevationMeters: 0, elevationKnown: false }, 'gps', { previous: null, deviceTimeZone, now: NOW });
    assert.equal(location.timeZone, null);
    assert.equal(location.timeZoneSource, null);
  }
});

test('a manual zone overrides the device fallback', () => {
  const base = createLocation({ ...SYDNEY, elevationMeters: 0, elevationKnown: false }, 'gps', { previous: null, deviceTimeZone: 'America/Toronto', now: NOW });
  const manual = withTimeZone(base, 'Australia/Sydney', 'manual');
  assert.deepEqual(effectiveTimeZone(manual, 'America/Toronto'), { timeZone: 'Australia/Sydney', timeZoneSource: 'manual' });
  assert.throws(() => withTimeZone(base, 'UTC-5', 'manual'), TypeError);
  assert.throws(() => withTimeZone(base, 'Australia/Sydney', 'forecast'), TypeError);
});

test('replacing coordinates resets a manual zone to the device fallback; elevation-only edits keep it', () => {
  const previous = validLocationRecord(); // manual Europe/London
  const elevationOnly = createLocation({ ...GREENWICH, elevationMeters: 60, elevationKnown: true }, 'manual', { previous, deviceTimeZone: 'America/Toronto', now: NOW });
  assert.equal(elevationOnly.timeZone, 'Europe/London');
  assert.equal(elevationOnly.timeZoneSource, 'manual');

  const moved = createLocation({ ...SYDNEY, elevationMeters: 0, elevationKnown: false }, 'gps', { previous, deviceTimeZone: 'America/Toronto', now: NOW });
  assert.equal(moved.timeZone, 'America/Toronto');
  assert.equal(moved.timeZoneSource, 'device');
});

test('save then load round-trips the record and only writes the location key', () => {
  const storage = memoryStorage({ [SETTINGS_KEY]: '{"nightMode":true,"bortleClass":4}' });
  const record = validLocationRecord({ source: 'gps', timeZoneSource: 'device', timeZone: 'Europe/London' });
  assert.equal(saveLocation(storage, record), true);
  assert.deepEqual(loadLocation(storage), { location: record, issue: null, available: true });
  assert.equal(storage.data.get(SETTINGS_KEY), '{"nightMode":true,"bortleClass":4}');
});

test('missing location key: no location, no issue, no write', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadLocation(storage), { location: null, issue: null, available: true });
  assert.equal(storage.writes, 0);
});

test('corrupt or incomplete location records are not used and report an issue', () => {
  const cases = ['{bad', '[]', '"x"', 'null', JSON.stringify(validLocationRecord({ latitude: 95 })),
    JSON.stringify(validLocationRecord({ longitude: '0' })), JSON.stringify(validLocationRecord({ source: 'saved' })),
    JSON.stringify(validLocationRecord({ latitude: undefined }))];
  for (const raw of cases) {
    const result = loadLocation(memoryStorage({ [LOCATION_KEY]: raw }));
    assert.equal(result.location, null, raw);
    assert.match(result.issue, /could not be read/, raw);
  }
});

test('bad elevation or time zone falls back on its own, keeping the coordinates', () => {
  const badElevation = loadLocation(memoryStorage({ [LOCATION_KEY]: JSON.stringify(validLocationRecord({ elevationMeters: 'high' })) }));
  assert.equal(badElevation.location.latitude, GREENWICH.latitude);
  assert.equal(badElevation.location.elevationMeters, 0);
  assert.equal(badElevation.location.elevationKnown, false);
  assert.match(badElevation.issue, /elevation/);

  for (const zone of [{ timeZone: 'Mars/Olympus', timeZoneSource: 'manual' }, { timeZone: '+05:00', timeZoneSource: 'manual' },
    { timeZone: 'Europe/London', timeZoneSource: 'guess' }, { timeZone: 'Europe/London', timeZoneSource: null }]) {
    const result = loadLocation(memoryStorage({ [LOCATION_KEY]: JSON.stringify(validLocationRecord(zone)) }));
    assert.equal(result.location.timeZone, null, JSON.stringify(zone));
    assert.equal(result.location.timeZoneSource, null);
    assert.match(result.issue, /time zone/);
    assert.deepEqual(effectiveTimeZone(result.location, 'Europe/Paris'), { timeZone: 'Europe/Paris', timeZoneSource: 'device' });
  }

  const unset = loadLocation(memoryStorage({ [LOCATION_KEY]: JSON.stringify(validLocationRecord({ timeZone: null, timeZoneSource: null })) }));
  assert.equal(unset.issue, null);
});

test('a corrupt location does not affect valid settings, and vice versa', () => {
  const settings = '{"nightMode":true,"bortleEnabled":true,"bortleClass":6,"wakeLockEnabled":true}';
  const storage = memoryStorage({ [LOCATION_KEY]: '{corrupt', [SETTINGS_KEY]: settings });
  assert.equal(loadLocation(storage).location, null);
  assert.deepEqual(loadSettings(storage).settings, { nightMode: true, bortleEnabled: true, bortleClass: 6, wakeLockEnabled: true });

  const location = validLocationRecord();
  const storage2 = memoryStorage({ [LOCATION_KEY]: JSON.stringify(location), [SETTINGS_KEY]: '[corrupt' });
  assert.equal(loadSettings(storage2).settings.nightMode, false);
  assert.deepEqual(loadLocation(storage2).location, location);
});

test('save failures report not saved', () => {
  assert.equal(saveLocation(memoryStorage({}, { failSet: true }), validLocationRecord()), false);
  assert.equal(saveLocation(null, validLocationRecord()), false);
  assert.deepEqual(loadLocation(memoryStorage({}, { failGet: true })), { location: null, issue: null, available: false });
});

test('coordinate display uses hemispheres and keeps 4 decimals', () => {
  assert.equal(formatCoordinate(51.4779, 'latitude'), '51.4779° N');
  assert.equal(formatCoordinate(-33.8597, 'latitude'), '33.8597° S');
  assert.equal(formatCoordinate(-0.0015, 'longitude'), '0.0015° W');
  assert.equal(formatCoordinate(151.2049, 'longitude'), '151.2049° E');
  assert.equal(formatCoordinate(0, 'latitude'), '0.0000°');
});
