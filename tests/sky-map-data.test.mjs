// P8: the Sky Map's bundled data (sky-stars.json, sky-constellations.json): provenance and
// licence, the documented selection rule, strict validation, and the loader's failure paths.
// catalog.json is read only to check the links; it is never changed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SOURCES, FIELD_STAR_MAX_MAG, FIGURE_BRIGHTEST_MAX_MAG } from '../tools/build-sky-map-data.mjs';
import {
  SKY_CONSTELLATIONS_URL,
  SKY_DATA_VERSION,
  SKY_STARS_URL,
  isSkyMapStar,
  loadSkyMapData,
  skyStarError,
  validateConstellations,
  validateSkyStars,
} from '../js/sky-map-data.js';

const read = async (path) => readFile(new URL(path, import.meta.url), 'utf8');
const starsText = await read('../sky-stars.json');
const figuresText = await read('../sky-constellations.json');
const starsData = JSON.parse(starsText);
const figuresData = JSON.parse(figuresText);
const catalogData = JSON.parse(await read('../catalog.json'));
const sourcesDoc = await read('../docs/SKY_MAP_DATA_SOURCES.md');
const LICENSE = 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)';

// ---------------------------------------------------------------- provenance and licence

test('both files name their pinned source commit and the CC BY-SA 4.0 licence', () => {
  assert.equal(starsData.version, SKY_DATA_VERSION);
  assert.equal(figuresData.version, SKY_DATA_VERSION);
  assert.equal(starsData.license, LICENSE);
  assert.equal(figuresData.license, LICENSE);
  assert.match(starsData.source, /^HYG Stellar Database v4\.4, astronexus/);
  assert.ok(starsData.source.includes(`commit ${SOURCES.hyg.commit}`));
  assert.match(figuresData.source, /^Stellarium sky culture “modern”, Stellarium's team/);
  assert.ok(figuresData.source.includes(`commit ${SOURCES.lines.commit}`));
});

test('docs/SKY_MAP_DATA_SOURCES.md records the same commits, file hashes, and licences as the build tool', () => {
  for (const source of Object.values(SOURCES)) {
    assert.ok(sourcesDoc.includes(source.commit), `${source.title} commit`);
    assert.ok(sourcesDoc.includes(source.sha256), `${source.title} SHA-256`);
    assert.ok(sourcesDoc.includes(source.file), `${source.title} path`);
  }
  assert.ok(sourcesDoc.includes('CC BY-SA 4.0'));
  assert.ok(sourcesDoc.includes(String(starsData.stars.length)), 'the star count');
  assert.ok(sourcesDoc.includes(String(figuresData.constellations.length)), 'the figure count');
  for (const line of sourcesDoc.split('\n').filter((l) => l.includes('western_SnT'))) {
    assert.match(line, /\bnot\b/, 'western_SnT is named only to say it is not used');
  }
});

test('neither file uses the western_SnT culture or carries artwork', () => {
  for (const text of [starsText, figuresText]) {
    assert.equal(/SnT|artwork|image|\.png|\.jpg/i.test(text), false);
  }
  for (const figure of figuresData.constellations) assert.deepEqual(Object.keys(figure), ['abbr', 'name', 'lines']);
});

// ---------------------------------------------------------------- content and selection

test('star data: about 300–600 stars, every value a real number, sorted by brightness, nothing dropped', () => {
  const result = validateSkyStars(starsData);
  assert.equal(result.ok, true);
  assert.deepEqual(result.dropped, []);
  assert.equal(result.stars.length, starsData.stars.length);
  assert.ok(starsData.stars.length >= 300 && starsData.stars.length <= 600, `${starsData.stars.length} stars`);
  for (const star of starsData.stars) {
    for (const key of ['hip', 'raHours', 'decDeg', 'mag']) assert.equal(typeof star[key], 'number', `HIP ${star.hip} ${key}`);
    assert.ok(star.distanceLightYears === null || typeof star.distanceLightYears === 'number');
  }
  for (let i = 1; i < starsData.stars.length; i += 1) {
    const [a, b] = [starsData.stars[i - 1], starsData.stars[i]];
    assert.ok(a.mag < b.mag || (a.mag === b.mag && a.hip < b.hip), `order at ${i}`);
  }
});

test('the Sun is not in the data: no Hipparcos 0, no Sol, no Sun', () => {
  assert.equal(starsData.stars.some((star) => star.hip === 0), false);
  assert.equal(/"(?:Sol|Sun)"/i.test(starsText), false);
  assert.equal(/\bSun\b/.test(figuresText), false);
});

test('the documented selection rule: every star is bright enough or is needed by an included figure', () => {
  const figureHips = new Set(figuresData.constellations.flatMap((figure) => figure.lines.flat()));
  for (const star of starsData.stars) {
    assert.ok(star.mag <= FIELD_STAR_MAX_MAG || figureHips.has(star.hip), `HIP ${star.hip} (${star.mag})`);
  }
  const mags = new Map(starsData.stars.map((star) => [star.hip, star.mag]));
  for (const figure of figuresData.constellations) {
    const brightest = Math.min(...figure.lines.flat().map((hip) => mags.get(hip)));
    assert.ok(brightest <= FIGURE_BRIGHTEST_MAX_MAG, `${figure.abbr} brightest ${brightest}`);
  }
});

test('figures: unique IAU abbreviations, every endpoint in the star data, nothing dropped', () => {
  const stars = validateSkyStars(starsData).stars;
  const result = validateConstellations(figuresData, stars);
  assert.equal(result.ok, true);
  assert.deepEqual(result.dropped, []);
  assert.equal(result.figures.length, figuresData.constellations.length);
  assert.ok(result.figures.length >= 40);
  assert.equal(new Set(result.figures.map((f) => f.abbr)).size, result.figures.length);
  for (const name of ['Ori', 'UMa', 'Cas', 'Cru', 'Sco', 'Cyg', 'Leo', 'Gem', 'Tau', 'CMa', 'Cen']) {
    assert.ok(result.figures.some((f) => f.abbr === name), name);
  }
});

test('each P5 named star is linked exactly once, to the HYG star at its catalog position', () => {
  const catalogStars = catalogData.objects.filter((object) => object.type === 'star');
  const linked = starsData.stars.filter((star) => Object.hasOwn(star, 'catalogId'));
  assert.equal(linked.length, catalogStars.length);
  for (const object of catalogStars) {
    const matches = linked.filter((star) => star.catalogId === object.id);
    assert.equal(matches.length, 1, object.id);
    const [star] = matches;
    const r = Math.PI / 180;
    const cos = Math.sin(object.decDeg * r) * Math.sin(star.decDeg * r)
      + Math.cos(object.decDeg * r) * Math.cos(star.decDeg * r) * Math.cos((object.raHours - star.raHours) * 15 * r);
    const arcsec = (Math.acos(Math.min(1, cos)) / r) * 3600;
    assert.ok(arcsec < 5, `${object.id} is ${arcsec}″ from HIP ${star.hip}`);
  }
  assert.equal(linked.some((star) => !catalogStars.some((object) => object.id === star.catalogId)), false, 'no link to a non-star');
});

// ---------------------------------------------------------------- strict validation

const goodStar = () => ({ hip: 32349, raHours: 6.752481, decDeg: -16.71612, mag: -1.44, distanceLightYears: 8.6 });
const file = (stars) => ({ version: 1, source: 'test', license: 'test', stars });

test('a star record is checked strictly: no coercion, no unknown fields, real ranges', () => {
  assert.equal(skyStarError(goodStar()), null);
  assert.equal(skyStarError({ ...goodStar(), distanceLightYears: null }), null);
  assert.equal(skyStarError({ ...goodStar(), catalogId: 'sirius' }), null);
  const bad = {
    'unknown field': { ...goodStar(), name: 'Sirius' },
    'string number': { ...goodStar(), mag: '-1.44' },
    'string hip': { ...goodStar(), hip: '32349' },
    'hip zero (the Sun in HYG)': { ...goodStar(), hip: 0 },
    'hip too large': { ...goodStar(), hip: 120417 },
    'fractional hip': { ...goodStar(), hip: 1.5 },
    'ra 24': { ...goodStar(), raHours: 24 },
    'ra negative': { ...goodStar(), raHours: -0.1 },
    'dec 91': { ...goodStar(), decDeg: 91 },
    'NaN mag': { ...goodStar(), mag: NaN },
    'too faint': { ...goodStar(), mag: 21 },
    'missing distance': (() => { const s = goodStar(); delete s.distanceLightYears; return s; })(),
    'distance below 1 ly': { ...goodStar(), distanceLightYears: 0.5 },
    'bad link': { ...goodStar(), catalogId: 'Sirius Star' },
    'array': [1, 2],
    'null': null,
  };
  for (const [label, record] of Object.entries(bad)) assert.notEqual(skyStarError(record), null, label);
});

test('the star file is checked: version, source, licence, and list', () => {
  for (const data of [null, [], { ...file([]), version: 2 }, { ...file([]), license: '' }, { ...file([]), source: undefined }, { ...file({}) }]) {
    const result = validateSkyStars(data);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'invalid-data');
    assert.equal(typeof result.message, 'string');
  }
});

