// Guarded access to the `eots.settings.v1` record (see docs/DATA_SCHEMAS.md).
// This phase manages only `nightMode`; any other properties already stored in
// the record are kept unchanged whenever night mode is written.

export const SETTINGS_KEY = 'eots.settings.v1';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Interprets the raw stored string. Pure: no storage or DOM access.
 * @param {string|null} raw
 * @returns {{ record: object, warning: string|null }}
 */
export function parseSettings(raw) {
  if (raw === null || raw === undefined) {
    return { record: {}, warning: null };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { record: {}, warning: 'Saved settings could not be read, so defaults are in use.' };
  }

  if (!isPlainObject(parsed)) {
    return { record: {}, warning: 'Saved settings had an unexpected format, so defaults are in use.' };
  }

  if (Object.hasOwn(parsed, 'nightMode') && typeof parsed.nightMode !== 'boolean') {
    return { record: parsed, warning: 'The saved night-mode value was invalid, so the default theme is in use.' };
  }

  return { record: parsed, warning: null };
}

/** Night mode is on only when explicitly saved as `true`; anything else means the default theme. */
export function nightModeOf(record) {
  return record.nightMode === true;
}

/** Returns a copy of the record with `nightMode` set, preserving every other property. */
export function withNightMode(record, enabled) {
  return { ...record, nightMode: enabled === true };
}

function getStorage() {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads the stored settings record. Never throws.
 * @returns {{ record: object, warning: string|null, available: boolean }}
 */
export function loadSettings() {
  const storage = getStorage();
  if (storage === null) {
    return { record: {}, warning: null, available: false };
  }

  let raw;
  try {
    raw = storage.getItem(SETTINGS_KEY);
  } catch {
    return { record: {}, warning: null, available: false };
  }

  return { ...parseSettings(raw), available: true };
}

/**
 * Saves the night-mode choice, re-reading the record first so other settings survive.
 * @returns {boolean} whether the choice was stored.
 */
export function saveNightMode(enabled) {
  const { record, available } = loadSettings();
  if (!available) {
    return false;
  }

  try {
    getStorage().setItem(SETTINGS_KEY, JSON.stringify(withNightMode(record, enabled)));
    return true;
  } catch {
    return false;
  }
}
