// js/theme-boot.js applies the saved theme before first paint. It is a classic
// script and cannot import js/settings.js, so this test proves both read the same
// stored value the same way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadSettings, nightModeIsOn } from '../js/settings.js';
import { SETTINGS_KEY, memoryStorage } from './helpers.mjs';

const BOOT = readFileSync(new URL('../js/theme-boot.js', import.meta.url), 'utf8');

function bootTheme(storage, { getterThrows = false } = {}) {
  const attributes = { 'data-theme': 'dark' };
  const window = {};
  Object.defineProperty(window, 'localStorage', {
    get() {
      if (getterThrows) throw new DOMException('Access denied', 'SecurityError');
      return storage;
    },
  });
  const document = { documentElement: { setAttribute: (name, value) => { attributes[name] = value; } } };
  vm.runInNewContext(BOOT, { window, document, JSON, Array });
  return attributes['data-theme'];
}

const CASES = [
  null,
  '{"nightMode":true}',
  '{"nightMode":false}',
  '{"nightMode":true,"bortleClass":4,"wakeLockEnabled":true,"future":1}',
  '{"nightMode":true,"bortleClass":99}',
  '{"nightMode":"true"}',
  '{"nightMode":1}',
  '[{"nightMode":true}]',
  '"nightMode"',
  'true',
  'null',
  '{broken',
];

for (const raw of CASES) {
  test(`theme-boot agrees with settings.js for ${raw}`, () => {
    const storage = memoryStorage(raw === null ? {} : { [SETTINGS_KEY]: raw });
    const expected = nightModeIsOn(loadSettings(storage).settings) ? 'night' : 'dark';
    assert.equal(bootTheme(storage), expected);
  });
}

test('theme-boot keeps the default theme when storage is unavailable', () => {
  assert.equal(bootTheme(null, { getterThrows: true }), 'dark');
  assert.equal(bootTheme(memoryStorage({ [SETTINGS_KEY]: '{"nightMode":true}' }, { failGet: true })), 'dark');
});
