// P6: the bundled facts file (schema, integrity, and coverage), fact validation, and loading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import {
  FACTS_URL,
  FACT_CATEGORIES,
  GENERAL_TARGET,
  factRecordError,
  factTargetKey,
  isSunTarget,
  loadFacts,
  validateFacts,
} from '../js/facts.js';

const readText = async (path) => readFile(new URL(path, import.meta.url), 'utf8');
const bundled = async () => JSON.parse(await readText('../facts.json'));

// SHA-256 of facts.json as committed at P5 (0b995b97392166b51104199c4e3226d52a71b887): the
// approved plain array of { target, category, text } before the owner-approved P6 migration.
const P5_APPROVED_SHA256 = '9e26bc0d4ee0f6a91b28de1327970e9abcdb638e934265507c4866a15d2f8d45';

const EXPECTED_TARGETS = Object.freeze({
  'Moon': 10,
  'Jupiter': 10,
  'Saturn': 10,
  'Mars': 10,
  'Venus': 10,
  'Orion': 10,
  'Pleiades (M45)': 10,
  'Andromeda Galaxy (M31)': 10,
  "Bode's Galaxy and Cigar Galaxy (M81/M82)": 10,
  'Hercules Globular Cluster (M13)': 10,
  'Ring Nebula (M57)': 10,
  'Dumbbell Nebula (M27)': 10,
  'Double Cluster (NGC 869/884)': 10,
  'Double Stars (Albireo, Mizar/Alcor, Epsilon Lyrae)': 10,
  'General': 25,
});
const EXPECTED_CATEGORIES = Object.freeze({ science: 99, scale: 32, kids: 27, mythology: 7 });

const VALID = Object.freeze({ id: 'test-001', target: 'Jupiter', category: 'science', text: 'A test fact.' });
const fact = (changes = {}) => ({ ...VALID, ...changes });
const factsOf = (...facts) => ({ version: 1, facts });
const counts = (items, key) => items.reduce((acc, item) => ({ ...acc, [item[key]]: (acc[item[key]] ?? 0) + 1 }), {});

// ---------------------------------------------------------------- the bundled file

test('the bundled facts file uses the versioned schema and validates without dropping anything', async () => {
  const data = await bundled();
  assert.deepEqual(Object.keys(data), ['version', 'facts']);
  assert.equal(data.version, 1);
  assert.equal(data.facts.length, 165);
  const before = structuredClone(data);
  const result = validateFacts(data);
  assert.equal(result.ok, true);
  assert.deepEqual(result.dropped, []);
  assert.equal(result.facts.length, 165);
  assert.deepEqual(data, before, 'validation never modifies its input');
  // Each valid fact is a frozen copy with exactly the stored values, in file order.
  assert.deepEqual(result.facts.map((item) => ({ ...item })), data.facts);
  assert.ok(result.facts.every((item, index) => Object.isFrozen(item) && item !== data.facts[index]));
});

test('every record has exactly id, target, category, and text, and every id is unique and permanent', async () => {
  const { facts } = await bundled();
  for (const record of facts) {
    assert.deepEqual(Object.keys(record), ['id', 'target', 'category', 'text'], record.id);
    assert.equal(factRecordError(record), null, record.id);
  }
  const ids = facts.map((record) => record.id);
  assert.equal(new Set(ids).size, ids.length);
  // The approved id scheme: the target's slug and a three-digit sequence within that target, in file order.
  const slug = (target) => target.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const sequence = new Map();
  for (const record of facts) {
    const n = (sequence.get(record.target) ?? 0) + 1;
    sequence.set(record.target, n);
    assert.equal(record.id, `${slug(record.target)}-${String(n).padStart(3, '0')}`);
  }
  assert.equal(facts[0].id, 'moon-001');
  assert.ok(ids.includes('pleiades-m45-001'));
  assert.ok(ids.includes('general-001'));
});

test('the complete approved dataset is present: exact targets, counts, and categories (not the old 7-target draft)', async () => {
  const { facts } = await bundled();
  assert.deepEqual(counts(facts, 'target'), EXPECTED_TARGETS);
  assert.deepEqual(counts(facts, 'category'), EXPECTED_CATEGORIES);
  assert.deepEqual([...FACT_CATEGORIES].sort(), Object.keys(EXPECTED_CATEGORIES).sort());
  assert.ok(Object.keys(EXPECTED_TARGETS).length > 7);
  assert.ok(Object.keys(EXPECTED_TARGETS).includes(GENERAL_TARGET));
  assert.equal(facts.some((record) => isSunTarget(record.target)), false, 'no fact is about the Sun');
});

