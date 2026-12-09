// P8: the Sky Map's astronomy and drawing (docs/ASTRONOMY_CONTRACT.md §17, docs/PROJECT_SPEC.md
// §9). Background stars use the same one-slot rule as P5 objects and match independent
// Stellarium values; the Moon, planets, and catalog objects are the P2/P3/P5 values for the same
// observer and exact instant; Bortle follows the P5 helpers; the SVG is well formed, finite,
// self-contained, and never shows the Sun or the observer's coordinates.

import test, { before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAstronomyEngine } from './astronomy-engine.mjs';
import { HOUR_MS, SITES, at } from './astro-fixtures.mjs';
import { OBSERVABLE_BODIES, bodyPosition, createObserver } from '../js/astro-core.js';
import { BORTLE_CLASSES, bortleFilterState, bortleLimits } from '../js/bortle.js';
import { validateCatalog } from '../js/catalog.js';
import { STAR_SLOT, skyMapStarPositions } from '../js/fixed-objects.js';
import { findSkyEntry, skySnapshot } from '../js/sky.js';
import { validateConstellations, validateSkyStars } from '../js/sky-map-data.js';
import { CHART_GEOMETRY, projectHorizontal } from '../js/sky-projection.js';
import {
  CHART_SIZE,
  EXPORT_SIZE,
  buildSkyMap,
  chartSvg,
  escapeXml,
  exportBaseName,
  exportSvg,
  legendItems,
  placeLabels,
  shortLabel,
} from '../js/sky-map.js';
import { EXPORT_ATTRIBUTION, EXPORT_NOTE, summaryLine } from '../js/sky-map-ui.js';
import { formatDateTimeInZone, zonedParts } from '../js/time-zone.js';

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const reference = await read('./stellarium-skymap-reference.json');

let engine;
let catalog;
let stars;
let figures;
before(async () => {
  ({ engine } = await loadAstronomyEngine());
  catalog = validateCatalog(await read('../catalog.json')).objects;
  stars = validateSkyStars(await read('../sky-stars.json')).stars;
  figures = validateConstellations(await read('../sky-constellations.json'), stars).figures;
});
afterEach(() => {
  globalThis.Astronomy = engine;
});

// Greenwich, 2026-12-22 21:00Z (98%-lit Moon high in Taurus); Sydney, 2026-12-05 11:30Z.
const N1 = at('2026-12-22T21:00:00Z');
const S2 = at('2026-12-05T11:30:00Z');
const OFF = bortleFilterState({});
const bortle = (bortleClass) => bortleFilterState({ bortleEnabled: true, bortleClass });
const PALETTE = { bg: '#0b1020', surface: '#121a2e', text: '#e8ecf5', muted: '#9aa5bd', accent: '#7cc4ff', moon: '#f4e3a1', line: '#9aa5bd', ring: '#3a4664' };
const azimuthGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

function chartAt(selected, location = SITES.greenwich, filter = OFF) {
  const observer = createObserver(location);
  const entries = skySnapshot({ observer, selected, rangeStart: selected, rangeEnd: new Date(selected.getTime() + 12 * HOUR_MS), catalog });
  const starPositions = skyMapStarPositions(stars, selected, observer);
  return { observer, entries, starPositions, model: buildSkyMap({ entries, stars, starPositions, figures, bortleFilter: filter }) };
}

function recordingEngine() {
  const calls = [];
  globalThis.Astronomy = new Proxy(engine, {
    get(target, name) {
      const value = target[name];
      if (typeof value !== 'function' || !['DefineStar', 'Equator', 'Horizon', 'SearchRiseSet', 'SearchHourAngle'].includes(name)) return value;
      return (...args) => {
        calls.push({ name, args });
        return value.apply(target, args);
      };
    },
  });
  return calls;
}

// ---------------------------------------------------------------- background-star positions

test('a background star’s position is the engine’s own result for its J2000 coordinates', () => {
  const observer = createObserver(SITES.greenwich);
  const star = stars.find((s) => s.catalogId === null && s.distanceLightYears !== null);
  const [position] = skyMapStarPositions([star], N1, observer);
  engine.DefineStar('Star2', star.raHours, star.decDeg, star.distanceLightYears);
  const eq = engine.Equator('Star2', N1, observer, true, true);
  const hor = engine.Horizon(N1, observer, eq.ra, eq.dec, 'normal');
  assert.deepEqual(position, { hip: star.hip, azimuth: hor.azimuth, altitude: hor.altitude });
});

