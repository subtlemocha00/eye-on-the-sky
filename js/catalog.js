// The bundled fixed-object catalog (catalog.json, see docs/DATA_SCHEMAS.md §3): validation
// and loading. Validation is pure and never changes its input; it returns frozen copies of
// the valid entries and a report of every entry it dropped. The Moon and planets are
// calculated by the engine and never come from this file; the Sun is never an object.

export const CATALOG_VERSION = 1;
export const CATALOG_URL = './catalog.json';
export const CATALOG_TIMEOUT_MS = 10_000;

/** Fixed-object types, in the order the sky list shows its groups. */
export const CATALOG_TYPES = Object.freeze(['star', 'constellation', 'nebula', 'cluster', 'galaxy']);

/** Deep-sky types: extended objects whose light is spread out, so moonlight can wash them out. */
export const DEEP_SKY_TYPES = Object.freeze(['nebula', 'cluster', 'galaxy']);

// Engine-calculated bodies (and the Earth and Sun) can never be catalog entries, by id or name.
const RESERVED_NAMES = Object.freeze(['sun', 'moon', 'earth', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID_LENGTH = 40;
const MAX_NAME_LENGTH = 80;
const MAX_NOTE_LENGTH = 400;
// Apparent magnitudes outside this range cannot belong to a fixed object in this catalog.
const MAGNITUDE_RANGE = Object.freeze([-2, 20]);
// Astronomy Engine's DefineStar rejects distances under 1 light-year.
const MIN_DISTANCE_LY = 1;

/** Validated catalog objects, so other modules can tell a real entry from a look-alike. */
const validated = new WeakSet();

export function isCatalogObject(value) {
  return validated.has(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max && value.trim() === value;
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Checks one entry. Returns the reason it is invalid, or null.
 * `mag`, `constellation`, `telescope`, `nakedEye`, and `note` must be present (null where the
 * schema allows it), so a missing value is never silently read as 0 or false.
 */
export function catalogEntryError(entry) {
  if (!isPlainObject(entry)) return 'not an object';
  const { id, name, type, raHours, decDeg, mag, constellation, telescope, nakedEye, note } = entry;
  if (typeof id !== 'string' || id.length > MAX_ID_LENGTH || !ID_PATTERN.test(id)) return 'invalid id';
  if (!isText(name, MAX_NAME_LENGTH)) return 'invalid name';
  if (RESERVED_NAMES.includes(id) || RESERVED_NAMES.includes(name.toLowerCase())) return 'the Sun, Moon, and planets are calculated, not catalogued';
  if (!CATALOG_TYPES.includes(type)) return 'unsupported type';
  if (!isFiniteNumber(raHours) || raHours < 0 || raHours >= 24) return 'invalid right ascension';
  if (!isFiniteNumber(decDeg) || decDeg < -90 || decDeg > 90) return 'invalid declination';
  if (!Object.hasOwn(entry, 'mag') || (mag !== null && (!isFiniteNumber(mag) || mag < MAGNITUDE_RANGE[0] || mag > MAGNITUDE_RANGE[1]))) {
    return 'invalid magnitude';
  }
  if (!Object.hasOwn(entry, 'constellation') || (constellation !== null && !isText(constellation, MAX_NAME_LENGTH))) {
    return 'invalid constellation';
  }
  if (typeof telescope !== 'boolean') return 'invalid telescope flag';
  if (typeof nakedEye !== 'boolean') return 'invalid naked-eye flag';
  if (!isText(note, MAX_NOTE_LENGTH)) return 'invalid note';
  const factTarget = entry.factTarget ?? null;
  if (Object.hasOwn(entry, 'factTarget') && factTarget !== null && !isText(factTarget, MAX_NAME_LENGTH)) return 'invalid fact target';
  const distance = entry.distanceLightYears ?? null;
  if (Object.hasOwn(entry, 'distanceLightYears') && distance !== null && (!isFiniteNumber(distance) || distance < MIN_DISTANCE_LY)) {
    return 'invalid distance';
  }
  const anchorStar = entry.anchorStar ?? null;
  if (type === 'constellation' && !isText(anchorStar, MAX_NAME_LENGTH)) return 'a constellation needs its guide star';
  if (type !== 'constellation' && anchorStar !== null) return 'only a constellation has a guide star';
  return null;
}

function freezeEntry(entry) {
  const object = Object.freeze({
    id: entry.id,
    name: entry.name,
    type: entry.type,
    raHours: entry.raHours + 0,
    decDeg: entry.decDeg + 0,
    mag: entry.mag === null ? null : entry.mag + 0,
    constellation: entry.constellation,
    telescope: entry.telescope,
    nakedEye: entry.nakedEye,
    note: entry.note,
    factTarget: entry.factTarget ?? null,
    distanceLightYears: entry.distanceLightYears ?? null,
    anchorStar: entry.anchorStar ?? null,
  });
  validated.add(object);
  return object;
}

/**
 * Validates parsed catalog JSON. Never throws and never modifies `data`.
 * @returns {{ ok: true, objects: object[], dropped: { index: number, id: string|null, reason: string }[] } |
 *   { ok: false, reason: 'invalid-catalog', message: string }}
 *   Invalid entries are dropped and reported. Every entry sharing a duplicated id is dropped,
 *   so neither copy silently replaces the other.
 */
export function validateCatalog(data) {
  if (!isPlainObject(data)) return { ok: false, reason: 'invalid-catalog', message: 'The catalog is not an object.' };
  if (data.version !== CATALOG_VERSION) {
    return { ok: false, reason: 'invalid-catalog', message: `The catalog version is ${JSON.stringify(data.version) ?? 'missing'}, not ${CATALOG_VERSION}.` };
  }
  if (!Array.isArray(data.objects)) return { ok: false, reason: 'invalid-catalog', message: 'The catalog has no list of objects.' };

  const dropped = [];
  const candidates = [];
  const idCounts = new Map();
  data.objects.forEach((entry, index) => {
    const reason = catalogEntryError(entry);
    const id = isPlainObject(entry) && typeof entry.id === 'string' ? entry.id : null;
    if (id !== null) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
    if (reason === null) candidates.push({ entry, index });
    else dropped.push({ index, id, reason });
  });

  const objects = [];
  for (const { entry, index } of candidates) {
    if (idCounts.get(entry.id) > 1) dropped.push({ index, id: entry.id, reason: 'duplicate id' });
    else objects.push(freezeEntry(entry));
  }
  dropped.sort((a, b) => a.index - b.index);
  return { ok: true, objects: Object.freeze(objects), dropped: Object.freeze(dropped.map((item) => Object.freeze(item))) };
}

/**
 * Loads and validates the bundled catalog. The promise always resolves, never rejects.
 * Each dropped entry is reported with console.warn (docs/DATA_SCHEMAS.md §1).
 * @returns {Promise<{ ok: true, objects, dropped } |
 *   { ok: false, reason: 'network'|'timeout'|'http'|'invalid-json'|'invalid-catalog', message: string }>}
 */
export async function loadCatalog({
  fetchImpl = (...args) => globalThis.fetch(...args),
  url = CATALOG_URL,
  timeoutMs = CATALOG_TIMEOUT_MS,
  warn = (...args) => console.warn(...args),
} = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    let response;
    try {
      response = await fetchImpl(url, { signal: controller.signal });
    } catch {
      return timedOut
        ? { ok: false, reason: 'timeout', message: 'The sky catalog took too long to load.' }
        : { ok: false, reason: 'network', message: 'The sky catalog could not be loaded.' };
    }
    if (!response.ok) return { ok: false, reason: 'http', message: `The sky catalog could not be loaded (HTTP ${response.status}).` };
    let data;
    try {
      data = await response.json();
    } catch {
      return timedOut
        ? { ok: false, reason: 'timeout', message: 'The sky catalog took too long to load.' }
        : { ok: false, reason: 'invalid-json', message: 'The sky catalog file is damaged and could not be read.' };
    }
    const result = validateCatalog(data);
    if (result.ok) {
      for (const item of result.dropped) {
        warn(`Eye on the Sky: catalog entry ${item.index}${item.id === null ? '' : ` (${item.id})`} was skipped: ${item.reason}.`);
      }
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
