// P2 added a development-only astronomy diagnostic (js/astro-diagnostics.js, shown with
// ?astroDebug=1 on localhost). P7 removed it: every calculation it displayed is covered by the
// astro-core, astro-events, twilight, stellarium, and astro-time tests. These checks keep it
// out of the shipped app, so no diagnostic can be reached on the production origin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('the diagnostic module is gone and nothing imports it', async () => {
  await assert.rejects(access(new URL('js/astro-diagnostics.js', root)));
  for (const file of await readdir(new URL('js/', root))) {
    if (!file.endsWith('.js')) continue;
    assert.doesNotMatch(await read(`js/${file}`), /astro-diagnostics|showAstronomyDiagnostics|diagnosticsRequested/, file);
  }
});

test('no shipped file reacts to ?astroDebug or shows a diagnostic panel', async () => {
  const shipped = ['index.html', 'sw.js', 'css/app.css', 'manifest.webmanifest'];
  for (const file of await readdir(new URL('js/', root))) {
    if (file.endsWith('.js')) shipped.push(`js/${file}`);
  }
  for (const file of shipped) {
    const text = await read(file);
    assert.doesNotMatch(text, /astroDebug|astro-diagnostics/i, file);
  }
});

test('the service worker no longer precaches the diagnostic', async () => {
  assert.doesNotMatch(await read('sw.js'), /astro-diagnostics\.js/);
});

test('the app modules write no debugging output', async () => {
  for (const file of await readdir(new URL('js/', root))) {
    if (!file.endsWith('.js')) continue;
    assert.doesNotMatch(await read(`js/${file}`), /console\.(log|debug|info|trace|table|dir)\(/, file);
  }
});
