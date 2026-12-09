// Notices when a newer version of the app is installed and in charge, so the page can offer a
// reload.
//
// The page knows its own version (APP_VERSION: the cache it was served from). It asks the
// active service worker for that worker's version (sw.js answers with its SHELL_CACHE) when
// the page starts and whenever the controlling worker changes. When they differ, a newer
// version is installed and ready:
//
// - sw.js caches every app file and the pinned engine before skipWaiting(), so a worker that
//   controls the page has finished installing and its cache is complete. (The browser switches
//   the page's controller as that worker starts activating; its activate step then deletes the
//   old caches and calls clients.claim().)
// - A first visit, or a forced reload that bypassed the service worker, loads the newest code
//   from the network; when that version's worker takes control the versions match, so there
//   is no prompt.
// - A new version can take control before this module starts (a quick install at launch);
//   asking at start catches that too.
// - A failed install never activates, so it never prompts. A worker that doesn't answer
//   (no reply within the timeout, or an older version without the handler) never prompts.
//
// Nothing here reloads the page: the person chooses when.

/** Must equal SHELL_CACHE in sw.js; tests/app-update.test.mjs checks that they match. */
export const APP_VERSION = 'eots-shell-v9';

/** The message sw.js answers with { type: VERSION_MESSAGE, version }. */
export const VERSION_MESSAGE = 'eots-version';

/** The browser checks for a new service worker on each launch; returning to the app checks at most this often. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

const REPLY_TIMEOUT_MS = 3000;

/** Asks a service worker for its version. Resolves to the version string, or null. Never rejects. */
export function askWorkerVersion(worker, { timeoutMs = REPLY_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let channel;
    try {
      channel = new MessageChannel();
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      channel.port1.close();
      const data = event.data;
      resolve(data !== null && typeof data === 'object' && data.type === VERSION_MESSAGE && typeof data.version === 'string' ? data.version : null);
    };
    try {
      worker.postMessage({ type: VERSION_MESSAGE }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      channel.port1.close();
      resolve(null);
    }
  });
}

/**
 * @param {{ container?: ServiceWorkerContainer|null, appVersion?: string, onUpdateReady?: (version: string) => void,
 *   askVersion?: (worker: object) => Promise<string|null>, now?: () => number, isOnline?: () => boolean }} options
 * @returns {{ supported: boolean, ready: () => boolean, settled: () => Promise<void>, check: () => Promise<string> }}
 *   check() resolves to 'unsupported' | 'offline' | 'recent' | 'no-registration' | 'checked' | 'failed'.
 */
export function createUpdateWatcher({
  container = null,
  appVersion = APP_VERSION,
  onUpdateReady = () => {},
  askVersion = askWorkerVersion,
  now = Date.now,
  isOnline = () => true,
} = {}) {
  if (container === null || typeof container !== 'object' || typeof container.addEventListener !== 'function') {
    return { supported: false, ready: () => false, settled: () => Promise.resolve(), check: () => Promise.resolve('unsupported') };
  }

  let readyVersion = null;
  let pending = Promise.resolve();
  // Registering the worker at launch already makes the browser check for a new version.
  let lastCheck = now();

  function compare() {
    const worker = container.controller ?? null;
    if (worker === null) return;
    pending = Promise.resolve(askVersion(worker)).catch(() => null).then((version) => {
      // Only the worker still in charge counts, and only a version this page isn't running.
      if (container.controller !== worker || typeof version !== 'string' || version === appVersion) return;
      if (version === readyVersion) return;
      readyVersion = version;
      onUpdateReady(version);
    });
  }

  container.addEventListener('controllerchange', compare);
  compare();

  return {
    supported: true,
    ready: () => readyVersion !== null,
    /** Resolves once the latest version question has been answered (for tests). */
    settled: () => pending,
    /** Asks the browser to look for a new version (on returning to the app). Never throws. */
    async check() {
      if (!isOnline()) return 'offline';
      const at = now();
      if (at - lastCheck < UPDATE_CHECK_INTERVAL_MS) return 'recent';
      lastCheck = at;
      try {
        const registration = await container.getRegistration();
        if (registration === undefined || registration === null) return 'no-registration';
        await registration.update();
        return 'checked';
      } catch {
        return 'failed';
      }
    },
  };
}