test('a star with no known distance uses the documented 1000 ly fallback', () => {
  const star = stars.find((s) => s.distanceLightYears === null);
  assert.ok(star, 'the data has at least one star without a distance');
  const calls = recordingEngine();
  skyMapStarPositions([star], N1, createObserver(SITES.greenwich));
  globalThis.Astronomy = engine;
  assert.equal(calls.find((c) => c.name === 'DefineStar').args[3], 1000);
});

test('30 stars are calculated one at a time in the one documented slot, each before the next is defined', () => {
  const sample = stars.slice(100, 130);
  const calls = recordingEngine();
  const results = skyMapStarPositions(sample, at('2026-12-22T21:13:00Z'), createObserver(SITES.greenwich));
  globalThis.Astronomy = engine;
  const defined = calls.filter((c) => c.name === 'DefineStar');
  assert.equal(defined.length, sample.length);
  assert.ok(defined.every((c) => c.args[0] === STAR_SLOT));
  assert.deepEqual(defined.map((c) => [c.args[1], c.args[2]]), sample.map((s) => [s.raHours, s.decDeg]));
  // Strict pattern: DefineStar, Equator(slot), Horizon for each star, nothing interleaved.
  assert.deepEqual(calls.map((c) => c.name), sample.flatMap(() => ['DefineStar', 'Equator', 'Horizon']));
  for (let i = 0; i < sample.length; i += 1) assert.equal(calls[i * 3 + 1].args[0], STAR_SLOT);
  assert.deepEqual(results.map((r) => r.hip), sample.map((s) => s.hip));
  assert.equal(JSON.stringify(results).includes(STAR_SLOT), false, 'results carry Hipparcos numbers, never the slot');
});

test('the whole data set in one call equals each star calculated alone (no star sees another’s slot)', () => {
  const observer = createObserver(SITES.sydney);
  const all = skyMapStarPositions(stars, S2, observer);
  for (const index of [0, 7, 99, 250, stars.length - 1]) {
    assert.deepEqual(all[index], skyMapStarPositions([stars[index]], S2, observer)[0]);
  }
});

test('only validated stars, a real instant, and a real observer are accepted', () => {
  const observer = createObserver(SITES.greenwich);
  assert.throws(() => skyMapStarPositions([{ ...stars[0] }], N1, observer), TypeError);
  assert.throws(() => skyMapStarPositions(stars.slice(0, 1), new Date(NaN), observer));
  assert.throws(() => skyMapStarPositions(stars.slice(0, 1), N1, { latitude: 1 }));
  assert.deepEqual(skyMapStarPositions([], N1, observer), []);
});

// ---------------------------------------------------------------- independent reference

test('the Stellarium reference covers named and background stars in both hemispheres', () => {
  assert.equal(reference.toleranceDegrees, 0.5);
  for (const fixture of ['N1', 'S2']) {
    const rows = reference.comparisons.filter((c) => c.fixture === fixture);
    assert.ok(rows.filter((c) => c.linkedCatalogId === null).length >= 10, `${fixture} background stars`);
    assert.ok(rows.filter((c) => c.linkedCatalogId !== null).length >= 5, `${fixture} named stars`);
  }
  assert.ok(reference.comparisons.some((c) => c.observer.latitude > 0) && reference.comparisons.some((c) => c.observer.latitude < 0));
  for (const c of reference.comparisons) {
    assert.equal(c.stellariumInstant, c.instant);
    assert.equal(c.stellariumResolvedAs, `HIP ${c.hip}`, 'Stellarium found the same Hipparcos star');
    assert.ok(c.stellarium.altitude > 25);
    assert.ok(stars.some((s) => s.hip === c.hip));
  }
});

