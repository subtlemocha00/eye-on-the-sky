// P7: the optional screen wake lock (js/wake-lock.js) and its Settings switch (js/wake-lock-ui.js).
// The Screen Wake Lock API is replaced by a stand-in that records every request and release.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWakeLock, wakeLockSupported } from '../js/wake-lock.js';
import { setUpWakeLock, wakeLockStatusText } from '../js/wake-lock-ui.js';
import { SETTINGS_KEY, memoryStorage } from './helpers.mjs';

// ------------------------------------------------------------------ stand-ins

class FakeSentinel extends EventTarget {
  constructor(type) {
    super();
    this.type = type;
    this.released = false;
    this.releaseCalls = 0;
    this.failRelease = false;
  }
  release() {
    this.releaseCalls += 1;
    if (this.failRelease) return Promise.reject(new DOMException('Release failed', 'InvalidStateError'));
    if (!this.released) {
      this.released = true;
      this.dispatchEvent(new Event('release'));
    }
    return Promise.resolve();
  }
  /** What the browser does when the page is hidden or the system ends the lock. */
  systemRelease() {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function fakeWakeLock({ fail = null, throwSync = null, defer = false } = {}) {
  const api = {
    requests: [],
    sentinels: [],
    waiting: [],
    request(type) {
      api.requests.push(type);
      if (throwSync) throw throwSync;
      if (fail) return Promise.reject(fail);
      const sentinel = new FakeSentinel(type);
      api.sentinels.push(sentinel);
      if (defer) return new Promise((resolve) => api.waiting.push(() => resolve(sentinel)));
      return Promise.resolve(sentinel);
    },
    answer() {
      for (const resolve of api.waiting.splice(0)) resolve();
    },
  };
  return api;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

// Any unhandled rejection fails the test that caused it.
const unhandled = [];
process.on('unhandledRejection', (reason) => unhandled.push(reason));
async function noUnhandled() {
  await tick();
  await tick();
  assert.deepEqual(unhandled.splice(0), []);
}

function setup(options = {}) {
  const page = { visible: true };
  const api = fakeWakeLock(options);
  const changes = [];
  const lock = createWakeLock({ wakeLock: api, isVisible: () => page.visible, onChange: (s) => changes.push(s) });
  return { page, api, lock, changes };
}

const held = (api) => api.sentinels.filter((s) => !s.released);

// ------------------------------------------------------------------ the controller

test('unsupported: no wakeLock, or no request(), means no request and an explicit state', async () => {
  for (const wakeLock of [null, undefined, {}, { request: 'yes' }, 'wakeLock']) {
    assert.equal(wakeLockSupported(wakeLock ?? null), false);
    const lock = createWakeLock({ wakeLock: wakeLock ?? null });
    assert.equal(lock.supported, false);
    assert.equal(lock.snapshot().state, 'unsupported');
    await lock.setEnabled(true);
    await lock.visibilityChanged();
    assert.equal(lock.snapshot().state, 'unsupported');
  }
  await noUnhandled();
});

test('off by default: nothing is requested until the preference is turned on', async () => {
  const { api, lock } = setup();
  assert.equal(lock.supported, true);
  assert.deepEqual(lock.snapshot(), { supported: true, enabled: false, state: 'off', error: null });
  await lock.visibilityChanged();
  assert.equal(api.requests.length, 0);
});

test('turning it on requests one screen lock and reports it active', async () => {
  const { api, lock, changes } = setup();
  await lock.setEnabled(true);
  assert.deepEqual(api.requests, ['screen']);
  assert.equal(lock.snapshot().state, 'active');
  assert.equal(held(api).length, 1);
  assert.deepEqual(changes.map((s) => s.state), ['requesting', 'active']);
  await noUnhandled();
});

test('rapid taps, visibility events, and repeated enabling never make a second request', async () => {
  const { api, lock, page } = setup({ defer: true });
  const done = [lock.setEnabled(true), lock.setEnabled(true), lock.visibilityChanged(), lock.setEnabled(true)];
  page.visible = true;
  done.push(lock.visibilityChanged());
  assert.equal(api.requests.length, 1);
  assert.equal(lock.snapshot().state, 'requesting');
  api.answer();
  await Promise.all(done);
  assert.equal(api.requests.length, 1);
  assert.equal(lock.snapshot().state, 'active');
  await lock.setEnabled(true);
  assert.equal(api.requests.length, 1, 'already held: no new request');
  assert.equal(held(api).length, 1);
  await noUnhandled();
});

test('on, off, on while the first request is pending ends with exactly one lock held', async () => {
  const { api, lock } = setup({ defer: true });
  const first = lock.setEnabled(true);
  const off = lock.setEnabled(false);
  const on = lock.setEnabled(true);
  api.answer();
  await Promise.all([first, off, on]);
  assert.equal(api.requests.length, 1);
  assert.equal(lock.snapshot().state, 'active');
  assert.equal(held(api).length, 1);
  await noUnhandled();
});

test('turning it off releases the held lock', async () => {
  const { api, lock } = setup();
  await lock.setEnabled(true);
  await lock.setEnabled(false);
  assert.equal(api.sentinels[0].releaseCalls, 1);
  assert.equal(held(api).length, 0);
  assert.deepEqual(lock.snapshot(), { supported: true, enabled: false, state: 'off', error: null });
  await noUnhandled();
});

test('turned off before the request is answered: the lock is given straight back', async () => {
  const { api, lock } = setup({ defer: true });
  const on = lock.setEnabled(true);
  const off = lock.setEnabled(false);
  api.answer();
  await Promise.all([on, off]);
  assert.equal(api.sentinels[0].releaseCalls, 1);
  assert.equal(held(api).length, 0);
  assert.equal(lock.snapshot().state, 'off');
  await noUnhandled();
});

test('hidden: the lock is released and the state is paused, not active', async () => {
  const { api, lock, page } = setup();
  await lock.setEnabled(true);
  page.visible = false;
  api.sentinels[0].systemRelease(); // the browser releases it when the page is hidden
  await lock.visibilityChanged();
  assert.equal(held(api).length, 0);
  assert.equal(lock.snapshot().state, 'paused');
  assert.equal(api.requests.length, 1, 'nothing is requested while hidden');
  await noUnhandled();
});

test('hidden before the browser releases it: the module releases it itself', async () => {
  const { api, lock, page } = setup();
  await lock.setEnabled(true);
  page.visible = false;
  await lock.visibilityChanged();
  assert.equal(api.sentinels[0].releaseCalls, 1);
  assert.equal(lock.snapshot().state, 'paused');
});

test('visible again: a new lock is requested once, if the preference is still on', async () => {
  const { api, lock, page } = setup();
  await lock.setEnabled(true);
  page.visible = false;
  api.sentinels[0].systemRelease();
  await lock.visibilityChanged();
  page.visible = true;
  await Promise.all([lock.visibilityChanged(), lock.visibilityChanged()]);
  assert.deepEqual(api.requests, ['screen', 'screen']);
  assert.equal(lock.snapshot().state, 'active');
  assert.equal(held(api).length, 1);

  // With the preference off, coming back requests nothing.
  await lock.setEnabled(false);
  page.visible = false;
  await lock.visibilityChanged();
  page.visible = true;
  await lock.visibilityChanged();
  assert.equal(api.requests.length, 2);
  await noUnhandled();
});

test('a lock the system ends while showing is reported, and requested again on return', async () => {
  const { api, lock, page } = setup();
  await lock.setEnabled(true);
  api.sentinels[0].systemRelease(); // for example battery saver
  assert.equal(lock.snapshot().state, 'released');
  assert.equal(api.requests.length, 1, 'no immediate retry loop');
  page.visible = false;
  await lock.visibilityChanged();
  page.visible = true;
  await lock.visibilityChanged();
  assert.equal(api.requests.length, 2);
  assert.equal(lock.snapshot().state, 'active');
});

test('a lock that arrives already released is not reported as active', async () => {
  const api = fakeWakeLock();
  const original = api.request;
  api.request = (type) => original(type).then((sentinel) => { sentinel.released = true; return sentinel; });
  const lock = createWakeLock({ wakeLock: api, isVisible: () => true });
  await lock.setEnabled(true);
  assert.notEqual(lock.snapshot().state, 'active');
  assert.equal(lock.snapshot().state, 'released');
});

test('a refused request is reported, never thrown, and retried on return', async () => {
  for (const [options, name] of [
    [{ fail: new DOMException('Battery saver', 'NotAllowedError') }, 'NotAllowedError'],
    [{ throwSync: new DOMException('Policy', 'NotAllowedError') }, 'NotAllowedError'],
    [{ fail: new Error('odd') }, 'Error'],
    [{ fail: 'a string' }, 'Error'],
  ]) {
    const { api, lock, page } = setup(options);
    await lock.setEnabled(true);
    assert.deepEqual(lock.snapshot(), { supported: true, enabled: true, state: 'failed', error: { action: 'request', name } });
    page.visible = false;
    await lock.visibilityChanged();
    page.visible = true;
    await lock.visibilityChanged();
    assert.equal(api.requests.length, 2);
  }
  await noUnhandled();
});

test('a request answered with something that is not a lock is reported as failed', async () => {
  const lock = createWakeLock({ wakeLock: { request: () => Promise.resolve(undefined) }, isVisible: () => true });
  await lock.setEnabled(true);
  assert.equal(lock.snapshot().state, 'failed');
  await noUnhandled();
});

test('a failed release is reported, never thrown', async () => {
  const { api, lock } = setup();
  await lock.setEnabled(true);
  api.sentinels[0].failRelease = true;
  await lock.setEnabled(false);
  assert.deepEqual(lock.snapshot(), { supported: true, enabled: false, state: 'off', error: { action: 'release', name: 'InvalidStateError' } });
  // A release() that throws synchronously is handled the same way.
  const throwing = createWakeLock({ wakeLock: { request: () => Promise.resolve({ release() { throw new Error('boom'); } }) }, isVisible: () => true });
  await throwing.setEnabled(true);
  await throwing.setEnabled(false);
  assert.equal(throwing.snapshot().error.action, 'release');
  await noUnhandled();
});

test('only a screen lock is ever requested', async () => {
  const { api, lock, page } = setup();
  await lock.setEnabled(true);
  for (let i = 0; i < 3; i += 1) {
    page.visible = false;
    api.sentinels.at(-1).systemRelease();
    await lock.visibilityChanged();
    page.visible = true;
    await lock.visibilityChanged();
  }
  assert.deepEqual([...new Set(api.requests)], ['screen']);
  assert.equal(held(api).length, 1);
});

// ------------------------------------------------------------------ the Settings switch

function fakeElement() {
  const listeners = {};
  const attributes = {};
  const element = {
    hidden: false,
    textContent: '',
    setAttribute: (name, value) => { attributes[name] = value; },
    getAttribute: (name) => attributes[name] ?? null,
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    fire: (type) => { for (const fn of listeners[type] ?? []) fn(); },
    listenerCount: (type) => (listeners[type] ?? []).length,
  };
  return element;
}

function fakeDocument() {
  const stateLabel = fakeElement();
  const toggle = fakeElement();
  toggle.querySelector = () => stateLabel;
  const elements = { 'wake-lock-toggle': toggle, 'wake-lock-status': fakeElement(), 'wake-lock-static': fakeElement() };
  const doc = fakeElement();
  doc.visibilityState = 'visible';
  doc.getElementById = (id) => elements[id];
  return { doc, toggle, stateLabel, status: elements['wake-lock-status'], staticTitle: elements['wake-lock-static'] };
}

function withStorage(storage, run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => storage });
  return Promise.resolve().then(run).finally(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
}

test('Settings: off by default with no request, and the switch says so', () => withStorage(memoryStorage(), async () => {
  const api = fakeWakeLock();
  const { doc, toggle, stateLabel, status, staticTitle } = fakeDocument();
  setUpWakeLock({ wakeLock: api, doc });
  await tick();
  assert.equal(api.requests.length, 0);
  assert.equal(toggle.hidden, false);
  assert.equal(staticTitle.hidden, true);
  assert.equal(toggle.getAttribute('aria-checked'), 'false');
  assert.equal(stateLabel.textContent, 'Off');
  assert.match(status.textContent, /^Off/);
}));

test('Settings: a saved preference requests the lock at start; a tap saves and keeps other settings', () => {
  const stored = { nightMode: true, bortleEnabled: true, bortleClass: 6, wakeLockEnabled: true, futureThing: { kept: [1] } };
  const storage = memoryStorage({ [SETTINGS_KEY]: JSON.stringify(stored) });
  return withStorage(storage, async () => {
    const api = fakeWakeLock();
    const { doc, toggle, status } = fakeDocument();
    setUpWakeLock({ wakeLock: api, doc });
    await tick();
    assert.deepEqual(api.requests, ['screen']);
    assert.equal(toggle.getAttribute('aria-checked'), 'true');
    assert.match(status.textContent, /^On: the screen stays on/);

    toggle.fire('click');
    await tick();
    assert.equal(api.sentinels[0].released, true);
    assert.deepEqual(JSON.parse(storage.data.get(SETTINGS_KEY)), { ...stored, wakeLockEnabled: false });
    assert.equal(toggle.getAttribute('aria-checked'), 'false');

    toggle.fire('click');
    await tick();
    assert.deepEqual(JSON.parse(storage.data.get(SETTINGS_KEY)), stored);
    assert.equal(api.requests.length, 2);

    // Hidden and shown again through the document's visibilitychange listener.
    doc.visibilityState = 'hidden';
    api.sentinels[1].systemRelease();
    doc.fire('visibilitychange');
    await tick();
    assert.match(status.textContent, /when you come back/);
    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    await tick();
    assert.equal(api.requests.length, 3);
    assert.match(status.textContent, /^On: the screen stays on/);
  });
});

test('Settings: corrupt or unreadable storage means off, with no request and no crash', async () => {
  for (const storage of [
    memoryStorage({ [SETTINGS_KEY]: '{not json' }),
    memoryStorage({ [SETTINGS_KEY]: '{"wakeLockEnabled":"yes"}' }),
    memoryStorage({ [SETTINGS_KEY]: '[true]' }),
    memoryStorage({}, { failGet: true }),
    null,
  ]) {
    await withStorage(storage, async () => {
      const api = fakeWakeLock();
      const { doc, toggle } = fakeDocument();
      setUpWakeLock({ wakeLock: api, doc });
      await tick();
      assert.equal(api.requests.length, 0);
      assert.equal(toggle.getAttribute('aria-checked'), 'false');
    });
  }
});

test('Settings: when saving fails the lock still works for now and the page says it wasn’t saved', () => withStorage(memoryStorage({}, { failSet: true }), async () => {
  const api = fakeWakeLock();
  const { doc, toggle, status } = fakeDocument();
  setUpWakeLock({ wakeLock: api, doc });
  toggle.fire('click');
  await tick();
  assert.deepEqual(api.requests, ['screen']);
  assert.match(status.textContent, /^On: the screen stays on.*could not be saved on this device/);
}));

test('Settings: without browser support the switch is not shown and the reason is', () => withStorage(memoryStorage({ [SETTINGS_KEY]: '{"wakeLockEnabled":true}' }), async () => {
  const { doc, toggle, status, staticTitle } = fakeDocument();
  setUpWakeLock({ wakeLock: null, doc });
  await tick();
  assert.equal(toggle.hidden, true);
  assert.equal(staticTitle.hidden, false);
  assert.match(status.textContent, /can’t keep the screen on/);
}));

test('status text never claims the screen is kept on unless a lock is held', () => {
  const states = ['unsupported', 'off', 'requesting', 'active', 'paused', 'released', 'failed'];
  for (const state of states) {
    const text = wakeLockStatusText({ state, error: null });
    assert.ok(text.length > 0, state);
    assert.equal(/stays on/.test(text), state === 'active', state);
  }
  assert.match(wakeLockStatusText({ state: 'off', error: { action: 'release', name: 'Error' } }), /problem/);
});
