// P8: saving the Sky Map as SVG or PNG. The browser pieces are replaced by a recording stand-in
// so success and every failure path can be checked: an unsupported browser, a failed SVG blob,
// an image that will not decode, no canvas context, no PNG produced, the wrong type, and bytes
// that are not a PNG. Only a real PNG is ever offered for saving; nothing ever rejects.
// (The browser harness checks a real PNG's signature and pixel size end to end.)

import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPORT_SIZE, PNG_SCALE } from '../js/sky-map.js';
import { EXPORT_MESSAGES, PNG_SIGNATURE, createSkyMapExporter, isPngSignature, svgFileText } from '../js/sky-map-export.js';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1480"></svg>';
const BASE = 'eye-on-the-sky-sky-map_2026-12-22_2100';
const PNG_BYTES = Uint8Array.from([...PNG_SIGNATURE, 0, 0, 0, 13]);

function fakeEnv(overrides = {}) {
  const log = { blobs: [], urls: [], revoked: [], downloads: [], canvases: [], drawn: [], later: [] };
  let n = 0;
  const env = {
    supported: true,
    makeBlob(parts, type) {
      const blob = { parts, type, size: parts.join('').length };
      log.blobs.push(blob);
      return blob;
    },
    createUrl(blob) {
      n += 1;
      const url = `blob:fake/${n}`;
      log.urls.push({ url, blob });
      return url;
    },
    revokeUrl: (url) => log.revoked.push(url),
    loadImage: async (url) => ({ url }),
    makeCanvas(width, height) {
      const canvas = {
        width,
        height,
        getContext: () => ({ drawImage: (...args) => log.drawn.push(args) }),
      };
      log.canvases.push(canvas);
      return canvas;
    },
    canvasToBlob: async (canvas, type) => ({ type, size: 4321, bytes: PNG_BYTES }),
    firstBytes: async (blob, count) => blob.bytes.slice(0, count),
    download: (url, name) => log.downloads.push({ url, name }),
    later: (task) => log.later.push(task),
    ...overrides,
  };
  return { env, log };
}

test('the PNG signature check accepts only the eight PNG bytes', () => {
  assert.equal(isPngSignature(PNG_BYTES), true);
  assert.equal(isPngSignature(Uint8Array.from([137, 80, 78, 71, 13, 10, 26])), false, 'too short');
  assert.equal(isPngSignature(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])), false, 'a JPEG');
  assert.equal(isPngSignature(new TextEncoder().encode('<svg xmlns')), false);
});

test('the SVG file is the drawn SVG with an XML declaration', () => {
  assert.equal(svgFileText(SVG), `<?xml version="1.0" encoding="UTF-8"?>\n${SVG}\n`);
});

test('saving SVG hands the browser an image/svg+xml file with the right name, then releases it', async () => {
  const { env, log } = fakeEnv();
  const result = await createSkyMapExporter(env).saveSvg(SVG, BASE);
  assert.deepEqual(result, { ok: true, name: `${BASE}.svg`, bytes: log.blobs[0].size, message: EXPORT_MESSAGES.saved(`${BASE}.svg`) });
  assert.equal(log.blobs[0].type, 'image/svg+xml');
  assert.equal(log.blobs[0].parts.join(''), svgFileText(SVG));
  assert.deepEqual(log.downloads, [{ url: 'blob:fake/1', name: `${BASE}.svg` }]);
  assert.deepEqual(log.revoked, [], 'not released while the browser is still saving');
  log.later.forEach((task) => task());
  assert.deepEqual(log.revoked, ['blob:fake/1']);
  assert.match(result.message, /^Picture ready: eye-on-the-sky-sky-map_2026-12-22_2100\.svg\. Your browser is saving it/);
});

