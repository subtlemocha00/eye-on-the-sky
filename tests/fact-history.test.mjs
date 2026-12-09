// P6: the session-scoped seen-fact history (eots.seenfacts.v1), storage failures, and corruption.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  SEEN_FACTS_KEY,
  SESSION_KEY,
  browserSessionStorage,
  createSeenFactsHistory,
  parseSeenFacts,
  sessionId,
} from '../js/fact-history.js';
import { validateFacts } from '../js/facts.js';
import { createFactSelector } from '../js/fact-selection.js';
import { LOCATION_KEY, SETTINGS_KEY, memoryStorage } from './helpers.mjs';

const ids = (...names) => names;
let counter = 0;
const newId = () => `session-${String((counter += 1)).padStart(4, '0')}`;

test('the keys are namespaced and versioned', () => {
  assert.equal(SEEN_FACTS_KEY, 'eots.seenfacts.v1');
  assert.equal(SESSION_KEY, 'eots.session.v1');
});

test('nothing is read or written until the first fact is asked for', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  let reads = 0;
  const counting = { ...local, getItem(key) { reads += 1; return local.getItem(key); } };
  createSeenFactsHistory({ storage: counting, sessionStore: session, newId });
  assert.equal(reads, 0);
  assert.equal(local.data.size + session.data.size, 0);
});

test('a new session gets an id in sessionStorage, and each change is written with it', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const history = createSeenFactsHistory({ storage: local, sessionStore: session, newId });
  assert.deepEqual(history.seen('jupiter'), []);
  assert.equal(session.data.get(SESSION_KEY), history.session());
  assert.deepEqual(history.seen('jupiter'), []);
  assert.equal(history.record('jupiter', ids('jupiter-001', 'jupiter-004')), true);
  assert.deepEqual(JSON.parse(local.data.get(SEEN_FACTS_KEY)), {
    version: 1,
    session: history.session(),
    pools: { jupiter: ['jupiter-001', 'jupiter-004'] },
  });
  assert.deepEqual(history.seen('jupiter'), ['jupiter-001', 'jupiter-004']);
  assert.deepEqual(history.seen('saturn'), []);
});

test('a reload in the same session keeps the history', () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const first = createSeenFactsHistory({ storage: local, sessionStore: session, newId });
  first.record('orion', ids('orion-002'));
  first.record('general', ids('general-010', 'general-003'));
  const reloaded = createSeenFactsHistory({ storage: local, sessionStore: session, newId });
  assert.equal(reloaded.session(), first.session());
  assert.deepEqual(reloaded.seen('orion'), ['orion-002']);
  assert.deepEqual(reloaded.seen('general'), ['general-010', 'general-003']);
});

test('a new observing session starts fresh: an earlier session never holds facts back', () => {
  const local = memoryStorage();
  const earlier = createSeenFactsHistory({ storage: local, sessionStore: memoryStorage(), newId });
  earlier.record('moon', ids('moon-001', 'moon-002', 'moon-003'));
  // The app was closed: sessionStorage is gone, localStorage still has the old record.
  const tonight = createSeenFactsHistory({ storage: local, sessionStore: memoryStorage(), newId });
  assert.notEqual(tonight.session(), earlier.session());
  assert.deepEqual(tonight.seen('moon'), []);
  tonight.record('moon', ids('moon-007'));
  assert.deepEqual(JSON.parse(local.data.get(SEEN_FACTS_KEY)).pools, { moon: ['moon-007'] }, 'the old session is replaced, not merged');
});

test('a corrupt or tampered record is ignored without throwing, and the next change replaces it', () => {
  for (const raw of ['{not json', '[]', 'null', '"text"', '{"version":2,"session":"x","pools":{}}', '{"version":1,"pools":{}}']) {
    const session = memoryStorage({ [SESSION_KEY]: 'abcdefgh-1234' });
    const local = memoryStorage({ [SEEN_FACTS_KEY]: raw });
    const history = createSeenFactsHistory({ storage: local, sessionStore: session, newId });
    assert.deepEqual(history.seen('moon'), [], raw);
    assert.equal(history.record('moon', ids('moon-001')), true);
    assert.equal(JSON.parse(local.data.get(SEEN_FACTS_KEY)).session, 'abcdefgh-1234');
  }
});

