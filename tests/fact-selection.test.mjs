// P6: who a fact is about, the exact → constellation → General chain, the dashboard's subject
// rule, and no-repeat selection with per-pool exhaustion. Randomness is a seeded generator.
import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, SITES, at } from './astro-fixtures.mjs';
import { OBSERVABLE_BODIES, createObserver } from '../js/astro-core.js';
import { validateCatalog } from '../js/catalog.js';
import { bortleFilterState } from '../js/bortle.js';
import { findSkyEntry, skySnapshot } from '../js/sky.js';
import { validateFacts } from '../js/facts.js';
import {
  createFactSelector,
  factSubject,
  highestVisibleEntry,
  pickFact,
  randomIndex,
  resolveFactPool,
} from '../js/fact-selection.js';
import { CATEGORY_LABELS, dashboardSubjectText, factSourceText, factsStatusText } from '../js/facts-ui.js';

let engine;
let catalog;
let facts;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
  const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
  catalog = validateCatalog(await read('../catalog.json')).objects;
  facts = validateFacts(await read('../facts.json'));
});
afterEach(() => {
  globalThis.Astronomy = engine;
});

/** A small deterministic generator (mulberry32), so every random sequence is repeatable. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An in-memory history store with the same interface as fact-history.js. */
function memoryHistory() {
  const pools = new Map();
  return {
    pools,
    seen: (key) => [...(pools.get(key) ?? [])],
    record(key, ids) {
      pools.set(key, [...ids]);
      return true;
    },
  };
}

const bodyEntry = (body, extra = {}) => ({ id: body.toLowerCase(), kind: 'body', body, name: body, ...extra });
const fixedEntry = (id, extra = {}) => {
  const object = catalog.find((item) => item.id === id);
  return { id, kind: 'fixed', body: null, object, name: object.name, ...extra };
};
const greenwichAt = (iso) => {
  const selected = at(iso);
  return skySnapshot({
    observer: createObserver(SITES.greenwich),
    selected,
    rangeStart: selected,
    rangeEnd: new Date(selected.getTime() + 12 * HOUR_MS),
    catalog,
  });
};

// The approved mapping, written out independently of the code under test.
const EXACT = {
  moon: 'Moon', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn',
  orion: 'Orion', m31: 'Andromeda Galaxy (M31)', m13: 'Hercules Globular Cluster (M13)', m45: 'Pleiades (M45)',
  m57: 'Ring Nebula (M57)', 'double-cluster': 'Double Cluster (NGC 869/884)', m27: 'Dumbbell Nebula (M27)',
  m81: "Bode's Galaxy and Cigar Galaxy (M81/M82)", m82: "Bode's Galaxy and Cigar Galaxy (M81/M82)",
  mizar: 'Double Stars (Albireo, Mizar/Alcor, Epsilon Lyrae)', albireo: 'Double Stars (Albireo, Mizar/Alcor, Epsilon Lyrae)',
};
const CONSTELLATION = { rigel: 'Orion', betelgeuse: 'Orion', m42: 'Orion' };

// ---------------------------------------------------------------- subjects

test('subjects: bodies use their name; catalog objects use factTarget, else their name, plus their constellation', () => {
  assert.deepEqual(factSubject(bodyEntry('Jupiter')), { id: 'jupiter', name: 'Jupiter', exact: 'Jupiter', constellation: null });
  assert.deepEqual(factSubject(fixedEntry('m81')), { id: 'm81', name: 'Bode’s Galaxy (M81)', exact: "Bode's Galaxy and Cigar Galaxy (M81/M82)", constellation: 'Ursa Major' });
  assert.deepEqual(factSubject(fixedEntry('betelgeuse')), { id: 'betelgeuse', name: 'Betelgeuse', exact: 'Betelgeuse', constellation: 'Orion' });
  assert.equal(factSubject(null), null);
  assert.equal(factSubject({ kind: 'fixed', id: 'fake', name: 'Fake', object: { id: 'fake', name: 'Fake', factTarget: 'Jupiter' } }), null, 'only validated catalog objects');
  assert.equal(factSubject(bodyEntry('Pluto')), null, 'only allowlisted bodies');
});