test('bad and duplicated stars are dropped and reported; the input is unchanged; output is frozen', () => {
  const data = file([
    goodStar(),
    { ...goodStar(), hip: 1, mag: 'bright' },
    { hip: 2, raHours: 1, decDeg: 2, mag: 3, distanceLightYears: null, catalogId: 'vega' },
    { hip: 3, raHours: 1, decDeg: 2, mag: 3, distanceLightYears: null, catalogId: 'vega' },
    { hip: 4, raHours: 1, decDeg: 2, mag: 3, distanceLightYears: null },
    { hip: 4, raHours: 2, decDeg: 2, mag: 3, distanceLightYears: null },
  ]);
  const before = JSON.stringify(data);
  const result = validateSkyStars(data);
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual(result.stars.map((s) => s.hip), [32349]);
  assert.deepEqual(result.dropped.map((d) => [d.index, d.reason]), [
    [1, 'invalid magnitude'], [2, 'duplicate catalog link'], [3, 'duplicate catalog link'], [4, 'duplicate Hipparcos number'], [5, 'duplicate Hipparcos number'],
  ]);
  assert.ok(Object.isFrozen(result.stars) && Object.isFrozen(result.stars[0]));
  assert.equal(result.stars[0].catalogId, null);
  assert.equal(isSkyMapStar(result.stars[0]), true);
  assert.equal(isSkyMapStar({ ...result.stars[0] }), false, 'only validated records are accepted');
});