for (const c of reference.comparisons) {
  test(`${c.fixture} HIP ${c.hip} (${c.stellariumName}) matches Stellarium within ${reference.toleranceDegrees}°`, () => {
    const star = stars.find((s) => s.hip === c.hip);
    const [position] = skyMapStarPositions([star], new Date(c.instant), createObserver(c.observer));
    assert.ok(azimuthGap(position.azimuth, c.stellarium.azimuth) <= reference.toleranceDegrees, `azimuth off by ${azimuthGap(position.azimuth, c.stellarium.azimuth)}°`);
    assert.ok(Math.abs(position.altitude - c.stellarium.altitude) <= reference.toleranceDegrees);
    assert.ok(Math.abs(position.azimuth - c.astronomyEngine.azimuth) < 1e-9, 'the recorded engine value is still produced');
    assert.ok(Math.abs(position.altitude - c.astronomyEngine.altitude) < 1e-9);
  });
}

// ---------------------------------------------------------------- the chart model

test('background stars are drawn where their positions project; each P5 named star once, at its P5 position', () => {
  const { entries, starPositions, model } = chartAt(N1);
  const byHip = new Map(starPositions.map((p) => [p.hip, p]));
  for (const s of model.backgroundStars) {
    const p = projectHorizontal(byHip.get(s.hip).azimuth, byHip.get(s.hip).altitude);
    assert.equal(s.x, p.x);
    assert.equal(s.y, p.y);
  }
  const linkedHips = new Set(stars.filter((s) => s.catalogId !== null).map((s) => s.hip));
  assert.equal(model.backgroundStars.some((s) => linkedHips.has(s.hip)), false, 'a named star is not also a background dot');
  const upNamed = entries.filter((e) => e.catalogType === 'star' && e.altitude > 0);
  assert.deepEqual(model.namedStars.map((s) => s.id).sort(), upNamed.map((e) => e.id).sort());
  for (const s of model.namedStars) {
    const entry = findSkyEntry(entries, s.id);
    const p = projectHorizontal(entry.azimuth, entry.altitude);
    assert.equal(s.x, p.x);
    assert.equal(s.y, p.y);
  }
  assert.equal(model.backgroundStars.length + model.namedStars.length, starPositions.filter((p) => p.altitude > 0).length);
});

test('the Moon and planets are exactly the P2/P3 positions for the same observer and instant', () => {
  const { observer, model } = chartAt(N1);
  assert.ok(model.bodies.some((b) => b.isMoon), 'the Moon is up at N1');
  for (const body of OBSERVABLE_BODIES) {
    const position = bodyPosition(body, N1, observer);
    const drawn = model.bodies.find((b) => b.name === body);
    if (position.altitude <= 0) {
      assert.equal(drawn, undefined, `${body} is below the horizon`);
      continue;
    }
    const p = projectHorizontal(position.azimuth, position.altitude);
    assert.equal(drawn.x, p.x, body);
    assert.equal(drawn.y, p.y, body);
    assert.equal(drawn.isMoon, body === 'Moon');
  }
});

test('the chart is for the exact selected instant: the same instant gives the same chart, a minute later moves it', () => {
  const a = chartAt(N1).model;
  const b = chartAt(new Date(N1.getTime())).model;
  assert.deepEqual(a, b);
  const later = chartAt(new Date(N1.getTime() + 60_000)).model;
  const moved = later.backgroundStars.filter((s) => {
    const before = a.backgroundStars.find((o) => o.hip === s.hip);
    return before && Math.hypot(before.x - s.x, before.y - s.y) > 0.05;
  });
  assert.ok(moved.length > 50, 'stars move as the time is scrubbed');
  const sub = chartAt(new Date(N1.getTime() + 500)).model;
  assert.notDeepEqual(sub.backgroundStars.map((s) => s.x), a.backgroundStars.map((s) => s.x), 'a half-second difference is not rounded away');
});

test('north and south: Polaris near the top for Greenwich, Canopus up and Polaris absent for Sydney', () => {
  const north = chartAt(N1).model;
  const polaris = north.namedStars.find((s) => s.id === 'polaris');
  assert.ok(polaris && polaris.y < CHART_GEOMETRY.cy && Math.abs(polaris.x - CHART_GEOMETRY.cx) < 5);
  assert.equal(north.namedStars.some((s) => s.id === 'canopus'), false);
  const south = chartAt(S2, SITES.sydney).model;
  assert.ok(south.namedStars.some((s) => s.id === 'canopus'));
  assert.equal(south.namedStars.some((s) => s.id === 'polaris'), false);
  assert.ok(south.lines.length > 20 && north.lines.length > 20);
  // The southern sky is not the northern sky turned round.
  assert.notDeepEqual(new Set(north.figureLabels.map((f) => f.abbr)), new Set(south.figureLabels.map((f) => f.abbr)));
});