test('every observable body and catalog object resolves through exact → constellation → General', () => {
  const entries = [...OBSERVABLE_BODIES.map((body) => bodyEntry(body)), ...catalog.map((object) => fixedEntry(object.id))];
  assert.equal(entries.length, 8 + 43);
  const levels = { exact: 0, constellation: 0, general: 0 };
  for (const entry of entries) {
    const resolved = resolveFactPool(factSubject(entry), facts.pools);
    assert.equal(resolved.ok, true, entry.id);
    assert.ok(resolved.pool.facts.length > 0);
    levels[resolved.level] += 1;
    if (Object.hasOwn(EXACT, entry.id)) {
      assert.deepEqual([resolved.level, resolved.pool.label], ['exact', EXACT[entry.id]], entry.id);
    } else if (Object.hasOwn(CONSTELLATION, entry.id)) {
      assert.deepEqual([resolved.level, resolved.pool.label], ['constellation', CONSTELLATION[entry.id]], entry.id);
    } else {
      assert.deepEqual([resolved.level, resolved.pool.label], ['general', 'General'], entry.id);
    }
  }
  assert.deepEqual(levels, { exact: 16, constellation: 3, general: 32 });
});

test('the exact target wins over the constellation and General', () => {
  // Orion's own facts, not the constellation fallback, for the Orion entry.
  const resolved = resolveFactPool({ name: 'Orion', exact: 'Orion', constellation: 'Taurus' }, facts.pools);
  assert.deepEqual([resolved.level, resolved.pool.label], ['exact', 'Orion']);
  const both = resolveFactPool({ name: 'X', exact: 'Pleiades (M45)', constellation: 'Orion' }, facts.pools);
  assert.deepEqual([both.level, both.pool.label], ['exact', 'Pleiades (M45)']);
});

test('unknown targets and empty pools fall through the chain and never give a blank fact', () => {
  const unknown = resolveFactPool({ name: 'Nowhere', exact: 'No Such Target', constellation: 'No Such Constellation' }, facts.pools);
  assert.deepEqual([unknown.level, unknown.pool.label], ['general', 'General']);
  const emptyExact = new Map([
    ['jupiter', { key: 'jupiter', label: 'Jupiter', facts: [] }],
    ['orion', { key: 'orion', label: 'Orion', facts: [] }],
    ['general', facts.pools.get('general')],
  ]);
  const fallen = resolveFactPool({ name: 'Jupiter', exact: 'Jupiter', constellation: 'Orion' }, emptyExact);
  assert.equal(fallen.level, 'general');
  assert.equal(resolveFactPool(null, facts.pools).level, 'general', 'no subject goes straight to General');
  // With nothing at all to choose from, the answer is an explicit "no facts", not an empty fact.
  const selector = createFactSelector({ pools: new Map([['general', { key: 'general', label: 'General', facts: [] }]]), history: memoryHistory() });
  assert.deepEqual(selector.next({ name: 'Jupiter', exact: 'Jupiter', constellation: null }), { ok: false, reason: 'no-facts' });
  // Every real selection has non-empty text.
  const real = createFactSelector({ pools: facts.pools, history: memoryHistory(), random: seeded(1) });
  for (const entry of [bodyEntry('Mercury'), fixedEntry('vega'), fixedEntry('m42'), fixedEntry('m45')]) {
    const result = real.next(factSubject(entry));
    assert.equal(result.ok, true);
    assert.ok(result.fact.text.trim().length > 0);
  }
});

// ---------------------------------------------------------------- the Sun

