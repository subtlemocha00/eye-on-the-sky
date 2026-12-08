import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  CATALOG_TYPES,
  CATALOG_URL,
  catalogEntryError,
  isCatalogObject,
  loadCatalog,
  validateCatalog,
} from '../js/catalog.js';

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const bundled = () => readJson('../catalog.json');

const VALID = Object.freeze({
  id: 'test-star',
  name: 'Test Star',
  type: 'star',
  raHours: 1.5,
  decDeg: 20,
  mag: 2.1,
  constellation: 'Andromeda',
  telescope: false,
  nakedEye: true,
  note: 'A test entry.',
  factTarget: null,
  distanceLightYears: 100,
});
const entry = (changes = {}) => ({ ...VALID, ...changes });
const without = (field) => {
  const copy = { ...VALID };
  delete copy[field];
  return copy;
};
const catalogOf = (...objects) => ({ version: 1, objects });

// ---------------------------------------------------------------- the bundled catalog

test('the bundled catalog is valid, versioned, and drops nothing', async () => {
  const data = await bundled();
  assert.equal(data.version, 1);
  const result = validateCatalog(data);
  assert.equal(result.ok, true);
  assert.deepEqual(result.dropped, []);
  assert.equal(result.objects.length, data.objects.length);
  assert.equal(new Set(result.objects.map((object) => object.id)).size, result.objects.length, 'ids are unique');
});

test('the bundled catalog covers the approved baseline', async () => {
  const { objects } = validateCatalog(await bundled());
  const ofType = (...types) => objects.filter((object) => types.includes(object.type));
  const ids = new Set(objects.map((object) => object.id));
  const deepSky = ofType('nebula', 'cluster', 'galaxy');
  assert.ok(deepSky.length >= 15, `${deepSky.length} deep-sky objects`);
  assert.ok(ofType('star').length >= 20, `${ofType('star').length} stars`);
  assert.ok(ofType('constellation').length >= 8, `${ofType('constellation').length} constellations`);
  for (const id of ['m42', 'm31', 'm13', 'm45', 'm57', 'double-cluster', 'm81', 'm82', 'm27', 'orion']) {
    assert.ok(ids.has(id), id);
  }
  // M81 and M82 are separate objects with their own positions.
  const m81 = objects.find((object) => object.id === 'm81');
  const m82 = objects.find((object) => object.id === 'm82');
  assert.notDeepEqual([m81.raHours, m81.decDeg], [m82.raHours, m82.decDeg]);
  assert.equal(m81.type, 'galaxy');
  assert.equal(m82.type, 'galaxy');
});

test('every constellation is a real guide star, and no entry is the Sun, Moon, or a planet', async () => {
  const { objects } = validateCatalog(await bundled());
  for (const object of objects) {
    assert.ok(CATALOG_TYPES.includes(object.type), object.id);
    if (object.type === 'constellation') {
      assert.equal(typeof object.anchorStar, 'string', `${object.id} names its guide star`);
      assert.match(object.note, /Guide star/, `${object.id}: the note says it is a guide star`);
    } else {
      assert.equal(object.anchorStar, null, object.id);
    }
    assert.doesNotMatch(object.name, /^(Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Uranus|Neptune)$/i);
  }
  const orion = objects.find((object) => object.id === 'orion');
  assert.equal(orion.anchorStar, 'Alnilam (ε Orionis)');
});

test('every fact target is an exact label already used in facts.json (read-only check)', async () => {
  const facts = await readJson('../facts.json');
  const list = Array.isArray(facts) ? facts : facts.facts;
  const labels = new Set(list.map((fact) => fact.target));
  const { objects } = validateCatalog(await bundled());
  const targets = objects.map((object) => object.factTarget).filter((target) => target !== null);
  assert.ok(targets.length > 0);
  for (const target of targets) assert.ok(labels.has(target), target);
});

test('docs/CATALOG_SOURCES.md has a provenance row for every catalog entry', async () => {
  const doc = await readFile(new URL('../docs/CATALOG_SOURCES.md', import.meta.url), 'utf8');
  const { objects } = validateCatalog(await bundled());
  for (const object of objects) {
    assert.match(doc, new RegExp(`^\\| \`${object.id}\` \\|`, 'm'), `${object.id} has a row`);
  }
  assert.match(doc, /Retrieved/i);
});

// ---------------------------------------------------------------- strict validation

test('a valid entry passes and comes back as a frozen copy recognised as a catalog object', () => {
  const input = catalogOf(entry());
  const before = structuredClone(input);
  const result = validateCatalog(input);
  assert.equal(result.ok, true);
  assert.deepEqual(input, before, 'validation never changes its input');
  const [object] = result.objects;
  assert.notEqual(object, input.objects[0]);
  assert.ok(Object.isFrozen(object));
  assert.ok(isCatalogObject(object));
  assert.equal(isCatalogObject(input.objects[0]), false, 'a look-alike plain object is not a catalog object');
  assert.equal(object.anchorStar, null);
});

