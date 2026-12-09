// The bundled astronomy facts (facts.json, see docs/DATA_SCHEMAS.md §2): validation, target
// pools, and loading. Validation is pure and never changes its input: it returns frozen copies
// of the valid facts and a report of every fact it dropped. Fact text is shown exactly as
// approved; nothing here rewrites, shortens, or invents it. The Sun is never a fact target.

export const FACTS_VERSION = 1;
export const FACTS_URL = './facts.json';
export const FACTS_TIMEOUT_MS = 10_000;

/** The approved fact categories. */
export const FACT_CATEGORIES = Object.freeze(['science', 'mythology', 'scale', 'kids']);

/** The last pool in every fallback chain. */
export const GENERAL_TARGET = 'General';

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID_LENGTH = 80;
const MAX_TARGET_LENGTH = 100;
const MAX_TEXT_LENGTH = 600;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max && value.trim() === value;

/**
 * The comparison key for a target label: Unicode NFC, spaces collapsed, lower case. It is used
 * only to match labels; the label itself is always kept exactly as written.
 */
export function factTargetKey(label) {
  if (typeof label !== 'string') return null;
  const key = label.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return key === '' ? null : key;
}

// The comparison key for the Sun's name (the Sun body itself is used only by twilight.js).
const SUN_KEY = 'sun';

/** True for a label that names the Sun, which never receives a fact. */
export function isSunTarget(label) {
  return factTargetKey(label) === SUN_KEY;
}

/** Checks one fact record. Returns the reason it is invalid, or null. */
export function factRecordError(record) {
  if (!isPlainObject(record)) return 'not an object';
  const { id, target, category, text } = record;
  if (typeof id !== 'string' || id.length > MAX_ID_LENGTH || !ID_PATTERN.test(id)) return 'invalid id';
  if (!isText(target, MAX_TARGET_LENGTH)) return 'invalid target';
  if (isSunTarget(target)) return 'the Sun never receives a fact';
  if (!FACT_CATEGORIES.includes(category)) return 'invalid category';
  if (!isText(text, MAX_TEXT_LENGTH)) return 'invalid text';
  return null;
}

/**
 * Validates parsed facts JSON. Never throws and never modifies `data`.
 * @returns {{ ok: true, facts: object[], pools: Map<string, { key, label, facts }>,
 *   dropped: { index: number, id: string|null, reason: string }[] } |
 *   { ok: false, reason: 'invalid-facts', message: string }}
 *   Facts keep their file order. Every fact sharing a duplicated id is dropped, so neither
 *   copy silently replaces the other. `pools` groups the facts by target comparison key; a
 *   pool's label is the first exact label seen for that key.
 */
export function validateFacts(data) {
  if (!isPlainObject(data)) return { ok: false, reason: 'invalid-facts', message: 'The facts file is not an object.' };
  if (data.version !== FACTS_VERSION) {
    return { ok: false, reason: 'invalid-facts', message: `The facts file version is ${JSON.stringify(data.version) ?? 'missing'}, not ${FACTS_VERSION}.` };
  }
  if (!Array.isArray(data.facts)) return { ok: false, reason: 'invalid-facts', message: 'The facts file has no list of facts.' };

  const dropped = [];
  const candidates = [];
  const idCounts = new Map();
  data.facts.forEach((record, index) => {
    const reason = factRecordError(record);
    const id = isPlainObject(record) && typeof record.id === 'string' ? record.id : null;
    if (id !== null) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
    if (reason === null) candidates.push({ record, index });
    else dropped.push({ index, id, reason });
  });

  const facts = [];
  for (const { record, index } of candidates) {
    if (idCounts.get(record.id) > 1) {
      dropped.push({ index, id: record.id, reason: 'duplicate id' });
    } else {
      facts.push(Object.freeze({ id: record.id, target: record.target, category: record.category, text: record.text }));
    }
  }
  dropped.sort((a, b) => a.index - b.index);
  return {
    ok: true,
    facts: Object.freeze(facts),
    pools: buildPools(facts),
    dropped: Object.freeze(dropped.map((item) => Object.freeze(item))),
  };
}

function buildPools(facts) {
  const pools = new Map();
  for (const fact of facts) {
    const key = factTargetKey(fact.target);
    if (!pools.has(key)) pools.set(key, { key, label: fact.target, facts: [] });
    pools.get(key).facts.push(fact);
  }
  for (const pool of pools.values()) {
    Object.freeze(pool.facts);
    Object.freeze(pool);
  }
  return pools;
}

/**
 * Loads and validates the bundled facts. The promise always resolves, never rejects.
 * Each dropped fact is reported with console.warn by index, id, and reason (never its text).
 * @returns {Promise<{ ok: true, facts, pools, dropped } |
 *   { ok: false, reason: 'network'|'timeout'|'http'|'invalid-json'|'invalid-facts', message: string }>}
 */
export async function loadFacts({
  fetchImpl = (...args) => globalThis.fetch(...args),
  url = FACTS_URL,
  timeoutMs = FACTS_TIMEOUT_MS,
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
        ? { ok: false, reason: 'timeout', message: 'The facts took too long to load.' }
        : { ok: false, reason: 'network', message: 'The facts could not be loaded.' };
    }
    if (!response.ok) return { ok: false, reason: 'http', message: `The facts could not be loaded (HTTP ${response.status}).` };
    let data;
    try {
      data = await response.json();
    } catch {
      return timedOut
        ? { ok: false, reason: 'timeout', message: 'The facts took too long to load.' }
        : { ok: false, reason: 'invalid-json', message: 'The facts file is damaged and could not be read.' };
    }
    const result = validateFacts(data);
    if (result.ok) {
      for (const item of result.dropped) {
        warn(`Eye on the Sky: fact ${item.index}${item.id === null ? '' : ` (${item.id})`} was skipped: ${item.reason}.`);
      }
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