test('the Sun can never receive a fact through any path', () => {
  const sunEntries = [
    { id: 'sun', kind: 'body', body: 'Sun', name: 'Sun', state: 'up', altitude: 80 },
    { id: 'sol', kind: 'body', body: 'Sun', name: 'Sun' },
    { id: 'x', kind: 'body', body: 'Moon', name: 'Sun' },
  ];
  for (const entry of sunEntries) assert.equal(factSubject(entry), null);
  const selector = createFactSelector({ pools: facts.pools, history: memoryHistory() });
  for (const subject of [
    { name: 'Sun', exact: 'Sun', constellation: null },
    { name: 'Star', exact: ' SUN ', constellation: null },
    { name: 'Star', exact: 'Unknown', constellation: 'sun' },
  ]) {
    assert.deepEqual(resolveFactPool(subject, facts.pools), { ok: false, reason: 'sun' });
    assert.deepEqual(selector.next(subject), { ok: false, reason: 'sun' });
  }
  // A Sun fact in the data is dropped, so no pool for it exists.
  const withSun = validateFacts({ version: 1, facts: [{ id: 'sun-001', target: 'Sun', category: 'science', text: 'Hot.' }] });
  assert.equal(withSun.facts.length, 0);
  assert.equal(withSun.pools.size, 0);
  // The dashboard never picks the Sun, even when it is the highest thing listed.
  const sky = [sunEntries[0], bodyEntry('Jupiter', { state: 'up', altitude: 30, order: 4 })];
  assert.equal(highestVisibleEntry(sky, null).id, 'jupiter');
});

// ---------------------------------------------------------------- the dashboard's subject

test('dashboard: the highest eligible object above the horizon in a real snapshot, then the chain', () => {
  const snapshot = greenwichAt('2026-12-22T21:00:00Z');
  const up = snapshot.filter((entry) => entry.altitude > 0);
  const highest = up.reduce((best, entry) => (entry.altitude > best.altitude ? entry : best));
  const chosen = highestVisibleEntry(snapshot, bortleFilterState(null));
  assert.equal(chosen, highest);
  assert.equal(chosen.id, 'perseus');
  // Perseus (by its guide star) has no facts of its own and no constellation pool, so its fact is a General one.
  const result = createFactSelector({ pools: facts.pools, history: memoryHistory(), random: seeded(2) }).next(factSubject(chosen));
  assert.deepEqual([result.level, result.pool.label], ['general', 'General']);
  // The same snapshot always gives the same subject.
  assert.equal(highestVisibleEntry(greenwichAt('2026-12-22T21:00:00Z'), bortleFilterState(null)).id, 'perseus');
});

test('dashboard: ties, the light-pollution filter, and objects below the horizon', () => {
  const m57 = fixedEntry('m57', { state: 'up', altitude: 70, order: 30, magnitude: 8.8, nakedEye: false, telescope: true });
  const jupiter = bodyEntry('Jupiter', { state: 'up', altitude: 40, order: 4 });
  const saturn = bodyEntry('Saturn', { state: 'up', altitude: 40, order: 5 });
  const below = bodyEntry('Moon', { state: 'rising', altitude: -5, order: 0 });
  assert.equal(highestVisibleEntry([saturn, jupiter, below], null).id, 'jupiter', 'a tie goes to the earlier list order');
  assert.equal(highestVisibleEntry([m57, jupiter], bortleFilterState(null)).id, 'm57');
  // Bortle 9 hides the Ring Nebula, so the dashboard talks about Jupiter instead.
  assert.equal(highestVisibleEntry([m57, jupiter], bortleFilterState({ bortleEnabled: true, bortleClass: 9 })).id, 'jupiter');
  assert.equal(highestVisibleEntry([below], null), null);
  assert.equal(highestVisibleEntry([], null), null);
  assert.equal(highestVisibleEntry(null, null), null);
});

test('dashboard: with nothing up, the fact comes from General directly', () => {
  const subject = factSubject(highestVisibleEntry([bodyEntry('Moon', { state: 'down', altitude: -20 })], null));
  assert.equal(subject, null);
  const result = createFactSelector({ pools: facts.pools, history: memoryHistory(), random: seeded(3) }).next(subject);
  assert.equal(result.level, 'general');
  assert.equal(result.pool.label, 'General');
});

