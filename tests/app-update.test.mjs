// P7: the update lifecycle. sw.js itself runs here against a recording stand-in for Cache
// Storage, and the page side (js/app-update.js, js/update-ui.js) against a stand-in
// ServiceWorkerContainer, so every step is checked without a browser. The browser checks in
// docs/TESTING.md §13 repeat the lifecycle with real service workers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { APP_VERSION, UPDATE_CHECK_INTERVAL_MS, VERSION_MESSAGE, askWorkerVersion, createUpdateWatcher } from '../js/app-update.js';
import { setUpUpdatePrompt } from '../js/update-ui.js';

const root = new URL('../', import.meta.url);
const SW_SOURCE = await readFile(new URL('sw.js', root), 'utf8');
const ORIGIN = 'https://eots.example/';
const ENGINE = 'https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js';

// ------------------------------------------------------------------ the service worker

/** Runs sw.js with stand-ins for self, caches, fetch, and Request; records every step. */
function loadWorker({ existing = {}, failFile = null, engineStatus = 200 } = {}) {
  const steps = [];
  const listeners = {};
  const store = new Map(Object.entries(existing).map(([name, urls]) => [name, new Map(urls.map((url) => [url, 'old']))]));
  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name);
      return {
        async addAll(requests) {
          steps.push(['addAll', name, requests.length]);
          const failing = requests.find((request) => failFile !== null && request.url === new URL(failFile, ORIGIN).href);
          if (failing) throw new TypeError(`Failed to fetch ${failing.url}`);
          for (const request of requests) entries.set(request.url, { cache: request.cache });
        },
        async put(url, response) {
          steps.push(['put', name, url]);
          entries.set(url, response);
        },
        async match(request) {
          return entries.get(typeof request === 'string' ? request : request.url);
        },
      };
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name) {
      steps.push(['delete', name]);
      return store.delete(name);
    },
  };
  class FakeRequest {
    constructor(url, init = {}) {
      this.url = new URL(url, `${ORIGIN}sw.js`).href;
      Object.assign(this, init);
    }
  }
  const fetchStub = async (request) => {
    steps.push(['fetch', request.url, request.integrity, request.mode]);
    return { ok: engineStatus === 200, status: engineStatus, type: 'cors' };
  };
  const self = {
    location: { href: `${ORIGIN}sw.js` },
    registration: { scope: ORIGIN },
    addEventListener(type, listener) { listeners[type] = listener; },
    async skipWaiting() { steps.push(['skipWaiting']); },
    clients: { async claim() { steps.push(['claim']); } },
  };
  // eslint-disable-next-line no-new-func
  new Function('self', 'caches', 'fetch', 'Request', SW_SOURCE)(self, caches, fetchStub, FakeRequest);
  const run = (type) => {
    let work = null;
    listeners[type]({ waitUntil(promise) { work = promise; } });
    return work;
  };
  return { steps, store, run, listeners };
}

const shellFiles = () => [...SW_SOURCE.matchAll(/^\s*'(\.\/[^']*)',$/gm)].map((match) => match[1]);

test('the cache is a new version, eots-shell-v9 (v8 in P7), and holds every app file and bundled data', async () => {
  assert.match(SW_SOURCE, /const SHELL_CACHE = 'eots-shell-v9';/);
  const listed = new Set(shellFiles());
  // P8 added the Sky Map's star and constellation data.
  for (const file of ['./', './index.html', './css/app.css', './catalog.json', './facts.json', './sky-stars.json', './sky-constellations.json', './manifest.webmanifest']) {
    assert.ok(listed.has(file), file);
  }
  for (const file of await readdir(new URL('js/', root))) {
    if (file.endsWith('.js')) assert.ok(listed.has(`./js/${file}`), `${file} is precached`);
  }
  for (const file of listed) {
    const path = file === './' ? 'index.html' : file.slice(2);
    await readFile(new URL(path, root)); // every listed file exists
  }
});

test('install caches every file and the pinned engine before it takes over', async () => {
  const worker = loadWorker();
  await worker.run('install');
  const files = shellFiles();
  assert.deepEqual(worker.steps[0], ['addAll', 'eots-shell-v9', files.length]);
  assert.deepEqual(worker.steps[1].slice(0, 2), ['fetch', ENGINE]);
  assert.match(worker.steps[1][2], /^sha384-/);
  assert.equal(worker.steps[1][3], 'cors');
  assert.deepEqual(worker.steps[2], ['put', 'eots-shell-v9', ENGINE]);
  assert.deepEqual(worker.steps.at(-1), ['skipWaiting'], 'skipWaiting only after everything is cached');
  const cached = worker.store.get('eots-shell-v9');
  for (const file of files) {
    assert.deepEqual(cached.get(new URL(file, ORIGIN).href), { cache: 'reload' }, file);
  }
});

