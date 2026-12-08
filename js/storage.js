// Guarded access to localStorage. Every function takes the storage object as a
// parameter (null when unavailable), so the logic is testable without a browser.
// Records live under separate keys, so a fault in one never affects another.

export const STORAGE_KEYS = Object.freeze({
  location: 'eots.location.v1',
  settings: 'eots.settings.v1',
  weather: 'eots.weather.v1',
});

/** Returns window.localStorage, or null when it is missing or reading it throws. */
export function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Reads and parses one JSON record. Never throws.
 * @returns {{ status: 'ok', value: unknown } | { status: 'missing' | 'corrupt' | 'unavailable' }}
 */
export function readRecord(storage, key) {
  if (storage === null || storage === undefined) {
    return { status: 'unavailable' };
  }

  let raw;
  try {
    raw = storage.getItem(key);
  } catch {
    return { status: 'unavailable' };
  }

  if (raw === null || raw === undefined) {
    return { status: 'missing' };
  }

  try {
    return { status: 'ok', value: JSON.parse(raw) };
  } catch {
    return { status: 'corrupt' };
  }
}

/**
 * Serializes and writes one JSON record. Never throws.
 * @returns {boolean} whether the record was stored.
 */
export function writeRecord(storage, key, value) {
  if (storage === null || storage === undefined) {
    return false;
  }

  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    return false;
  }
  if (typeof text !== 'string') {
    return false;
  }

  try {
    storage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
}