test('a figure with any missing star is dropped whole; bad and duplicated figures are reported', () => {
  const stars = validateSkyStars(file([1, 2, 3].map((hip) => ({ hip, raHours: hip, decDeg: 0, mag: 2, distanceLightYears: null })))).stars;
  const figures = {
    version: 1, source: 'test', license: 'test',
    constellations: [
      { abbr: 'Ori', name: 'Orion', lines: [[1, 2], [2, 3]] },
      { abbr: 'Tau', name: 'Taurus', lines: [[1, 2], [2, 99]] },
      { abbr: 'Gem', name: 'Gemini', lines: [[1]] },
      { abbr: 'Leo', name: 'Leo', lines: [[1, 2.5]] },
      { abbr: 'leo', name: 'Leo', lines: [[1, 2]] },
      { abbr: 'Cnc', name: 'Cancer', lines: [[1, 2]], art: 'x.png' },
      { abbr: 'Cyg', name: 'Cygnus', lines: [[1, 3]] },
      { abbr: 'Cyg', name: 'Cygnus', lines: [[2, 3]] },
    ],
  };
  const result = validateConstellations(figures, stars);
  assert.equal(result.ok, true);
  assert.deepEqual(result.figures.map((f) => f.abbr), ['Ori']);
  assert.deepEqual(result.figures[0].hips, [1, 2, 3]);
  assert.deepEqual(result.dropped.map((d) => d.abbr), ['Tau', 'Gem', 'Leo', 'leo', 'Cnc', 'Cyg', 'Cyg']);
  assert.match(result.dropped[0].reason, /HIP 99/);
  assert.equal(validateConstellations({ ...figures, version: 0 }, stars).ok, false);
});

