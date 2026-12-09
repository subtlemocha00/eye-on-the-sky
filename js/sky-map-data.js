// The Sky Map's bundled data (docs/DATA_SCHEMAS.md §7, provenance in
// docs/SKY_MAP_DATA_SOURCES.md): background stars (sky-stars.json, from the HYG database) and
// constellation stick figures (sky-constellations.json, from Stellarium). Validation is pure,
// never changes its input, never coerces a value, and returns frozen copies. Neither file
// holds the Sun, the Moon, or a planet: stars are identified only by Hipparcos number.

export const SKY_DATA_VERSION = 1;
export const SKY_STARS_URL = './sky-stars.json';
export const SKY_CONSTELLATIONS_URL = './sky-constellations.json';
export const SKY_DATA_TIMEOUT_MS = 10_000;

const STAR_KEYS = new Set(['hip', 'raHours', 'decDeg', 'mag', 'distanceLightYears', 'catalogId']);
const FIGURE_KEYS = new Set(['abbr', 'name', 'lines']);
const MAX_HIP = 120_416; // the highest number in the Hipparcos catalogue
const MAGNITUDE_RANGE = Object.freeze([-2, 20]);
const MIN_DISTANCE_LY = 1; // Astronomy Engine's DefineStar minimum
const CATALOG_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ABBR_PATTERN = /^[A-Z][A-Za-z]{2}$/;
const MAX_TEXT = 300;

/** Validated background stars, so the calculation accepts only real, checked records. */
const validatedStars = new WeakSet();

