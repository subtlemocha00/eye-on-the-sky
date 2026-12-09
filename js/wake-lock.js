// Keeps the screen on while the app is in use, through the Screen Wake Lock API, when the
// user has turned that on in Settings. No DOM or storage here: the browser's wake-lock
// object and the visibility test are passed in, so the logic can be tested without a browser.
//
// - Only a 'screen' lock is ever requested, and only while the preference is on and the page
//   is visible. At most one request is in flight and at most one lock is held.
// - The browser releases the lock when the page is hidden; it is requested again when the
//   page is visible and the preference is still on.
// - Every failure resolves: nothing here throws or leaves a promise rejection unhandled.

/** The error names the API documents; anything else is reported as 'Error'. */
const KNOWN_ERRORS = new Set(['NotAllowedError', 'NotSupportedError', 'SecurityError', 'AbortError', 'InvalidStateError', 'TypeError']);

const errorName = (error) => (KNOWN_ERRORS.has(error?.name) ? error.name : 'Error');

/** True when `wakeLock` (navigator.wakeLock) offers request(). */
export function wakeLockSupported(wakeLock) {
  return wakeLock !== null && typeof wakeLock === 'object' && typeof wakeLock.request === 'function';
}

/**
 * @param {{ wakeLock?: object|null, isVisible?: () => boolean, onChange?: (snapshot: object) => void }} options
 *   wakeLock: navigator.wakeLock, or null when the browser has none.
 * @returns {{ supported: boolean, snapshot: () => object, setEnabled: (on: boolean) => Promise<void>,
 *   visibilityChanged: () => Promise<void> }}
 *
 * snapshot() is { supported, enabled, state, error }:
 *   state: 'unsupported' | 'off' | 'requesting' | 'active' | 'paused' (on, page hidden)
 *        | 'released' (the system let the screen turn off while the page was showing)
 *        | 'failed' (the request was refused);
 *   error: null, or { action: 'request' | 'release', name } for the last failure.
 */
export function createWakeLock({ wakeLock = null, isVisible = () => true, onChange = () => {} } = {}) {
  const supported = wakeLockSupported(wakeLock);
  let enabled = false;
  let sentinel = null;
  let pending = null;
  let releasedBySystem = false;
  let error = null;

  function state() {
    if (!supported) return 'unsupported';
    if (!enabled) return 'off';
    if (sentinel !== null) return 'active';
    if (pending !== null) return 'requesting';
    if (error?.action === 'request') return 'failed';
    if (!isVisible()) return 'paused';
    if (releasedBySystem) return 'released';
    return 'requesting';
  }

  const snapshot = () => ({ supported, enabled, state: state(), error: error === null ? null : { ...error } });
  const notify = () => onChange(snapshot());

  function release(lock) {
    let result;
    try {
      result = Promise.resolve(lock.release());
    } catch (failure) {
      result = Promise.reject(failure);
    }
    return result.then(() => {}, (failure) => {
      error = { action: 'release', name: errorName(failure) };
      notify();
    });
  }

  function releaseHeld() {
    const lock = sentinel;
    sentinel = null;
    return lock === null ? Promise.resolve() : release(lock);
  }

  function held(lock) {
    sentinel = lock;
    const onRelease = () => {
      if (sentinel !== lock) return; // released by this module, or already replaced
      sentinel = null;
      releasedBySystem = isVisible();
      notify();
    };
    if (typeof lock.addEventListener === 'function') lock.addEventListener('release', onRelease, { once: true });
    if (lock.released === true) onRelease();
  }

  function acquire() {
    if (pending !== null) return pending;
    if (!supported || !enabled || sentinel !== null || !isVisible()) return Promise.resolve();
    error = null;
    releasedBySystem = false;
    let request;
    try {
      request = Promise.resolve(wakeLock.request('screen'));
    } catch (failure) {
      request = Promise.reject(failure);
    }
    pending = request
      .then((lock) => {
        pending = null;
        if (lock === null || typeof lock !== 'object' || typeof lock.release !== 'function') {
          error = { action: 'request', name: 'Error' };
        } else if (!enabled || !isVisible()) {
          // Switched off, or hidden, while the request was answered: give it straight back.
          return release(lock);
        } else {
          held(lock);
        }
        return undefined;
      }, (failure) => {
        pending = null;
        error = { action: 'request', name: errorName(failure) };
      })
      .then(notify);
    notify();
    return pending;
  }

  return {
    supported,
    snapshot,
    /** Applies the saved or newly chosen preference. Resolves once the lock is settled. */
    setEnabled(on) {
      enabled = on === true;
      releasedBySystem = false;
      if (enabled) return acquire();
      error = null;
      const done = releaseHeld();
      notify();
      return done.then(() => pending ?? undefined);
    },
    /** Call on every visibilitychange. */
    visibilityChanged() {
      if (!isVisible()) {
        const done = releaseHeld();
        notify();
        return done;
      }
      if (enabled) return acquire();
      return Promise.resolve();
    },
  };
}