test('missing or wrongly typed values are rejected, never coerced to 0, false, or a default', () => {
  const cases = [
    [entry({ id: 'Bad Id' }), 'invalid id'],
    [entry({ id: '' }), 'invalid id'],
    [entry({ name: '  ' }), 'invalid name'],
    [entry({ type: 'planet' }), 'unsupported type'],
    [entry({ raHours: '5.5' }), 'invalid right ascension'],
    [entry({ raHours: 24 }), 'invalid right ascension'],
    [entry({ raHours: -0.1 }), 'invalid right ascension'],
    [entry({ decDeg: 90.5 }), 'invalid declination'],
    [entry({ decDeg: Number.NaN }), 'invalid declination'],
    [without('mag'), 'invalid magnitude'],
    [entry({ mag: '2.1' }), 'invalid magnitude'],
    [entry({ mag: Number.POSITIVE_INFINITY }), 'invalid magnitude'],
    [without('constellation'), 'invalid constellation'],
    [without('telescope'), 'invalid telescope flag'],
    [entry({ nakedEye: 'yes' }), 'invalid naked-eye flag'],
    [without('note'), 'invalid note'],
    [entry({ factTarget: 5 }), 'invalid fact target'],
    [entry({ distanceLightYears: 0.5 }), 'invalid distance'],
    [entry({ distanceLightYears: '100' }), 'invalid distance'],
    [entry({ type: 'constellation' }), 'a constellation needs its guide star'],
    [entry({ anchorStar: 'Vega' }), 'only a constellation has a guide star'],
  ];
  for (const [value, reason] of cases) {
    assert.equal(catalogEntryError(value), reason, JSON.stringify(value));
  }
  assert.equal(catalogEntryError(entry({ raHours: 0, decDeg: -90, mag: null, constellation: null })), null, 'boundaries and nulls are allowed');
});

test('the Sun, Moon, Earth, and planets can never be catalog entries', () => {
  for (const name of ['Sun', 'Moon', 'Earth', 'Jupiter', 'Pluto']) {
    assert.match(catalogEntryError(entry({ name })), /calculated/);
    assert.match(catalogEntryError(entry({ id: name.toLowerCase() })), /calculated/);
  }
});

test('invalid entries are dropped and reported; the rest are kept in order', () => {
  const result = validateCatalog(catalogOf(entry({ id: 'a' }), entry({ id: 'b', decDeg: 200 }), 'junk', entry({ id: 'c' })));
  assert.equal(result.ok, true);
  assert.deepEqual(result.objects.map((object) => object.id), ['a', 'c']);
  assert.deepEqual(result.dropped, [
    { index: 1, id: 'b', reason: 'invalid declination' },
    { index: 2, id: null, reason: 'not an object' },
  ]);
});

test('a duplicated id drops every copy, so one entry never silently replaces another', () => {
  const result = validateCatalog(catalogOf(entry({ id: 'dup', name: 'First' }), entry({ id: 'ok' }), entry({ id: 'dup', name: 'Second' })));
  assert.deepEqual(result.objects.map((object) => object.id), ['ok']);
  assert.deepEqual(result.dropped.map((item) => [item.index, item.reason]), [[0, 'duplicate id'], [2, 'duplicate id']]);
});

test('a malformed catalog file is rejected as a whole', () => {
  for (const data of [null, [], 'x', { objects: [] }, { version: 2, objects: [] }, { version: 1 }, { version: 1, objects: {} }]) {
    const result = validateCatalog(data);
    assert.equal(result.ok, false, JSON.stringify(data));
    assert.equal(result.reason, 'invalid-catalog');
  }
});

// ---------------------------------------------------------------- loading

const response = (body, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
});

test('loadCatalog fetches only the bundled relative file and reports dropped entries', async () => {
  const urls = [];
  const warnings = [];
  const result = await loadCatalog({
    fetchImpl: async (url) => {
      urls.push(url);
      return response(catalogOf(entry({ id: 'a' }), entry({ id: 'b', mag: 'bright' })));
    },
    warn: (message) => warnings.push(message),
  });
  assert.deepEqual(urls, [CATALOG_URL]);
  assert.equal(CATALOG_URL, './catalog.json');
  assert.equal(result.ok, true);
  assert.deepEqual(result.objects.map((object) => object.id), ['a']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /entry 1 \(b\) was skipped: invalid magnitude/);
});

test('loadCatalog never rejects: network, HTTP, JSON, schema, and timeout failures are reported', async () => {
  const fail = async (fetchImpl, options = {}) => loadCatalog({ fetchImpl, warn: () => {}, ...options });
  assert.equal((await fail(async () => { throw new TypeError('offline'); })).reason, 'network');
  assert.equal((await fail(async () => response({}, { ok: false, status: 404 }))).reason, 'http');
  assert.equal((await fail(async () => response('{not json'))).reason, 'invalid-json');
  assert.equal((await fail(async () => response({ version: 9, objects: [] }))).reason, 'invalid-catalog');
  const slow = await fail((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  }), { timeoutMs: 5 });
  assert.equal(slow.reason, 'timeout');
  for (const result of [slow]) assert.equal(typeof result.message, 'string');
});
