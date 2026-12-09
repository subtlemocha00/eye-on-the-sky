// Which facts have been shown, per target pool, for the current observing session
// (eots.seenfacts.v1, see docs/DATA_SCHEMAS.md §5.4). The record in localStorage carries a
// session id; the session id itself lives in sessionStorage, which the browser clears when the
// app or tab is closed. A record from another session is ignored, so facts seen on an earlier
// night never hold back facts tonight. Storage is optional: without it the history lasts for
// this page only. Nothing here throws.

import { isPlainObject, readRecord, writeRecord } from './storage.js';

export const SEEN_FACTS_KEY = 'eots.seenfacts.v1';
/** sessionStorage key for the current session's id. */
export const SESSION_KEY = 'eots.session.v1';
export const SEEN_FACTS_VERSION = 1;

const SESSION_PATTERN = /^[A-Za-z0-9-]{8,100}$/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_IDS_PER_POOL = 1000;

/** Returns window.sessionStorage, or null when it is missing or reading it throws. */
export function browserSessionStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function newSessionIdDefault() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * This session's id: the one already in sessionStorage, or a new one (stored there when possible).
 * @returns {{ id: string, stored: boolean }}
 */
export function sessionId(sessionStore, newId = newSessionIdDefault) {
  try {
    const existing = sessionStore?.getItem(SESSION_KEY) ?? null;
    if (typeof existing === 'string' && SESSION_PATTERN.test(existing)) return { id: existing, stored: true };
  } catch {
    // Unreadable: fall through to a new id for this page.
  }
  const id = newId();
  try {
    if (sessionStore === null || sessionStore === undefined) return { id, stored: false };
    sessionStore.setItem(SESSION_KEY, id);
    return { id, stored: true };
  } catch {
    return { id, stored: false };
  }
}

/**
 * The seen ids from a stored record, when it belongs to `session`. Invalid pools are skipped
 * individually; anything else unusable gives an empty history.
 * @returns {Map<string, string[]>}
 */
export function parseSeenFacts(value, session) {
  const pools = new Map();
  if (!isPlainObject(value) || value.version !== SEEN_FACTS_VERSION || value.session !== session || !isPlainObject(value.pools)) {
    return pools;
  }
  for (const [key, ids] of Object.entries(value.pools)) {
    if (key.trim() === '' || !Array.isArray(ids) || ids.length > MAX_IDS_PER_POOL) continue;
    if (!ids.every((id) => typeof id === 'string' && ID_PATTERN.test(id))) continue;
    pools.set(key, [...ids]);
  }
  return pools;
}

/**
 * The history store used by the fact selector. Nothing is read or written until the first fact
 * is asked for; then the record is read once, the copy in memory is authoritative for this page,
 * and each change is written back (a failed write still applies for this page).
 * @returns {{ session(): string, seen(key): string[], record(key, ids): boolean }}
 */
export function createSeenFactsHistory({ storage = null, sessionStore = null, newId = newSessionIdDefault } = {}) {
  let state = null;

  function open() {
    if (state === null) {
      const { id } = sessionId(sessionStore, newId);
      const read = readRecord(storage, SEEN_FACTS_KEY);
      state = { session: id, pools: read.status === 'ok' ? parseSeenFacts(read.value, id) : new Map() };
    }
    return state;
  }

  return {
    session: () => open().session,
    seen(key) {
      return [...(open().pools.get(key) ?? [])];
    },
    record(key, ids) {
      const { session, pools } = open();
      pools.set(key, [...ids]);
      return writeRecord(storage, SEEN_FACTS_KEY, {
        version: SEEN_FACTS_VERSION,
        session,
        pools: Object.fromEntries(pools),
      });
    },
  };
}
