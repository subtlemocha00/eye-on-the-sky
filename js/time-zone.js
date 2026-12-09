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

/**
 * Some browsers (Chrome 159 and later) write a zero offset from Greenwich as "GMT+0" where
 * earlier versions wrote "GMT"; both name the same offset, so the plainer "GMT" is shown. Only
 * a whole "GMT+0" word changes: "GMT+1", "GMT+11", "GMT+05:30", and names such as "EST" are
 * shown as the browser gives them. This is display only; no instant or offset changes.
 */
export function displayZoneNames(text) {
  return text.replace(/(^|\s)GMT\+0(?![\d:])/g, '$1GMT');
}

/** Formats an instant explicitly in the given zone, e.g. "Tue 9:04 PM EST". */
export function formatTimeInZone(date, timeZone, locale) {
  const text = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
  return displayZoneNames(text);
}

/** Date and time in the given zone, e.g. "Tue, Dec 22, 2026, 9:00 PM GMT" (Sky Map label). */
export function formatDateTimeInZone(date, timeZone, locale) {
  const text = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
  return displayZoneNames(text);
}

/** Clock time only, explicitly in the given zone, e.g. "9:04 PM". */
export function formatClockInZone(date, timeZone, locale) {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: 'numeric', minute: '2-digit' }).format(date);
}

const zonedPartsFormats = new Map();

/** Calendar date and wall-clock time that the zone's clocks show at an instant. */
export function zonedParts(date, timeZone) {
  let format = zonedPartsFormats.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    zonedPartsFormats.set(timeZone, format);
  }
  const parts = {};
  for (const { type, value } of format.formatToParts(date)) {
    if (type !== 'literal') parts[type] = Number(value);
  }
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}

/**
 * The instant at which the zone's clocks show the given wall time, built from the zone's
 * own offsets (no string parsing). Returns null when that wall time does not exist (a
 * daylight-saving gap); a repeated wall time resolves to the earlier instant.
 */
export function instantAtZonedTime({ year, month, day, hour, minute }, timeZone) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (instant) => {
    const p = zonedParts(new Date(instant), timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
  };
  const candidates = [...new Set([wall - offsetAt(wall - 86_400_000), wall - offsetAt(wall + 86_400_000)])]
    .filter((instant) => {
      const p = zonedParts(new Date(instant), timeZone);
      return p.year === year && p.month === month && p.day === day && p.hour === hour && p.minute === minute;
    })
    .sort((a, b) => a - b);
  return candidates.length === 0 ? null : new Date(candidates[0]);
}