test('an interrupted install (a missing file or a bad engine reply) fails and never takes over', async () => {
  for (const options of [{ failFile: './facts.json' }, { failFile: './js/wake-lock.js' }, { engineStatus: 503 }]) {
    const worker = loadWorker({ existing: { 'eots-shell-v7': [`${ORIGIN}index.html`] }, ...options });
    await assert.rejects(worker.run('install'));
    assert.equal(worker.steps.some(([step]) => step === 'skipWaiting'), false, JSON.stringify(options));
    assert.ok(worker.store.has('eots-shell-v7'), 'the working version’s cache is untouched');
  }
});

test('activation deletes only obsolete eots- caches, then claims the open pages', async () => {
  const worker = loadWorker({
    existing: {
      'eots-shell-v6': [`${ORIGIN}index.html`],
      'eots-shell-v7': [`${ORIGIN}index.html`],
      'eots-shell-v8': [`${ORIGIN}index.html`],
      'eots-shell-v9': [`${ORIGIN}index.html`],
      'someone-elses-cache': [`${ORIGIN}other`],
    },
  });
  await worker.run('activate');
  assert.deepEqual(worker.steps, [['delete', 'eots-shell-v6'], ['delete', 'eots-shell-v7'], ['delete', 'eots-shell-v8'], ['claim']]);
  assert.deepEqual([...worker.store.keys()].sort(), ['eots-shell-v9', 'someone-elses-cache']);
});

test('the service worker never touches saved location, settings, weather, or fact history', () => {
  const code = SW_SOURCE.replace(/^\s*\/\/.*$/gm, ''); // the code, without its comments
  assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|eots\.(location|settings|weather|seenfacts|session)/);
  assert.doesNotMatch(code, /clients\.matchAll|\.navigate\(|location\.reload/, 'the worker never reloads pages itself');
});

test('the page’s APP_VERSION equals the worker’s SHELL_CACHE', () => {
  assert.equal(APP_VERSION, 'eots-shell-v9');
  assert.match(SW_SOURCE, new RegExp(`const SHELL_CACHE = '${APP_VERSION}';`));
});

test('the worker answers a version question on the given port, and ignores anything else', () => {
  const worker = loadWorker();
  const replies = [];
  const port = { postMessage: (message) => replies.push(message) };
  worker.listeners.message({ data: { type: VERSION_MESSAGE }, ports: [port] });
  worker.listeners.message({ data: { type: 'something-else' }, ports: [port] });
  worker.listeners.message({ data: null, ports: [port] });
  worker.listeners.message({ data: { type: VERSION_MESSAGE }, ports: [] });
  assert.deepEqual(replies, [{ type: VERSION_MESSAGE, version: 'eots-shell-v9' }]);
});

// ------------------------------------------------------------------ the page: noticing a new version

/** A worker stand-in that answers the version question through a real MessageChannel port. */
function worker(version, { silent = false, throws = false } = {}) {
  return {
    version,
    postMessage(message, [port]) {
      if (throws) throw new Error('worker gone');
      if (silent) return;
      assert.deepEqual(message, { type: VERSION_MESSAGE });
      port.postMessage({ type: VERSION_MESSAGE, version });
      port.close();
    },
  };
}

class FakeContainer extends EventTarget {
  constructor(controller = null) {
    super();
    this.controller = controller;
    this.registration = { updates: 0, fail: false, async update() { this.updates += 1; if (this.fail) throw new TypeError('offline'); } };
    this.registrationCalls = 0;
  }
  async getRegistration() {
    this.registrationCalls += 1;
    return this.registration;
  }
  /** A new worker takes control, as clients.claim() does. */
  takeOver(next) {
    this.controller = next;
    this.dispatchEvent(new Event('controllerchange'));
  }
}

function watch(container, options = {}) {
  const prompts = [];
  const watcher = createUpdateWatcher({ container, appVersion: 'eots-shell-v8', onUpdateReady: (v) => prompts.push(v), ...options });
  return { watcher, prompts };
}