test('a zone-only change gives the same chart; a location change gives a different one', () => {
  const london = chartAt(N1, SITES.greenwich).model;
  const tokyoZone = chartAt(N1, { ...SITES.greenwich, timeZone: 'Asia/Tokyo' }).model;
  assert.deepEqual(tokyoZone, london, 'the zone changes only the labels and file name, never the sky');
  assert.notEqual(
    exportBaseName(zonedParts(N1, 'Europe/London')),
    exportBaseName(zonedParts(N1, 'Asia/Tokyo')),
  );
  const toronto = chartAt(N1, SITES.toronto).model;
  assert.notDeepEqual(toronto.backgroundStars.map((s) => s.hip), london.backgroundStars.map((s) => s.hip));
});

test('a stick-figure segment is drawn only when both of its stars are above the horizon', () => {
  const { entries, starPositions, model } = chartAt(N1);
  const named = new Map(entries.filter((e) => e.catalogType === 'star').map((e) => [e.id, e]));
  const altitudeOf = new Map(stars.map((s, i) => [s.hip, s.catalogId !== null ? named.get(s.catalogId).altitude : starPositions[i].altitude]));
  let expected = 0;
  let partial = 0;
  for (const figure of figures) {
    let up = 0;
    let all = 0;
    for (const line of figure.lines) {
      for (let i = 1; i < line.length; i += 1) {
        all += 1;
        if (altitudeOf.get(line[i - 1]) > 0 && altitudeOf.get(line[i]) > 0) up += 1;
      }
    }
    expected += up;
    if (up > 0 && up < all) partial += 1;
    assert.equal(model.lines.filter((l) => l.abbr === figure.abbr).length, up, figure.abbr);
  }
  assert.equal(model.lines.length, expected);
  assert.ok(partial > 0, 'this sky has at least one figure partly below the horizon');
  for (const l of model.lines) {
    for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) {
      assert.ok(Math.hypot(x - CHART_GEOMETRY.cx, y - CHART_GEOMETRY.cy) <= CHART_GEOMETRY.radius + 1e-9);
    }
  }
});

test('partial figures, synthetic: [up, down, up] draws nothing; [up, up, down] draws one segment', () => {
  const fake = [1, 2, 3].map((hip) => ({ hip, mag: 2, catalogId: null }));
  const positions = [{ hip: 1, azimuth: 10, altitude: 20 }, { hip: 2, azimuth: 20, altitude: -5 }, { hip: 3, azimuth: 30, altitude: 25 }];
  const lines = (order) => buildSkyMap({ entries: [], stars: fake, starPositions: positions, figures: [{ abbr: 'Tst', name: 'Test', lines: [order] }], bortleFilter: OFF }).lines;
  assert.deepEqual(lines([1, 2, 3]), []);
  assert.equal(lines([1, 3, 2]).length, 1);
  const model = buildSkyMap({ entries: [], stars: fake, starPositions: positions, figures: [{ abbr: 'Tst', name: 'Test', lines: [[1, 2]] }], bortleFilter: OFF });
  assert.deepEqual(model.figureLabels, [], 'a figure with nothing drawn has no label');
  assert.throws(() => buildSkyMap({ entries: [], stars: fake, starPositions: positions.slice(1), figures: [], bortleFilter: OFF }), TypeError);
});

test('the Sun is never drawn, labelled, or listed, at any hour', () => {
  for (let hour = 0; hour < 24; hour += 3) {
    const selected = new Date(N1.getTime() + hour * HOUR_MS);
    const { model } = chartAt(selected);
    assert.ok(model.bodies.every((b) => OBSERVABLE_BODIES.includes(b.name)));
    const svg = chartSvg(model, PALETTE, { title: 'Sky map', description: 'Test' });
    assert.equal(/\bSun\b/.test(svg), false, `hour ${hour}`);
    assert.equal(/\bSun\b/.test(JSON.stringify(model.namedStars.map((s) => s.name))), false);
  }
});