// ---------------------------------------------------------------- no repeats

test('randomIndex covers the boundaries and survives a broken source', () => {
  assert.equal(randomIndex(() => 0, 10), 0);
  assert.equal(randomIndex(() => 0.999999, 10), 9);
  assert.equal(randomIndex(() => 1, 10), 9);
  assert.equal(randomIndex(() => Number.NaN, 10), 0);
  assert.equal(randomIndex(() => -0.5, 10), 0);
  assert.equal(randomIndex(() => 0.5, 1), 0);
});

test('each pool shows every fact once before any repeats, for several seeds and three full rounds', () => {
  for (const seed of [1, 7, 42, 2026]) {
    for (const pool of facts.pools.values()) {
      const history = memoryHistory();
      const selector = createFactSelector({ pools: facts.pools, history, random: seeded(seed) });
      const subject = { name: pool.label, exact: pool.label, constellation: null };
      const shown = [];
      for (let i = 0; i < pool.facts.length * 3; i += 1) {
        const result = selector.next(subject);
        assert.equal(result.pool.key, pool.key);
        shown.push(result.fact.id);
      }
      for (let round = 0; round < 3; round += 1) {
        const slice = shown.slice(round * pool.facts.length, (round + 1) * pool.facts.length);
        assert.equal(new Set(slice).size, pool.facts.length, `${pool.label}, seed ${seed}, round ${round + 1}`);
      }
      for (let i = 1; i < shown.length; i += 1) assert.notEqual(shown[i], shown[i - 1], 'never the same fact twice in a row');
    }
  }
});

