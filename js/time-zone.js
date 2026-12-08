// IANA time-zone helpers built only on the browser's Intl support: no network,
// no time-zone library, and no guessing a zone from coordinates.

// Region/City form, e.g. America/Toronto or America/Argentina/Buenos_Aires.
const IANA_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+$/;
// Zones that are fixed offsets from UTC cannot follow daylight-saving changes.
const FIXED_OFFSET_ZONE = /^(?:Etc\/.*|UTC|GMT|UCT|Universal|Zulu|Greenwich)$/i;
// What a user might type instead of a zone name: "UTC-5", "GMT+1", "+05:00", "-4".
const OFFSET_INPUT = /^(?:(?:utc|gmt)\s*)?[+\-−]\s*\d|^(?:utc|gmt)$/i;

/**
 * Validates a Region/City IANA time-zone identifier against the browser's Intl data.
 * Returns the identifier to store (the input, trimmed and case-corrected when possible),
 * or null when it is not an accepted IANA zone. Fixed UTC offsets are rejected.
 */
export function normalizeTimeZone(input) {
  if (typeof input !== 'string') {
    return null;
  }
  const id = input.trim();
  if (id.length === 0 || id.length > 64 || !IANA_NAME.test(id) || FIXED_OFFSET_ZONE.test(id)) {
    return null;
  }

  let resolved;
  try {
    resolved = new Intl.DateTimeFormat('en-US', { timeZone: id }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
  if (typeof resolved !== 'string' || FIXED_OFFSET_ZONE.test(resolved)) {
    return null;
  }
  // Intl may report a legacy canonical name (Asia/Kolkata -> Asia/Calcutta); keep what the
  // user chose, using Intl's spelling only to correct letter case.
  return resolved.toLowerCase() === id.toLowerCase() ? resolved : id;
}

export function isValidTimeZone(id) {
  return typeof id === 'string' && normalizeTimeZone(id) === id;
}

/** Explains why a typed value was not accepted. */
export function timeZoneInputError(input) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (text.length === 0) {
    return 'Enter a time zone name, such as America/Toronto.';
  }
  if (OFFSET_INPUT.test(text) || /^Etc\//i.test(text)) {
    return 'Fixed offsets like UTC−5 cannot follow daylight saving time. Use a Region/City name, such as America/Toronto.';
  }
  return 'This browser does not recognize that time zone. Use the Region/City form, such as America/Toronto or Europe/London.';
}

/** The device's IANA zone, or null when the browser cannot provide a valid Region/City zone. */
export function getDeviceTimeZone() {
  try {
    return normalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return null;
  }
}

/** Formats an instant explicitly in the given zone, e.g. "Tue 9:04 PM EST". */
export function formatTimeInZone(date, timeZone, locale) {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}