// ---------------------------------------------------------------- Bortle

const entry = (props) => ({ kind: 'fixed', azimuth: 120, altitude: 40, moon: { applies: false }, ...props });

test('Bortle classes 1–9: a star exactly at the naked-eye limit is drawn normally; 0.01 fainter is faded', () => {
  for (const bortleClass of BORTLE_CLASSES) {
    const { nakedEye } = bortleLimits(bortleClass);
    const fake = [{ hip: 1, mag: nakedEye, catalogId: null }, { hip: 2, mag: Math.round((nakedEye + 0.01) * 100) / 100, catalogId: null }];
    const positions = [{ hip: 1, azimuth: 10, altitude: 30 }, { hip: 2, azimuth: 40, altitude: 30 }];
    const model = buildSkyMap({ entries: [], stars: fake, starPositions: positions, figures: [], bortleFilter: bortle(bortleClass) });
    assert.deepEqual(model.backgroundStars.map((s) => s.faint), [false, true], `class ${bortleClass}`);
    assert.equal(model.backgroundStars.length, 2, 'faded stars stay on the chart');
    assert.equal(model.bortleClass, bortleClass);
    assert.match(legendItems(model).at(-1).text, new RegExp(`Bortle ${bortleClass} sky \\(an estimate\\)`));
  }
});

test('with the filter off (or on without a class) nothing is faded or hidden', () => {
  for (const filter of [OFF, bortleFilterState({ bortleEnabled: true })]) {
    const { model } = chartAt(N1, SITES.greenwich, filter);
    assert.equal(model.backgroundStars.some((s) => s.faint), false);
    assert.deepEqual(model.hidden, { namedStars: 0, deepSky: 0 });
    assert.equal(model.bortleActive, false);
    assert.equal(legendItems(model).some((i) => i.symbol === 'faint'), false);
  }
});

test('named stars and deep-sky objects follow the P5 rule: naked-eye or telescope limit, the limit itself passes', () => {
  const filter = bortle(5); // naked eye 5.8, telescope 10.3
  const entries = [
    entry({ id: 'eye-ok', name: 'A', catalogType: 'star', magnitude: 5.8, nakedEye: true, telescope: false }),
    entry({ id: 'eye-no', name: 'B', catalogType: 'star', magnitude: 5.81, nakedEye: true, telescope: false }),
    entry({ id: 'scope-ok', name: 'C (M1)', catalogType: 'nebula', magnitude: 10.3, nakedEye: false, telescope: true }),
    entry({ id: 'scope-no', name: 'D (M2)', catalogType: 'cluster', magnitude: 10.31, nakedEye: false, telescope: true }),
    entry({ id: 'unknown', name: 'E (M3)', catalogType: 'galaxy', magnitude: null, nakedEye: false, telescope: true }),
    entry({ id: 'washed', name: 'F (M4)', catalogType: 'cluster', magnitude: 6, nakedEye: true, telescope: true, moon: { applies: true } }),
  ];
  const model = buildSkyMap({ entries, stars: [], starPositions: [], figures: [], bortleFilter: filter });
  assert.deepEqual(model.namedStars.map((s) => s.id), ['eye-ok']);
  assert.deepEqual(model.deepSky.map((d) => d.id), ['scope-ok', 'unknown', 'washed'], 'an unknown magnitude is kept, not judged');
  assert.deepEqual(model.hidden, { namedStars: 1, deepSky: 1 });
  assert.deepEqual(model.deepSky.map((d) => d.washedOut), [false, false, true]);
  assert.deepEqual(model.deepSky.map((d) => d.label), ['M1', 'M3', 'M4']);
});

test('the Moon and planets are never hidden or faded, even in a Bortle 9 sky', () => {
  const { model } = chartAt(N1, SITES.greenwich, bortle(9));
  const { model: plain } = chartAt(N1);
  assert.deepEqual(model.bodies.map((b) => b.name), plain.bodies.map((b) => b.name));
  assert.ok(model.bodies.some((b) => b.name === 'Neptune' || b.name === 'Uranus'), 'a planet fainter than the class 9 limit is still drawn');
  assert.ok(model.backgroundStars.some((s) => s.faint));
});

