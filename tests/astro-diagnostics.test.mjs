import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { diagnosticsRequested } from '../js/astro-diagnostics.js';

test('diagnostics run only with ?astroDebug=1 on a local development origin', () => {
  for (const href of [
    'http://localhost:8000/?astroDebug=1',
    'http://localhost/?astroDebug=1#settings',
    'http://127.0.0.1:8123/index.html?astroDebug=1',
    'http://[::1]:8000/?astroDebug=1',
    'https://localhost:8443/?foo=bar&astroDebug=1',
  ]) {
    assert.equal(diagnosticsRequested(href), true, href);
  }
});

test('diagnostics stay off on production and other origins, and without the exact flag', () => {
  for (const href of [
    'https://eye-on-the-sky.vercel.app/?astroDebug=1',
    'https://example.com/?astroDebug=1',
    'http://localhost.example.com/?astroDebug=1',
    'http://192.168.1.20:8000/?astroDebug=1',
    'http://127.0.0.2:8000/?astroDebug=1',
    'http://localhost:8000/',
    'http://localhost:8000/?astroDebug=0',
    'http://localhost:8000/?astroDebug=true',
    'http://localhost:8000/?astrodebug=1',
    'http://localhost:8000/#astroDebug=1',
    'not a url',
    '',
    undefined,
  ]) {
    assert.equal(diagnosticsRequested(href), false, String(href));
  }
});

test('diagnostics use fixed public test sites, never the saved location or storage', async () => {
  const source = await readFile(new URL('../js/astro-diagnostics.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /localStorage|loadLocation|storage\.js|location\.js|geolocation/);
  assert.doesNotMatch(source, /console\./);
});