test('asking a worker its version: the reply, or null for silence, errors, and bad replies', async () => {
  assert.equal(await askWorkerVersion(worker('eots-shell-v9')), 'eots-shell-v9');
  assert.equal(await askWorkerVersion(worker('x', { silent: true }), { timeoutMs: 30 }), null);
  assert.equal(await askWorkerVersion(worker('x', { throws: true })), null);
  const odd = { postMessage(_m, [port]) { port.postMessage({ type: 'other', version: 'v' }); } };
  assert.equal(await askWorkerVersion(odd), null);
  const numeric = { postMessage(_m, [port]) { port.postMessage({ type: VERSION_MESSAGE, version: 9 }); } };
  assert.equal(await askWorkerVersion(numeric), null);
});

test('no service-worker support: nothing to watch, nothing thrown', async () => {
  for (const container of [null, undefined, {}]) {
    const watcher = createUpdateWatcher({ container: container ?? null });
    assert.equal(watcher.supported, false);
    assert.equal(watcher.ready(), false);
    assert.equal(await watcher.check(), 'unsupported');
  }
});

test('first installation: the page’s own version taking control is not an update', async () => {
  const container = new FakeContainer(null);
  const { watcher, prompts } = watch(container);
  await watcher.settled();
  container.takeOver(worker('eots-shell-v8'));
  await watcher.settled();
  assert.deepEqual(prompts, []);
  assert.equal(watcher.ready(), false);
});

test('no new version: no prompt', async () => {
  const container = new FakeContainer(worker('eots-shell-v8'));
  const { watcher, prompts } = watch(container);
  await watcher.settled();
  assert.deepEqual(prompts, []);
});

test('a new version taking over prompts once; repeated events do not', async () => {
  const container = new FakeContainer(worker('eots-shell-v8'));
  const { watcher, prompts } = watch(container);
  await watcher.settled();
  const v9 = worker('eots-shell-v9');
  container.takeOver(v9);
  await watcher.settled();
  container.dispatchEvent(new Event('controllerchange'));
  await watcher.settled();
  container.takeOver(v9);
  await watcher.settled();
  assert.deepEqual(prompts, ['eots-shell-v9']);
  assert.equal(watcher.ready(), true);
  container.takeOver(worker('eots-shell-v10'));
  await watcher.settled();
  assert.deepEqual(prompts, ['eots-shell-v9', 'eots-shell-v10'], 'a later version is reported too');
});

test('a new version that took control before the page started is still noticed', async () => {
  const container = new FakeContainer(worker('eots-shell-v9'));
  const { watcher, prompts } = watch(container);
  await watcher.settled();
  assert.deepEqual(prompts, ['eots-shell-v9']);
});

test('page code newer than the worker (a forced network reload): its own version arriving is not an update', async () => {
  const container = new FakeContainer(null);
  const { watcher, prompts } = watch(container, { appVersion: 'eots-shell-v9' });
  container.takeOver(worker('eots-shell-v9'));
  await watcher.settled();
  assert.deepEqual(prompts, []);
});

test('a worker that does not answer, an old worker, or a lost controller never prompts', async () => {
  for (const next of [worker('x', { silent: true }), worker('x', { throws: true }), null]) {
    const container = new FakeContainer(worker('eots-shell-v8'));
    const { watcher, prompts } = watch(container, { askVersion: (w) => askWorkerVersion(w, { timeoutMs: 30 }) });
    container.takeOver(next);
    await watcher.settled();
    assert.deepEqual(prompts, []);
  }
});

test('an answer from a worker that is no longer in charge is ignored', async () => {
  const container = new FakeContainer(worker('eots-shell-v8'));
  let release;
  const slow = { postMessage() {} };
  const { watcher, prompts } = watch(container, {
    askVersion: (w) => (w === slow ? new Promise((r) => { release = () => r('eots-shell-v9'); }) : Promise.resolve(w.version)),
  });
  await watcher.settled();
  container.takeOver(slow);
  container.controller = worker('eots-shell-v8'); // replaced before it answered
  release();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(prompts, []);
});

