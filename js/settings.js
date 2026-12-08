// The `eots.settings.v1` record (see docs/DATA_SCHEMAS.md).
//
// Each known field is validated on its own: an invalid value falls back to its
// default without affecting the others. Properties this version does not know
// are kept unchanged, so a write never erases data it does not understand.
//
// js/theme-boot.js reads `nightMode` from the same record before first paint and
// must stay consistent with nightModeIsOn() below; tests/theme-boot.test.mjs checks this.

import { STORAGE_KEYS, isPlainObject, readRecord, writeRecord } from './storage.js';

export const SETTINGS_DEFAULTS = Object.freeze({
  nightMode: false,
  bortleEnabled: false,
  bortleClass: null,
  wakeLockEnabled: false,
});

const isBoolean = (value) => typeof value === 'boolean';

const VALIDATORS = Object.freeze({
  nightMode: isBoolean,
  bortleEnabled: isBoolean,
  // No class is chosen until the user picks one; when present it must be an integer 1–9.
  bortleClass: (value) => value === null || (Number.isInteger(value) && value >= 1 && value <= 9),
  wakeLockEnabled: isBoolean,
});

/**
 * Interprets the result of readRecord(). Pure.
 * @returns {{ settings: object, record: object, issue: string|null }}
 *   settings: every known field, with defaults filled in.
 *   record:   what may be written back: valid known fields plus unknown properties.
 */
function interpretSettings(read) {
  const settings = { ...SETTINGS_DEFAULTS };

  if (read.status === 'missing' || read.status === 'unavailable') {
    return { settings, record: {}, issue: null };
  }
  if (read.status === 'corrupt') {
    return { settings, record: {}, issue: 'Saved settings could not be read, so the defaults are in use.' };
  }
  if (!isPlainObject(read.value)) {
    return { settings, record: {}, issue: 'Saved settings had an unexpected format, so the defaults are in use.' };
  }

  const record = {};
  const invalid = [];
  for (const [name, value] of Object.entries(read.value)) {
    const validate = VALIDATORS[name];
    if (validate === undefined) {
      record[name] = value;
    } else if (validate(value)) {
      record[name] = value;
      settings[name] = value;
    } else {
      invalid.push(name);
    }
  }

  const issue = invalid.length === 0
    ? null
    : `Some saved settings were invalid (${invalid.join(', ')}), so their defaults are in use.`;
  return { settings, record, issue };
}

/** Night mode is on only when explicitly saved as `true`. */
export function nightModeIsOn(settings) {
  return settings.nightMode === true;
}

/**
 * Loads settings. Never throws.
 * @returns {{ settings: object, issue: string|null, available: boolean }}
 */
export function loadSettings(storage) {
  const read = readRecord(storage, STORAGE_KEYS.settings);
  const { settings, issue } = interpretSettings(read);
  return { settings, issue, available: read.status !== 'unavailable' };
}

/**
 * Applies a change to one or more known settings and saves it. The stored record is
 * re-read first so concurrent or unknown properties survive. Never throws on storage faults.
 * @returns {{ saved: boolean, settings: object }} settings reflects the change even when not saved.
 */
export function updateSettings(storage, changes) {
  for (const [name, value] of Object.entries(changes)) {
    const validate = VALIDATORS[name];
    if (validate === undefined || !validate(value)) {
      throw new TypeError(`Invalid setting: ${name}`);
    }
  }

  const read = readRecord(storage, STORAGE_KEYS.settings);
  const { record } = interpretSettings(read);
  const next = { ...record, ...changes };
  const saved = read.status !== 'unavailable' && writeRecord(storage, STORAGE_KEYS.settings, next);
  return { saved, settings: interpretSettings({ status: 'ok', value: next }).settings };
}