// ---------------------------------------------------------------- labels

test('labels never overlap, stay inside the chart, and the four directions always appear', () => {
  for (const [selected, site] of [[N1, SITES.greenwich], [S2, SITES.sydney]]) {
    const { model } = chartAt(selected, site);
    const labels = placeLabels(model);
    assert.deepEqual(labels.filter((l) => l.kind === 'cardinal').map((l) => l.text), ['N', 'E', 'S', 'W']);
    for (const [i, a] of labels.entries()) {
      assert.ok(a.box.x1 >= 0 && a.box.x2 <= CHART_SIZE && a.box.y1 >= 0 && a.box.y2 <= CHART_SIZE, a.text);
      for (const b of labels.slice(i + 1)) {
        assert.ok(!(a.box.x1 < b.box.x2 && b.box.x1 < a.box.x2 && a.box.y1 < b.box.y2 && b.box.y1 < a.box.y2), `${a.text} overlaps ${b.text}`);
      }
    }
    assert.ok(labels.some((l) => l.kind === 'body'), 'at least one Moon or planet label');
    assert.ok(labels.some((l) => l.kind === 'constellation'));
  }
  const labels = placeLabels(chartAt(N1).model);
  const east = labels.find((l) => l.text === 'E');
  const west = labels.find((l) => l.text === 'W');
  assert.ok(east.x < west.x, 'E is drawn on the left');
});

test('short labels: “Orion Nebula (M42)” is M42; other names are unchanged', () => {
  assert.equal(shortLabel('Orion Nebula (M42)'), 'M42');
  assert.equal(shortLabel('Double Cluster (NGC 869)'), 'NGC 869');
  assert.equal(shortLabel('Sirius'), 'Sirius');
});

// ---------------------------------------------------------------- SVG