test('saving PNG draws the SVG onto a 1600 × 2368 canvas and offers only a checked PNG', async () => {
  const { env, log } = fakeEnv();
  const result = await createSkyMapExporter(env).savePng(SVG, EXPORT_SIZE, PNG_SCALE, BASE);
  assert.equal(result.ok, true);
  assert.equal(result.name, `${BASE}.png`);
  assert.equal(result.bytes, 4321);
  assert.equal(log.canvases.length, 1);
  assert.equal(log.canvases[0].width, 1600);
  assert.equal(log.canvases[0].height, 2368);
  assert.deepEqual(log.drawn[0].slice(1), [0, 0, 1600, 2368]);
  assert.deepEqual(log.drawn[0][0], { url: 'blob:fake/1' }, 'the image came from the SVG file');
  assert.equal(log.blobs[0].type, 'image/svg+xml');
  assert.deepEqual(log.downloads, [{ url: 'blob:fake/2', name: `${BASE}.png` }]);
  assert.deepEqual(log.revoked, ['blob:fake/1'], 'the SVG source is released at once');
  log.later.forEach((task) => task());
  assert.deepEqual(log.revoked, ['blob:fake/1', 'blob:fake/2']);
});

test('an unsupported browser is told so and nothing is attempted', async () => {
  const { env, log } = fakeEnv({ supported: false });
  const exporter = createSkyMapExporter(env);
  assert.equal(exporter.supported, false);
  for (const result of [await exporter.saveSvg(SVG, BASE), await exporter.savePng(SVG, EXPORT_SIZE, PNG_SCALE, BASE)]) {
    assert.deepEqual(result, { ok: false, reason: 'unsupported', message: EXPORT_MESSAGES.unsupported });
  }
  assert.deepEqual(log.blobs, []);
  assert.deepEqual(log.downloads, []);
});

test('an SVG that cannot be made is reported, not offered', async () => {
  const { env, log } = fakeEnv({ makeBlob: () => { throw new Error('quota'); } });
  const result = await createSkyMapExporter(env).saveSvg(SVG, BASE);
  assert.deepEqual(result, { ok: false, reason: 'failed', message: EXPORT_MESSAGES.svgFailed });
  assert.deepEqual(log.downloads, []);
});

const PNG_FAILURES = {
  'the image will not decode': { loadImage: async () => { throw new Error('decode'); } },
  'there is no canvas context (out of memory)': {
    makeCanvas: (width, height) => ({ width, height, getContext: () => null }),
  },
  'no PNG is produced': { canvasToBlob: async () => null },
  'the browser gives another type': { canvasToBlob: async () => ({ type: 'image/jpeg', size: 9, bytes: PNG_BYTES }) },
  'the bytes are not a PNG': { canvasToBlob: async () => ({ type: 'image/png', size: 9, bytes: new Uint8Array(8) }) },
  'reading the bytes fails': { firstBytes: async () => { throw new Error('read'); } },
  'the canvas throws': { makeCanvas: () => { throw new RangeError('too big'); } },
};

for (const [label, overrides] of Object.entries(PNG_FAILURES)) {
  test(`PNG failure is reported honestly when ${label}`, async () => {
    const { env, log } = fakeEnv(overrides);
    const result = await createSkyMapExporter(env).savePng(SVG, EXPORT_SIZE, PNG_SCALE, BASE);
    assert.deepEqual(result, { ok: false, reason: 'failed', message: EXPORT_MESSAGES.pngFailed });
    assert.deepEqual(log.downloads, [], 'nothing is offered');
    assert.deepEqual(log.revoked, ['blob:fake/1'], 'the SVG source is still released');
  });
}

test('the failure messages are plain and suggest what to do', () => {
  assert.match(EXPORT_MESSAGES.unsupported, /screenshot/);
  assert.match(EXPORT_MESSAGES.pngFailed, /SVG/);
  assert.equal(/error|exception|undefined/i.test(Object.values(EXPORT_MESSAGES).filter((m) => typeof m === 'string').join(' ')), false);
});