test('approved wording, targets, categories, and order are unchanged from the P5 source', async () => {
  const { facts } = await bundled();
  // Serialised exactly as the P5 file was, the content without ids must hash to the P5 file.
  const projection = facts.map(({ target, category, text }) => ({ target, category, text }));
  const hash = createHash('sha256').update(JSON.stringify(projection, null, 2)).digest('hex');
  assert.equal(hash, P5_APPROVED_SHA256);
});

test('validated pools keep the exact source labels and the file order', async () => {
  const data = await bundled();
  const { pools } = validateFacts(data);
  assert.equal(pools.size, 15);
  for (const [label, count] of Object.entries(EXPECTED_TARGETS)) {
    const pool = pools.get(factTargetKey(label));
    assert.equal(pool.label, label, 'the label is never rewritten');
    assert.equal(pool.facts.length, count);
    assert.deepEqual(pool.facts.map((item) => item.id), data.facts.filter((item) => item.target === label).map((item) => item.id));
  }
});

// ---------------------------------------------------------------- validation

test('the comparison key matches labels without changing them', () => {
  assert.equal(factTargetKey('  Pleiades   (M45) '), 'pleiades (m45)');
  assert.equal(factTargetKey('JUPITER'), factTargetKey('Jupiter'));
  assert.equal(factTargetKey('Café'), factTargetKey('Café'), 'Unicode forms compare equal');
  assert.equal(factTargetKey(''), null);
  assert.equal(factTargetKey('   '), null);
  assert.equal(factTargetKey(null), null);
  assert.equal(factTargetKey(42), null);
});

test('malformed records are rejected with a reason, never coerced', () => {
  const reasons = {
    'not an object': [null, 'text', 3, ['a'], new Date()],
    'invalid id': [fact({ id: undefined }), fact({ id: '' }), fact({ id: 'Has Space' }), fact({ id: 'UPPER' }), fact({ id: 7 }), fact({ id: 'a'.repeat(81) })],
    'invalid target': [fact({ target: '' }), fact({ target: '  ' }), fact({ target: ' Jupiter' }), fact({ target: 5 }), fact({ target: null })],
    'the Sun never receives a fact': [fact({ target: 'Sun' }), fact({ target: 'SUN' }), fact({ target: 'sun' })],
    'invalid category': [fact({ category: 'Science' }), fact({ category: 'history' }), fact({ category: '' }), fact({ category: undefined })],
    'invalid text': [fact({ text: '' }), fact({ text: '   ' }), fact({ text: 12 }), fact({ text: null }), fact({ text: ' padded' }), fact({ text: 'x'.repeat(601) })],
  };
  for (const [reason, records] of Object.entries(reasons)) {
    for (const record of records) assert.equal(factRecordError(record), reason, JSON.stringify(record));
  }
  const missing = { ...VALID };
  delete missing.text;
  assert.equal(factRecordError(missing), 'invalid text');
  assert.equal(factRecordError(VALID), null);
});

test('malformed facts are dropped and reported; valid facts in the same pool survive', () => {
  const data = factsOf(
    fact({ id: 'jup-001' }),
    fact({ id: 'jup-002', category: 'astrology' }),
    'not a fact',
    fact({ id: 'jup-003', text: '' }),
    fact({ id: 'jup-004' }),
  );
  const before = structuredClone(data);
  const result = validateFacts(data);
  assert.deepEqual(data, before);
  assert.deepEqual(result.facts.map((item) => item.id), ['jup-001', 'jup-004']);
  assert.deepEqual(result.dropped, [
    { index: 1, id: 'jup-002', reason: 'invalid category' },
    { index: 2, id: null, reason: 'not an object' },
    { index: 3, id: 'jup-003', reason: 'invalid text' },
  ]);
  assert.deepEqual(result.pools.get('jupiter').facts.map((item) => item.id), ['jup-001', 'jup-004']);
});

test('a duplicated id drops every copy, deterministically, without touching other facts', () => {
  const data = factsOf(fact({ id: 'a-001' }), fact({ id: 'dup-001', text: 'First.' }), fact({ id: 'b-001', target: 'Saturn' }), fact({ id: 'dup-001', text: 'Second.' }));
  const first = validateFacts(data);
  const second = validateFacts(structuredClone(data));
  assert.deepEqual(first.facts.map((item) => item.id), ['a-001', 'b-001']);
  assert.deepEqual(first.dropped.map(({ index, reason }) => [index, reason]), [[1, 'duplicate id'], [3, 'duplicate id']]);
  assert.deepEqual(second.facts, first.facts);
  assert.deepEqual([...first.pools.keys()], ['jupiter', 'saturn']);
});

