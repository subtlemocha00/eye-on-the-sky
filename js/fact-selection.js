// Choosing a fact: which object a fact is about, which target pool it comes from (exact target,
// then constellation, then General), and which fact in that pool is next without repeats.
// Pure: no DOM or storage. Randomness is injected, and the seen-fact history is passed in.
// The Sun never receives a fact: it is rejected as a subject and as a target label.

import { isObservableBody } from './astro-core.js';
import { applyBortleFilter } from './bortle.js';
import { isCatalogObject } from './catalog.js';
import { GENERAL_TARGET, factTargetKey, isSunTarget } from './facts.js';

/**
 * Who a fact is about, from a sky entry (sky.js). The exact target is the catalog entry's
 * `factTarget` when it has one, otherwise its name; for the Moon and planets it is the body's
 * name. The constellation is the catalog entry's constellation (bodies have none).
 * @returns {{ id: string, name: string, exact: string, constellation: string|null } | null}
 *   null for the Sun, a body outside the observable allowlist, or anything unrecognised.
 */
export function factSubject(entry) {
  if (entry === null || typeof entry !== 'object') return null;
  if (entry.id === 'sun' || isSunTarget(entry.name) || isSunTarget(entry.body)) return null;
  if (entry.kind === 'body') {
    if (!isObservableBody(entry.body)) return null;
    return { id: entry.id, name: entry.body, exact: entry.body, constellation: null };
  }
  if (entry.kind === 'fixed' && isCatalogObject(entry.object)) {
    const { object } = entry;
    const exact = object.factTarget ?? object.name;
    if (isSunTarget(exact) || isSunTarget(object.constellation)) return null;
    return { id: object.id, name: object.name, exact, constellation: object.constellation };
  }
  return null;
}

/**
 * The fact pool for a subject: its exact target, then its constellation, then General. A pool
 * that is missing or empty is skipped. `subject` null (nothing to talk about) goes straight to
 * General.
 * @param {Map<string, { key, label, facts }>} pools from validateFacts
 * @returns {{ ok: true, level: 'exact'|'constellation'|'general', pool } |
 *   { ok: false, reason: 'sun'|'no-facts' }}
 */
export function resolveFactPool(subject, pools) {
  const steps = [];
  if (subject !== null && subject !== undefined) {
    if ([subject.name, subject.exact, subject.constellation].some(isSunTarget)) return { ok: false, reason: 'sun' };
    steps.push(['exact', subject.exact], ['constellation', subject.constellation]);
  }
  steps.push(['general', GENERAL_TARGET]);
  for (const [level, label] of steps) {
    const key = factTargetKey(label);
    if (key === null) continue;
    const pool = pools.get(key);
    if (pool !== undefined && pool.facts.length > 0) return { ok: true, level, pool };
  }
  return { ok: false, reason: 'no-facts' };
}

/**
 * The dashboard's subject: the highest eligible object above the horizon in a sky snapshot.
 * Eligible means above the horizon, never the Sun, and not hidden by the light-pollution filter.
 * Ties go to the earlier list order, then the id, so the choice is the same for the same snapshot.
 * @returns {object|null} the sky entry, or null when nothing eligible is up.
 */
export function highestVisibleEntry(entries, bortleFilter) {
  if (!Array.isArray(entries)) return null;
  const up = entries.filter((entry) => entry.state === 'up' && Number.isFinite(entry.altitude) && entry.altitude > 0
    && factSubject(entry) !== null);
  const { shown } = bortleFilter ? applyBortleFilter(up, bortleFilter) : { shown: up };
  const sorted = [...shown].sort((a, b) => b.altitude - a.altitude
    || (a.order ?? 0) - (b.order ?? 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted[0] ?? null;
}

/** An index in [0, length) from a random source; a broken source gives 0. */
export function randomIndex(random, length) {
  const value = Number(random());
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(length - 1, Math.floor(value * length));
}

/**
 * The next fact from one pool, without repeating any fact until every fact in the pool has been
 * shown. When the pool is used up, its history starts again, and the fact shown last is not
 * picked first (unless it is the only one). Ids in `seenIds` that are not in the pool are ignored.
 * @param {{ facts: object[] }} pool
 * @param {string[]} seenIds this pool's history, oldest first
 * @param {() => number} random
 * @returns {{ fact: object, seen: string[], reset: boolean }} `seen`: the new history.
 */
export function pickFact(pool, seenIds, random) {
  const inPool = new Set(pool.facts.map((fact) => fact.id));
  const seen = [...new Set(Array.isArray(seenIds) ? seenIds : [])].filter((id) => inPool.has(id));
  const seenSet = new Set(seen);
  let candidates = pool.facts.filter((fact) => !seenSet.has(fact.id));
  let history = seen;
  const reset = candidates.length === 0;
  if (reset) {
    const last = seen.at(-1);
    candidates = pool.facts.length > 1 ? pool.facts.filter((fact) => fact.id !== last) : [...pool.facts];
    history = [];
  }
  const fact = candidates[randomIndex(random, candidates.length)];
  return { fact, seen: [...history, fact.id], reset };
}

/**
 * Fact selection with a history store ({ seen(key), record(key, ids) }). Every request, first
 * or “Another one”, goes through the same chain and the same per-pool history.
 */
export function createFactSelector({ pools, history, random = Math.random }) {
  return {
    /**
     * @returns {{ ok: true, fact, level, pool: { key, label }, reset: boolean } |
     *   { ok: false, reason: 'sun'|'no-facts' }}
     */
    next(subject) {
      const resolved = resolveFactPool(subject, pools);
      if (!resolved.ok) return resolved;
      const { pool, level } = resolved;
      const { fact, seen, reset } = pickFact(pool, history.seen(pool.key), random);
      history.record(pool.key, seen);
      return { ok: true, fact, level, pool: { key: pool.key, label: pool.label }, reset };
    },
  };
}