test('checking on return: skipped offline or when recent, otherwise asks the browser, never throws', async () => {
  const container = new FakeContainer(worker('eots-shell-v8'));
  let clock = 1_000_000;
  let online = true;
  const { watcher } = watch(container, { now: () => clock, isOnline: () => online });
  assert.equal(await watcher.check(), 'recent', 'the launch already checked');
  clock += UPDATE_CHECK_INTERVAL_MS;
  online = false;
  assert.equal(await watcher.check(), 'offline');
  assert.equal(container.registrationCalls, 0);
  online = true;
  assert.equal(await watcher.check(), 'checked');
  assert.equal(container.registration.updates, 1);
  assert.equal(await watcher.check(), 'recent');
  clock += UPDATE_CHECK_INTERVAL_MS;
  container.registration.fail = true;
  assert.equal(await watcher.check(), 'failed');
  clock += UPDATE_CHECK_INTERVAL_MS;
  container.getRegistration = async () => { throw new Error('gone'); };
  assert.equal(await watcher.check(), 'failed');
  clock += UPDATE_CHECK_INTERVAL_MS;
  container.getRegistration = async () => undefined;
  assert.equal(await watcher.check(), 'no-registration');
});

// ------------------------------------------------------------------ the page: the banner

function fakeElement() {
  const listeners = {};
  return {
    hidden: false,
    disabled: false,
    textContent: '',
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    fire: (type) => { for (const fn of listeners[type] ?? []) fn(); },
    count: (type) => (listeners[type] ?? []).length,
  };
}

function fakeBannerDocument() {
  const banner = fakeElement();
  banner.hidden = true;
  const elements = {
    'update-banner': banner,
    'update-reload': fakeElement(),
    'update-later': fakeElement(),
    'update-announce': fakeElement(),
  };
  const doc = fakeElement();
  doc.visibilityState = 'visible';
  doc.getElementById = (id) => elements[id];
  return { doc, banner, reload: elements['update-reload'], later: elements['update-later'], announce: elements['update-announce'] };
}

test('banner: hidden at first and after a first installation', async () => {
  const container = new FakeContainer(null);
  const { doc, banner } = fakeBannerDocument();
  const { watcher } = setUpUpdatePrompt({ container, doc, reload: () => assert.fail('no reload') });
  assert.equal(banner.hidden, true);
  container.takeOver(worker(APP_VERSION));
  await watcher.settled();
  assert.equal(banner.hidden, true);
});

test('banner: shown once for a new version, announced, and Reload reloads exactly once', async () => {
  const container = new FakeContainer(worker(APP_VERSION));
  const { doc, banner, reload, later, announce } = fakeBannerDocument();
  let reloads = 0;
  const { watcher } = setUpUpdatePrompt({ container, doc, reload: () => { reloads += 1; } });
  // A version that differs from this build's (P7 used 'eots-shell-v9', which P8 now is).
  container.takeOver(worker(`${APP_VERSION}-next`));
  await watcher.settled();
  container.dispatchEvent(new Event('controllerchange'));
  await watcher.settled();
  assert.equal(banner.hidden, false);
  assert.match(announce.textContent, /^Update available/);
  assert.equal(reloads, 0, 'never reloads by itself');
  assert.equal(reload.count('click'), 1, 'one handler');
  reload.fire('click');
  reload.fire('click');
  assert.equal(reloads, 1);
  assert.equal(reload.disabled, true);
  assert.equal(later.disabled, true);
  assert.equal(reload.textContent, 'Reloading…');
});

test('banner: Later hides it for now, and a later version shows it again', async () => {
  const container = new FakeContainer(worker(APP_VERSION));
  const { doc, banner, later, announce } = fakeBannerDocument();
  const { watcher } = setUpUpdatePrompt({ container, doc, reload: () => assert.fail('no reload') });
  container.takeOver(worker('eots-shell-v9'));
  await watcher.settled();
  later.fire('click');
  assert.equal(banner.hidden, true);
  assert.match(announce.textContent, /next time the app opens/);
  container.takeOver(worker('eots-shell-v9'));
  await watcher.settled();
  assert.equal(banner.hidden, true, 'the same version does not come back after Later');
  container.takeOver(worker('eots-shell-v10'));
  await watcher.settled();
  assert.equal(banner.hidden, false);
});

test('banner: works without service-worker support (never shown)', () => {
  const { doc, banner } = fakeBannerDocument();
  const { watcher } = setUpUpdatePrompt({ container: null, doc, reload: () => assert.fail('no reload') });
  assert.equal(watcher.supported, false);
  doc.fire('visibilitychange');
  assert.equal(banner.hidden, true);
});