test('labels differing only in case or spacing share one pool, and the first exact label is kept', () => {
  const { pools } = validateFacts(factsOf(fact({ id: 'a-001', target: 'Ring Nebula (M57)' }), fact({ id: 'a-002', target: 'ring  nebula (m57)' })));
  const pool = pools.get('ring nebula (m57)');
  assert.equal(pool.label, 'Ring Nebula (M57)');
  assert.deepEqual(pool.facts.map((item) => item.target), ['Ring Nebula (M57)', 'ring  nebula (m57)']);
});

test('a malformed facts file is rejected as a whole', async () => {
  const p5Shape = JSON.parse(JSON.stringify((await bundled()).facts.map(({ target, category, text }) => ({ target, category, text }))));
  for (const data of [p5Shape, null, 'facts', 3, { facts: [] }, { version: 2, facts: [] }, { version: '1', facts: [] }, { version: 1 }, { version: 1, facts: {} }]) {
    const result = validateFacts(data);
    assert.equal(result.ok, false, JSON.stringify(data)?.slice(0, 40));
    assert.equal(result.reason, 'invalid-facts');
    assert.equal(typeof result.message, 'string');
  }
  const empty = validateFacts(factsOf());
  assert.equal(empty.ok, true);
  assert.equal(empty.facts.length, 0);
});

// ---------------------------------------------------------------- loading

const response = (body, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
});

test('loadFacts fetches only the bundled relative file and warns about dropped facts without their text', async () => {
  const urls = [];
  const warnings = [];
  const secret = 'This sentence should never appear in a warning.';
  const result = await loadFacts({
    fetchImpl: async (url) => {
      urls.push(url);
      return response(factsOf(fact({ id: 'a-001' }), fact({ id: 'b-001', category: 'nope', text: secret })));
    },
    warn: (message) => warnings.push(message),
  });
  assert.deepEqual(urls, [FACTS_URL]);
  assert.equal(FACTS_URL, './facts.json');
  assert.equal(result.ok, true);
  assert.deepEqual(result.facts.map((item) => item.id), ['a-001']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /fact 1 \(b-001\) was skipped: invalid category/);
  assert.equal(warnings[0].includes(secret), false);
});

test('loadFacts accepts the real bundled file', async () => {
  const text = await readText('../facts.json');
  const result = await loadFacts({ fetchImpl: async () => response(text), warn: () => assert.fail('nothing is dropped') });
  assert.equal(result.ok, true);
  assert.equal(result.facts.length, 165);
});

test('loadFacts never rejects: network, missing file, HTTP, JSON, schema, and timeout failures are reported', async () => {
  const fail = async (fetchImpl, options = {}) => loadFacts({ fetchImpl, warn: () => {}, ...options });
  const results = {
    network: await fail(async () => { throw new TypeError('Failed to fetch'); }),
    missing: await fail(async () => response('Not found', { ok: false, status: 404 })),
    server: await fail(async () => response({}, { ok: false, status: 503 })),
    json: await fail(async () => response('{not json')),
    schema: await fail(async () => response([{ target: 'Moon', category: 'science', text: 'x' }])),
    timeout: await fail((url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }), { timeoutMs: 5 }),
  };
  assert.deepEqual(Object.fromEntries(Object.entries(results).map(([name, result]) => [name, result.reason])), {
    network: 'network', missing: 'http', server: 'http', json: 'invalid-json', schema: 'invalid-facts', timeout: 'timeout',
  });
  for (const result of Object.values(results)) {
    assert.equal(result.ok, false);
    assert.ok(result.message.length > 0);
  }
});

// ---------------------------------------------------------------- offline caching

test('the service worker precaches facts.json and every app module, under a new cache version', async () => {
  const sw = await readText('../sw.js');
  assert.match(sw, /const SHELL_CACHE = 'eots-shell-v9';/); // v7 in P6, v8 in P7; P8 moved to v9.
  const listed = new Set([...sw.matchAll(/^\s*'(\.\/[^']*)',$/gm)].map((match) => match[1]));
  assert.ok(listed.has('./facts.json'));
  assert.ok(listed.has('./catalog.json'));
  for (const file of await readdir(new URL('../js/', import.meta.url))) {
    if (file.endsWith('.js')) assert.ok(listed.has(`./js/${file}`), `${file} is precached`);
  }
});
