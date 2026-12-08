// In-memory stand-in for window.localStorage, with switchable failures.
export function memoryStorage(initial = {}, { failGet = false, failSet = false } = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    writes: 0,
    getItem(key) {
      if (failGet) throw new DOMException('Access denied', 'SecurityError');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (failSet) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      this.writes += 1;
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

export const SETTINGS_KEY = 'eots.settings.v1';
export const LOCATION_KEY = 'eots.location.v1';

// Fixed test-only coordinates (Royal Observatory Greenwich and Sydney Observatory).
export const GREENWICH = Object.freeze({ latitude: 51.4779, longitude: -0.0015 });
export const SYDNEY = Object.freeze({ latitude: -33.8597, longitude: 151.2049 });

export function validLocationRecord(overrides = {}) {
  return {
    latitude: GREENWICH.latitude,
    longitude: GREENWICH.longitude,
    elevationMeters: 46,
    elevationKnown: true,
    source: 'manual',
    timestamp: '2026-12-08T20:00:00.000Z',
    timeZone: 'Europe/London',
    timeZoneSource: 'manual',
    ...overrides,
  };
}