test('invalid pools are skipped one by one; valid pools in the same record are kept', () => {
  const record = {
    version: 1,
    session: 'abcdefgh-1234',
    pools: {
      'moon': ['moon-001'],
      'saturn': 'saturn-001',
      'mars': ['mars-001', 5],
      'venus': ['Not An Id'],
      ' ': ['x-001'],
      'general': ['general-002', 'general-009'],
    },
  };
  // A stored "__proto__" key (only possible through JSON) stays an ordinary key.
  const raw = JSON.stringify(record).replace('"pools":{', '"pools":{"__proto__":["general-001"],');
  const pools = parseSeenFacts(JSON.parse(raw), 'abcdefgh-1234');
  assert.deepEqual([...pools.keys()].sort(), ['__proto__', 'general', 'moon']);
  assert.deepEqual(pools.get('general'), ['general-002', 'general-009']);
  assert.equal(parseSeenFacts(record, 'another-session').size, 0, 'another session is never used');
  assert.equal(Object.getPrototypeOf({}).moon, undefined, 'nothing leaks into Object.prototype');
});

test('without localStorage the history lasts for this page and nothing throws', () => {
  for (const storage of [null, memoryStorage({}, { failGet: true, failSet: true }), memoryStorage({}, { failSet: true })]) {
    const history = createSeenFactsHistory({ storage, sessionStore: memoryStorage(), newId });
    assert.equal(history.record('moon', ids('moon-001')), false, 'the write is reported as not saved');
    assert.deepEqual(history.seen('moon'), ['moon-001'], 'but it still applies for this page');
  }
});

test('without sessionStorage each page load is its own session', () => {
  const local = memoryStorage();
  const broken = { getItem() { throw new DOMException('denied', 'SecurityError'); }, setItem() { throw new DOMException('denied', 'SecurityError'); } };
  const first = createSeenFactsHistory({ storage: local, sessionStore: broken, newId });
  first.record('moon', ids('moon-001'));
  const second = createSeenFactsHistory({ storage: local, sessionStore: null, newId });
  assert.notEqual(second.session(), first.session());
  assert.deepEqual(second.seen('moon'), []);
  assert.deepEqual(sessionId(null, () => 'fixed-id-0001'), { id: 'fixed-id-0001', stored: false });
  // A malformed stored session id is replaced.
  const session = memoryStorage({ [SESSION_KEY]: 'bad id!' });
  assert.equal(sessionId(session, () => 'fixed-id-0002').id, 'fixed-id-0002');
  assert.equal(session.data.get(SESSION_KEY), 'fixed-id-0002');
});

test('browserSessionStorage returns null when the getter throws', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
  try {
    assert.equal(browserSessionStorage(), null);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor);
    else delete globalThis.sessionStorage;
  }
});

test('the history writes only its own key and never touches location or settings', () => {
  const location = '{"latitude":51.4779}';
  const settings = '{"nightMode":true}';
  const local = memoryStorage({ [LOCATION_KEY]: location, [SETTINGS_KEY]: settings });
  createSeenFactsHistory({ storage: local, sessionStore: memoryStorage(), newId }).record('moon', ids('moon-001'));
  assert.deepEqual([...local.data.keys()].sort(), [LOCATION_KEY, SEEN_FACTS_KEY, SETTINGS_KEY].sort());
  assert.equal(local.data.get(LOCATION_KEY), location);
  assert.equal(local.data.get(SETTINGS_KEY), settings);
});

test('with the real facts, no-repeat holds across a reload in the same session', async () => {
  const { pools } = validateFacts(JSON.parse(await readFile(new URL('../facts.json', import.meta.url), 'utf8')));
  const local = memoryStorage();
  const session = memoryStorage();
  const subject = { name: 'Saturn', exact: 'Saturn', constellation: null };
  let n = 0;
  const random = () => ((n += 0.37) % 1);
  const before = createFactSelector({ pools, history: createSeenFactsHistory({ storage: local, sessionStore: session, newId }), random });
  const shown = Array.from({ length: 6 }, () => before.next(subject).fact.id);
  const after = createFactSelector({ pools, history: createSeenFactsHistory({ storage: local, sessionStore: session, newId }), random });
  shown.push(...Array.from({ length: 4 }, () => after.next(subject).fact.id));
  assert.equal(new Set(shown).size, 10, 'all ten Saturn facts before any repeat');
});