// A small XML well-formedness check: balanced tags, one root, quoted unique attributes, and
// only the five predefined entities. (The browser harness also parses it with DOMParser.)
function assertWellFormed(text) {
  const body = text.replace(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n/, '');
  const stack = [];
  let roots = 0;
  for (const token of body.match(/<[^>]*>|[^<]+/g)) {
    if (token.startsWith('<')) {
      const close = /^<\/([A-Za-z][\w:-]*)>$/.exec(token);
      if (close) {
        assert.equal(stack.pop(), close[1], `closing ${close[1]}`);
        continue;
      }
      const open = /^<([A-Za-z][\w:-]*)((?:\s+[A-Za-z][\w:-]*="[^"<]*")*)\s*(\/?)>$/.exec(token);
      assert.ok(open, `malformed tag ${token.slice(0, 80)}`);
      const names = [...open[2].matchAll(/([A-Za-z][\w:-]*)="/g)].map((m) => m[1]);
      assert.equal(new Set(names).size, names.length, `duplicate attribute in ${token.slice(0, 80)}`);
      assert.equal(/&(?!(?:amp|lt|gt|quot|apos);)/.test(open[2]), false, 'a bare & in an attribute');
      if (stack.length === 0) roots += 1;
      if (open[3] !== '/') stack.push(open[1]);
    } else {
      assert.equal(/&(?!(?:amp|lt|gt|quot|apos);)/.test(token), false, `a bare & in text: ${token.slice(0, 80)}`);
      if (stack.length === 0) assert.equal(token.trim(), '', 'text outside the root');
    }
  }
  assert.deepEqual(stack, []);
  assert.equal(roots, 1);
}

const META = {
  title: 'Night sky from Eye on the Sky',
  timeText: 'Tue, Dec 22, 2026, 9:00 PM GMT (Europe/London)',
  note: EXPORT_NOTE,
  attribution: EXPORT_ATTRIBUTION,
};

test('the on-screen SVG is well formed, finite, named for assistive technology, and self-contained', () => {
  for (const [selected, site] of [[N1, SITES.greenwich], [S2, SITES.sydney]]) {
    const svg = chartSvg(chartAt(selected, site, bortle(6)).model, PALETTE, { title: 'Sky map <test> & "quotes"', description: 'Stars & planets' });
    assertWellFormed(svg);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1000 1000" role="img" aria-labelledby="sky-map-svg-title sky-map-svg-desc"/);
    assert.ok(svg.includes('<title id="sky-map-svg-title">Sky map &lt;test&gt; &amp; &quot;quotes&quot;</title>'));
    assert.equal(/NaN|Infinity|undefined|null/.test(svg), false);
    assert.equal(/href|<image|url\(|@import|<script|<foreignObject/i.test(svg), false, 'no external or active content');
  }
});

test('a non-finite coordinate stops drawing instead of producing a broken picture', () => {
  const { model } = chartAt(N1);
  const broken = { ...model, backgroundStars: [{ ...model.backgroundStars[0], x: NaN }] };
  assert.throws(() => chartSvg(broken, PALETTE, { title: 't', description: 'd' }), RangeError);
});

test('the exported SVG holds the title, time and zone, chart, legend, note, and attribution, and no coordinates', () => {
  const { model } = chartAt(N1, SITES.greenwich, bortle(7));
  const svg = exportSvg(model, PALETTE, META);
  assertWellFormed(svg);
  assert.match(svg, new RegExp(`width="${EXPORT_SIZE.width}" height="${EXPORT_SIZE.height}" viewBox="0 0 ${EXPORT_SIZE.width} ${EXPORT_SIZE.height}"`));
  assert.ok(svg.includes('Night sky from Eye on the Sky'));
  assert.ok(svg.includes('Tue, Dec 22, 2026, 9:00 PM GMT (Europe/London)'));
  for (const item of legendItems(model)) assert.ok(svg.includes(escapeXml(item.text)), item.text);
  assert.ok(svg.includes('Bortle 7'));
  assert.ok(svg.includes(escapeXml(EXPORT_NOTE)));
  for (const line of EXPORT_ATTRIBUTION) assert.ok(svg.includes(escapeXml(line)), line);
  assert.match(EXPORT_ATTRIBUTION.join(' '), /HYG.*CC BY-SA 4\.0.*Stellarium.*CC BY-SA 4\.0.*creativecommons\.org\/licenses\/by-sa\/4\.0/);
  for (const secret of ['51.4779', '51.48', '-0.0015', 'latitude', 'longitude']) assert.equal(svg.includes(secret), false, secret);
  assert.equal(/NaN|Infinity|undefined|href|<image|url\(|<script/.test(svg), false);
  assert.equal(/\bSun\b/.test(svg), false);
});

test('export file names use the date and time in the observing zone', () => {
  assert.equal(exportBaseName(zonedParts(N1, 'Europe/London')), 'eye-on-the-sky-sky-map_2026-12-22_2100');
  assert.equal(exportBaseName(zonedParts(N1, 'Australia/Sydney')), 'eye-on-the-sky-sky-map_2026-12-23_0800');
  assert.equal(exportBaseName(zonedParts(N1, 'America/Toronto')), 'eye-on-the-sky-sky-map_2026-12-22_1600');
  assert.equal(exportBaseName({ year: 2027, month: 1, day: 5, hour: 7, minute: 5 }), 'eye-on-the-sky-sky-map_2027-01-05_0705');
  assert.match(exportBaseName(zonedParts(at('2027-03-14T07:30:00Z'), 'America/Toronto')), /_2027-03-14_0330$/, 'after the DST change');
});

test('the chart’s time label is the date and time in the observing zone', () => {
  assert.equal(formatDateTimeInZone(N1, 'Europe/London', 'en-US'), 'Tue, Dec 22, 2026, 9:00 PM GMT');
  const sydney = formatDateTimeInZone(N1, 'Australia/Sydney', 'en-US');
  assert.match(sydney, /^Wed, Dec 23, 2026, 8:00 AM (GMT\+11|AEDT)$/);
});

test('summary lines give plain directions and say when the Moon may wash an object out', () => {
  assert.equal(summaryLine('Jupiter', { azimuth: 225, altitude: 30.4 }), 'Jupiter: 30° up, toward the south-west');
  assert.equal(summaryLine('M45', { azimuth: 100, altitude: 5 }, true), 'M45: Low, 5° up, toward the east (the Moon may wash it out)');
});
