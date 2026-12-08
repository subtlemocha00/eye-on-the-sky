// The active pointing reference: transient observing-session state held only in memory.
// It is never written to localStorage or any other store, so a full reload clears it.
//
// Object mode stores a fixed mechanical direction: the reference object's calculated
// azimuth and altitude at the instant the user confirmed it was centred. That is where the
// telescope physically points until the user moves it, so the stored numbers are never
// recalculated as the object drifts across the sky. Only a new confirmation replaces them.

import { bodyPosition, isObservableBody, requireInstant, requireObserver } from './astro-core.js';
import { isCatalogObject } from './catalog.js';
import { fixedObjectPosition } from './fixed-objects.js';

/**
 * @typedef {{ mode: 'north', confirmedAtMs: number } |
 *   { mode: 'object', id: string, kind: 'body'|'fixed', body: string,
 *     azimuth: number, altitude: number, capturedAtMs: number }} PointingReference
 *   id: the object's stable id (a body name in lower case, or the catalog id), never an engine
 *   slot; kind: 'body' for the Moon or a planet, 'fixed' for a catalog object; body: the
 *   display name; azimuth/altitude: degrees, the confirmed mechanical direction;
 *   capturedAtMs: the confirmation instant in epoch milliseconds.
 */

/** True North, as the user confirms they have established it independently. */
export function northReference(now) {
  return Object.freeze({ mode: 'north', confirmedAtMs: requireInstant(now, 'now').getTime() });
}

// What can be a reference: an observable body name (never the Sun) or a validated catalog object.
function describeTarget(target) {
  if (typeof target === 'string' && isObservableBody(target)) {
    return { id: target.toLowerCase(), kind: 'body', name: target, position: (date, observer) => bodyPosition(target, date, observer) };
  }
  if (isCatalogObject(target)) {
    return { id: target.id, kind: 'fixed', name: target.name, position: (date, observer) => fixedObjectPosition(target, date, observer) };
  }
  throw new TypeError(`Not an observable body or catalog object: ${String(target?.id ?? target)}`);
}

/**
 * Captures an object reference at the actual confirmation instant `now`. `target` is an
 * observable body name (e.g. 'Jupiter') or a validated catalog object. The object must be
 * above the horizon then, since nothing below it can be centred in the eyepiece.
 * @returns {{ ok: true, reference: PointingReference } |
 *   { ok: false, reason: 'below-horizon', altitude: number }}
 */
export function captureObjectReference(target, observer, now) {
  const described = describeTarget(target);
  requireObserver(observer);
  requireInstant(now, 'now');
  const position = described.position(now, observer);
  if (!(position.altitude > 0)) {
    return { ok: false, reason: 'below-horizon', altitude: position.altitude };
  }
  return {
    ok: true,
    reference: Object.freeze({
      mode: 'object',
      id: described.id,
      kind: described.kind,
      body: described.name,
      azimuth: position.azimuth,
      altitude: position.altitude,
      capturedAtMs: now.getTime(),
    }),
  };
}

/** True for a well-formed reference; anything else must not drive relative guidance. */
export function isValidReference(reference) {
  if (reference === null || typeof reference !== 'object') return false;
  if (reference.mode === 'north') return Number.isFinite(reference.confirmedAtMs);
  if (reference.mode === 'object') {
    return typeof reference.id === 'string' && reference.id !== ''
      && (reference.kind === 'body' || reference.kind === 'fixed')
      && typeof reference.body === 'string'
      && Number.isFinite(reference.azimuth) && reference.azimuth >= 0 && reference.azimuth < 360
      && Number.isFinite(reference.altitude) && reference.altitude > 0 && reference.altitude <= 90
      && Number.isFinite(reference.capturedAtMs);
  }
  return false;
}

/**
 * In-memory holder for the active reference. Listeners hear every change with the reason:
 * 'north', 'object', or the reason passed to clear().
 */
export function createReferenceStore() {
  let active = null;
  const listeners = new Set();

  function set(reference, reason) {
    active = reference;
    for (const listener of listeners) listener(active, reason);
  }

  return {
    /** The active reference, or null. A malformed value is never returned. */
    get() {
      return isValidReference(active) ? active : null;
    },
    useNorth(now) {
      set(northReference(now), 'north');
      return active;
    },
    /** Confirms an object reference at the actual instant `now`; the store is unchanged on failure. */
    confirmObject(target, observer, now) {
      const result = captureObjectReference(target, observer, now);
      if (result.ok) set(result.reference, 'object');
      return result;
    },
    clear(reason = 'cleared') {
      if (active !== null) set(null, reason);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