export function isSkyMapStar(value) {
  return validatedStars.has(value);
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isText = (value, max = MAX_TEXT) => typeof value === 'string' && value.trim() !== '' && value.length <= max && value.trim() === value;

/** The reason one star record is invalid, or null. Unknown fields are not allowed. */
export function skyStarError(record) {
  if (!isPlainObject(record)) return 'not an object';
  for (const key of Object.keys(record)) if (!STAR_KEYS.has(key)) return `unknown field ${key}`;
  const { hip, raHours, decDeg, mag } = record;
  if (!Number.isInteger(hip) || hip < 1 || hip > MAX_HIP) return 'invalid Hipparcos number';
  if (!isFiniteNumber(raHours) || raHours < 0 || raHours >= 24) return 'invalid right ascension';
  if (!isFiniteNumber(decDeg) || decDeg < -90 || decDeg > 90) return 'invalid declination';
  if (!isFiniteNumber(mag) || mag < MAGNITUDE_RANGE[0] || mag > MAGNITUDE_RANGE[1]) return 'invalid magnitude';
  if (!Object.hasOwn(record, 'distanceLightYears')) return 'missing distance';
  const distance = record.distanceLightYears;
  if (distance !== null && (!isFiniteNumber(distance) || distance < MIN_DISTANCE_LY)) return 'invalid distance';
  if (Object.hasOwn(record, 'catalogId') && (typeof record.catalogId !== 'string' || record.catalogId.length > 40 || !CATALOG_ID_PATTERN.test(record.catalogId))) {
    return 'invalid catalog link';
  }
  return null;
}

function freezeStar(record) {
  const star = Object.freeze({
    hip: record.hip,
    raHours: record.raHours,
    decDeg: record.decDeg,
    mag: record.mag,
    distanceLightYears: record.distanceLightYears,
    catalogId: record.catalogId ?? null,
  });
  validatedStars.add(star);
  return star;
}

function fileError(data, listKey, label) {
  if (!isPlainObject(data)) return `The ${label} file is not an object.`;
  if (data.version !== SKY_DATA_VERSION) return `The ${label} file version is ${JSON.stringify(data.version) ?? 'missing'}, not ${SKY_DATA_VERSION}.`;
  if (!isText(data.source) || !isText(data.license)) return `The ${label} file does not name its source and licence.`;
  if (!Array.isArray(data[listKey])) return `The ${label} file has no list.`;
  return null;
}

/**
 * Validates parsed sky-stars.json. Never throws.
 * @returns {{ ok: true, stars: object[], source: string, license: string,
 *   dropped: { index: number, hip: number|null, reason: string }[] } |
 *   { ok: false, reason: 'invalid-data', message: string }}
 *   An invalid record is dropped and reported. Every record sharing a duplicated Hipparcos
 *   number or catalog link is dropped, so neither copy silently replaces the other.
 */
export function validateSkyStars(data) {
  const problem = fileError(data, 'stars', 'star');
  if (problem !== null) return { ok: false, reason: 'invalid-data', message: problem };
  const dropped = [];
  const candidates = [];
  const hipCounts = new Map();
  const linkCounts = new Map();
  data.stars.forEach((record, index) => {
    const reason = skyStarError(record);
    const hip = isPlainObject(record) && Number.isInteger(record.hip) ? record.hip : null;
    if (reason !== null) {
      dropped.push({ index, hip, reason });
      return;
    }
    hipCounts.set(hip, (hipCounts.get(hip) ?? 0) + 1);
    if (Object.hasOwn(record, 'catalogId')) linkCounts.set(record.catalogId, (linkCounts.get(record.catalogId) ?? 0) + 1);
    candidates.push({ record, index });
  });
  const stars = [];
  for (const { record, index } of candidates) {
    if (hipCounts.get(record.hip) > 1) dropped.push({ index, hip: record.hip, reason: 'duplicate Hipparcos number' });
    else if (Object.hasOwn(record, 'catalogId') && linkCounts.get(record.catalogId) > 1) dropped.push({ index, hip: record.hip, reason: 'duplicate catalog link' });
    else stars.push(freezeStar(record));
  }
  dropped.sort((a, b) => a.index - b.index);
  return {
    ok: true,
    stars: Object.freeze(stars),
    source: data.source,
    license: data.license,
    dropped: Object.freeze(dropped.map((item) => Object.freeze(item))),
  };
}

/** The reason one figure is invalid, or null. `starsByHip`: the validated stars. */
export function constellationError(figure, starsByHip) {
  if (!isPlainObject(figure)) return 'not an object';
  for (const key of Object.keys(figure)) if (!FIGURE_KEYS.has(key)) return `unknown field ${key}`;
  if (typeof figure.abbr !== 'string' || !ABBR_PATTERN.test(figure.abbr)) return 'invalid abbreviation';
  if (!isText(figure.name, 40)) return 'invalid name';
  if (!Array.isArray(figure.lines) || figure.lines.length === 0) return 'no lines';
  for (const line of figure.lines) {
    if (!Array.isArray(line) || line.length < 2) return 'a line needs at least two stars';
    for (const hip of line) {
      if (!Number.isInteger(hip)) return 'a line endpoint is not a Hipparcos number';
      // A figure with a missing star is dropped whole, so no pattern is drawn half-made.
      if (!starsByHip.has(hip)) return `line endpoint HIP ${hip} is not in the star data`;
    }
  }
  return null;
}

/**
 * Validates parsed sky-constellations.json against the validated stars. Never throws.
 * @returns {{ ok: true, figures: object[], source: string, license: string, dropped: object[] } |
 *   { ok: false, reason: 'invalid-data', message: string }}
 *   figures: { abbr, name, lines: number[][], hips: number[] }, frozen.
 */
export function validateConstellations(data, stars) {
  const problem = fileError(data, 'constellations', 'constellation');
  if (problem !== null) return { ok: false, reason: 'invalid-data', message: problem };
  const starsByHip = new Map(stars.map((star) => [star.hip, star]));
  const dropped = [];
  const valid = [];
  const abbrCounts = new Map();
  data.constellations.forEach((figure, index) => {
    const reason = constellationError(figure, starsByHip);
    const abbr = isPlainObject(figure) && typeof figure.abbr === 'string' ? figure.abbr : null;
    if (reason !== null) {
      dropped.push({ index, abbr, reason });
      return;
    }
    abbrCounts.set(abbr, (abbrCounts.get(abbr) ?? 0) + 1);
    valid.push({ figure, index });
  });
  const figures = [];
  for (const { figure, index } of valid) {
    if (abbrCounts.get(figure.abbr) > 1) {
      dropped.push({ index, abbr: figure.abbr, reason: 'duplicate abbreviation' });
      continue;
    }
    const lines = Object.freeze(figure.lines.map((line) => Object.freeze([...line])));
    figures.push(Object.freeze({ abbr: figure.abbr, name: figure.name, lines, hips: Object.freeze([...new Set(lines.flat())]) }));
  }
  dropped.sort((a, b) => a.index - b.index);
  return { ok: true, figures: Object.freeze(figures), source: data.source, license: data.license, dropped: Object.freeze(dropped.map((item) => Object.freeze(item))) };
}

async function fetchJson(fetchImpl, url, timeoutMs, label) {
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
      return { ok: false, reason: timedOut ? 'timeout' : 'network', message: timedOut ? `The ${label} took too long to load.` : `The ${label} could not be loaded.` };
    }
    if (!response.ok) return { ok: false, reason: 'http', message: `The ${label} could not be loaded (HTTP ${response.status}).` };
    try {
      return { ok: true, data: await response.json() };
    } catch {
      return { ok: false, reason: timedOut ? 'timeout' : 'invalid-json', message: timedOut ? `The ${label} took too long to load.` : `The ${label} file is damaged and could not be read.` };
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads and validates both files. Always resolves. Without valid star data there is no chart
 * (ok: false). Without constellation data the chart is drawn without stick figures, and
 * `figuresProblem` says why. Every dropped record is reported with `warn`.
 * @returns {Promise<{ ok: true, stars, figures, starsSource, starsLicense, figuresSource,
 *   figuresLicense, figuresProblem: string|null } | { ok: false, reason: string, message: string }>}
 */
export async function loadSkyMapData({
  fetchImpl = (...args) => globalThis.fetch(...args),
  starsUrl = SKY_STARS_URL,
  constellationsUrl = SKY_CONSTELLATIONS_URL,
  timeoutMs = SKY_DATA_TIMEOUT_MS,
  warn = (...args) => console.warn(...args),
} = {}) {
  const [starsFile, figuresFile] = await Promise.all([
    fetchJson(fetchImpl, starsUrl, timeoutMs, 'star data for the sky map'),
    fetchJson(fetchImpl, constellationsUrl, timeoutMs, 'constellation lines'),
  ]);
  if (!starsFile.ok) return { ok: false, reason: starsFile.reason, message: starsFile.message };
  const stars = validateSkyStars(starsFile.data);
  if (!stars.ok) return { ok: false, reason: stars.reason, message: stars.message };
  for (const item of stars.dropped) {
    warn(`Eye on the Sky: sky map star ${item.index}${item.hip === null ? '' : ` (HIP ${item.hip})`} was skipped: ${item.reason}.`);
  }

  let figures = Object.freeze([]);
  let figuresSource = null;
  let figuresLicense = null;
  let figuresProblem = null;
  if (!figuresFile.ok) {
    figuresProblem = figuresFile.message;
  } else {
    const result = validateConstellations(figuresFile.data, stars.stars);
    if (!result.ok) {
      figuresProblem = result.message;
    } else {
      ({ figures } = result);
      figuresSource = result.source;
      figuresLicense = result.license;
      for (const item of result.dropped) {
        warn(`Eye on the Sky: constellation figure ${item.index}${item.abbr === null ? '' : ` (${item.abbr})`} was skipped: ${item.reason}.`);
      }
    }
  }
  if (figuresProblem !== null) warn(`Eye on the Sky: ${figuresProblem}`);
  return {
    ok: true,
    stars: stars.stars,
    figures,
    starsSource: stars.source,
    starsLicense: stars.license,
    figuresSource,
    figuresLicense,
    figuresProblem,
  };
}