test('at least 20 consecutive selections from every pool of 20 or more facts have no repeats', () => {
  const large = [...facts.pools.values()].filter((pool) => pool.facts.length >= 20);
  assert.deepEqual(large.map((pool) => pool.label), ['General']);
  for (const pool of large) {
    const selector = createFactSelector({ pools: facts.pools, history: memoryHistory(), random: seeded(99) });
    const ids = Array.from({ length: pool.facts.length }, () => selector.next(null).fact.id);
    assert.ok(ids.length >= 20);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('using up one pool starts only that pool again; other pools keep their history', () => {
  const history = memoryHistory();
  const selector = createFactSelector({ pools: facts.pools, history, random: seeded(5) });
  const jupiter = factSubject(bodyEntry('Jupiter'));
  const saturn = factSubject(bodyEntry('Saturn'));
  for (let i = 0; i < 3; i += 1) selector.next(saturn);
  const saturnBefore = history.seen('saturn');
  const general = selector.next(null).fact.id;
  for (let i = 0; i < 10; i += 1) assert.equal(selector.next(jupiter).reset, false);
  assert.equal(history.seen('jupiter').length, 10);
  const next = selector.next(jupiter);
  assert.equal(next.reset, true, 'the eleventh Jupiter fact starts the pool again');
  assert.equal(history.seen('jupiter').length, 1);
  assert.deepEqual(history.seen('saturn'), saturnBefore);
  assert.deepEqual(history.seen('general'), [general]);
});

test('“Another one” follows the same chain and the same history as the first fact', () => {
  const history = memoryHistory();
  const selector = createFactSelector({ pools: facts.pools, history, random: seeded(8) });
  const rigel = factSubject(fixedEntry('rigel'));
  const first = selector.next(rigel);
  const another = selector.next(rigel);
  assert.equal(first.level, 'constellation');
  assert.equal(another.level, 'constellation');
  assert.equal(another.pool.key, first.pool.key);
  assert.notEqual(another.fact.id, first.fact.id);
  assert.deepEqual(history.seen('orion'), [first.fact.id, another.fact.id]);
  // Betelgeuse shares the Orion pool, so it continues the same history.
  const betelgeuse = selector.next(factSubject(fixedEntry('betelgeuse')));
  assert.equal(history.seen('orion').length, 3);
  assert.equal(new Set(history.seen('orion')).size, 3, betelgeuse.fact.id);
});

test('a one-fact pool repeats only after it has been used up', () => {
  const only = { id: 'only-001', target: 'Only', category: 'kids', text: 'The only fact.' };
  const pool = { key: 'only', label: 'Only', facts: [only] };
  const first = pickFact(pool, [], seeded(1));
  assert.deepEqual([first.fact.id, first.reset, first.seen], ['only-001', false, ['only-001']]);
  const second = pickFact(pool, first.seen, seeded(1));
  assert.deepEqual([second.fact.id, second.reset, second.seen], ['only-001', true, ['only-001']]);
});

test('stale, duplicated, or foreign ids in the history are ignored', () => {
  const pool = facts.pools.get('moon');
  const ids = pool.facts.map((item) => item.id);
  const result = pickFact(pool, ['jupiter-001', ids[0], ids[0], 'gone-001', ids[1]], () => 0);
  assert.equal(result.fact.id, ids[2]);
  assert.deepEqual(result.seen, [ids[0], ids[1], ids[2]]);
  assert.equal(pickFact(pool, 'not a list', () => 0).fact.id, ids[0]);
});

test('the same seed gives the same sequence; a different seed a different one', () => {
  const run = (seed) => {
    const selector = createFactSelector({ pools: facts.pools, history: memoryHistory(), random: seeded(seed) });
    return Array.from({ length: 10 }, () => selector.next(null).fact.id);
  };
  assert.deepEqual(run(11), run(11));
  assert.notDeepEqual(run(11), run(12));
});

// ---------------------------------------------------------------- display text

test('the display says where a fact came from and what it is about', () => {
  assert.equal(factSourceText({ level: 'exact', poolLabel: 'Jupiter', subjectName: 'Jupiter' }), 'A fact about Jupiter.');
  assert.equal(factSourceText({ level: 'constellation', poolLabel: 'Orion', subjectName: 'Rigel' }),
    'There’s no fact about Rigel yet, so here’s one about Orion, the constellation it’s in.');
  assert.equal(factSourceText({ level: 'general', poolLabel: 'General', subjectName: 'Vega' }),
    'There’s no fact about Vega yet, so here’s a general space fact.');
  assert.equal(factSourceText({ level: 'general', poolLabel: 'General' }), 'A general space fact.');
  assert.equal(dashboardSubjectText({ situation: 'object', name: 'Capella', when: 'at 9:00 PM' }), 'Highest in your sky at 9:00 PM: Capella.');
  assert.equal(dashboardSubjectText({ situation: 'nothing-up', when: 'now' }), 'Nothing on the sky list is above the horizon now.');
  assert.match(dashboardSubjectText({ situation: 'no-location' }), /Set your observing location/);
  assert.deepEqual(Object.keys(CATEGORY_LABELS).sort(), ['kids', 'mythology', 'scale', 'science']);
  assert.equal(factsStatusText({ status: 'ready' }), '');
  assert.equal(factsStatusText({ status: 'loading' }), 'Loading facts…');
  assert.match(factsStatusText({ status: 'failed', message: 'The facts could not be loaded.' }), /^The facts could not be loaded\. Reload/);
  assert.match(factsStatusText({ status: 'empty' }), /no facts/);
  // Every entry in the real sky resolves to text without gaps.
  const snapshot = greenwichAt('2026-12-22T21:00:00Z');
  const moon = findSkyEntry(snapshot, 'moon');
  const result = resolveFactPool(factSubject(moon), facts.pools);
  assert.equal(factSourceText({ level: result.level, poolLabel: result.pool.label, subjectName: 'Moon' }), 'A fact about the Moon.');
  assert.equal(factSourceText({ level: 'general', poolLabel: 'General', subjectName: 'Moon' }), 'There’s no fact about the Moon yet, so here’s a general space fact.');
});