// ---------------------------------------------------------------- loading

function fakeFetch(responses) {
  const requested = [];
  const impl = async (url, { signal } = {}) => {
    requested.push(url);
    const make = responses[url];
    if (make === undefined) throw new TypeError('offline');
    return make(signal);
  };
  return { impl, requested };
}
const json = (data) => async () => ({ ok: true, status: 200, json: async () => data });

test('the loader fetches only the two relative files and returns validated data', async () => {
  const warnings = [];
  const { impl, requested } = fakeFetch({ [SKY_STARS_URL]: json(starsData), [SKY_CONSTELLATIONS_URL]: json(figuresData) });
  const result = await loadSkyMapData({ fetchImpl: impl, warn: (m) => warnings.push(m) });
  assert.deepEqual(requested.sort(), ['./sky-constellations.json', './sky-stars.json']);
  assert.equal(result.ok, true);
  assert.equal(result.stars.length, starsData.stars.length);
  assert.equal(result.figures.length, figuresData.constellations.length);
  assert.equal(result.figuresProblem, null);
  assert.equal(result.starsLicense, LICENSE);
  assert.equal(result.figuresSource, figuresData.source);
  assert.deepEqual(warnings, []);
});

test('without star data there is no chart; the reason is given and nothing throws', async () => {
  const cases = {
    network: {},
    http: { [SKY_STARS_URL]: async () => ({ ok: false, status: 404 }) },
    'invalid-json': { [SKY_STARS_URL]: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad'); } }) },
    'invalid-data': { [SKY_STARS_URL]: json({ version: 9 }) },
  };
  for (const [reason, responses] of Object.entries(cases)) {
    const { impl } = fakeFetch({ [SKY_CONSTELLATIONS_URL]: json(figuresData), ...responses });
    const result = await loadSkyMapData({ fetchImpl: impl, warn: () => {} });
    assert.equal(result.ok, false, reason);
    assert.equal(result.reason, reason);
    assert.equal(typeof result.message, 'string');
  }
});

test('a slow file times out instead of waiting forever', async () => {
  const hang = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  const { impl } = fakeFetch({ [SKY_STARS_URL]: hang, [SKY_CONSTELLATIONS_URL]: json(figuresData) });
  const result = await loadSkyMapData({ fetchImpl: impl, timeoutMs: 20, warn: () => {} });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'timeout');
});

test('without constellation data the chart still draws stars, and says why the lines are missing', async () => {
  for (const figures of [async () => ({ ok: false, status: 500 }), json({ version: 1, source: 'x', license: 'y' })]) {
    const warnings = [];
    const { impl } = fakeFetch({ [SKY_STARS_URL]: json(starsData), [SKY_CONSTELLATIONS_URL]: figures });
    const result = await loadSkyMapData({ fetchImpl: impl, warn: (m) => warnings.push(m) });
    assert.equal(result.ok, true);
    assert.equal(result.stars.length, starsData.stars.length);
    assert.deepEqual(result.figures, []);
    assert.equal(typeof result.figuresProblem, 'string');
    assert.equal(warnings.length, 1);
  }
});

test('dropped records are reported with a warning naming them', async () => {
  const stars = { ...starsData, stars: [...starsData.stars, { hip: 7, raHours: 1, decDeg: 1, mag: 'x', distanceLightYears: null }] };
  const figures = { ...figuresData, constellations: [...figuresData.constellations, { abbr: 'Xxx', name: 'Nothing', lines: [[1, 7]] }] };
  const warnings = [];
  const { impl } = fakeFetch({ [SKY_STARS_URL]: json(stars), [SKY_CONSTELLATIONS_URL]: json(figures) });
  const result = await loadSkyMapData({ fetchImpl: impl, warn: (m) => warnings.push(m) });
  assert.equal(result.ok, true);
  assert.equal(result.stars.length, starsData.stars.length);
  assert.equal(result.figures.length, figuresData.constellations.length);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /HIP 7/);
  assert.match(warnings[1], /Xxx/);
});
