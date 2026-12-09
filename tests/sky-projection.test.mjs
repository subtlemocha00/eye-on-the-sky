// P8: the Sky Map projection (docs/ASTRONOMY_CONTRACT.md §17). Zenith-centred azimuthal
// equidistant, North up, East on the LEFT (as seen when looking up; owner decision).
// The oracle below is independent of the module: it builds the 3-D unit vector for a
// direction, takes the zenith distance from the dot product with "up", and the chart direction
// from the normalised horizontal component, so it shares no formula with projectHorizontal.

import test from 'node:test';
import assert from 'node:assert/strict';
import { CHART_GEOMETRY, MARKER_SIZES, cardinalPoints, markerRadius, projectHorizontal } from '../js/sky-projection.js';

const G = CHART_GEOMETRY;
const RAD = Math.PI / 180;
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// East-North-Up unit vector for (azimuth from North toward East, altitude).
function enu(azimuth, altitude) {
  const h = Math.cos(altitude * RAD);
  return { e: h * Math.sin(azimuth * RAD), n: h * Math.cos(azimuth * RAD), u: Math.sin(altitude * RAD) };
}

// Looking up at the sky with North at the top of the chart, East appears on the left, so the
// chart's +x (right) is West (−East) and its +y (down, SVG) is South (−North).
function oracle(azimuth, altitude, { cx, cy, radius } = G) {
  const v = enu(azimuth, altitude);
  const zenithDistance = Math.acos(Math.min(1, Math.max(-1, v.u))) / RAD;
  const length = Math.hypot(v.e, v.n);
  if (length < 1e-12) return { x: cx, y: cy };
  const scale = (radius * zenithDistance) / 90;
  return { x: cx + scale * (-v.e / length), y: cy + scale * (-v.n / length) };
}

test('fixed landmarks: zenith centre, horizon circle, North top, East left, South bottom, West right', () => {
  const zenith = projectHorizontal(123, 90);
  assert.ok(close(zenith.x, G.cx) && close(zenith.y, G.cy) && close(zenith.r, 0));
  const points = { N: [0, G.cx, G.cy - G.radius], E: [90, G.cx - G.radius, G.cy], S: [180, G.cx, G.cy + G.radius], W: [270, G.cx + G.radius, G.cy] };
  for (const [label, [azimuth, x, y]] of Object.entries(points)) {
    const p = projectHorizontal(azimuth, 0);
    assert.ok(close(p.x, x) && close(p.y, y), `${label} at (${p.x}, ${p.y})`);
    assert.ok(close(p.r, G.radius));
  }
  // Half way up in the north-east: half the radius out, up and to the left.
  const ne = projectHorizontal(45, 45);
  assert.ok(close(ne.r, G.radius / 2));
  assert.ok(ne.x < G.cx && ne.y < G.cy);
  assert.ok(close(ne.x, G.cx - (G.radius / 2) * Math.SQRT1_2) && close(ne.y, G.cy - (G.radius / 2) * Math.SQRT1_2));
});

test('every direction on a 5° grid matches the independent vector oracle', () => {
  let checked = 0;
  for (let azimuth = 0; azimuth < 360; azimuth += 5) {
    for (let altitude = 0; altitude <= 90; altitude += 5) {
      const p = projectHorizontal(azimuth, altitude);
      const o = oracle(azimuth, altitude);
      assert.ok(close(p.x, o.x, 1e-6) && close(p.y, o.y, 1e-6), `az ${azimuth} alt ${altitude}: (${p.x}, ${p.y}) vs (${o.x}, ${o.y})`);
      checked += 1;
    }
  }
  assert.equal(checked, 72 * 19);
});

test('the scale is equidistant: distance from the centre grows linearly with zenith distance', () => {
  for (const altitude of [0, 10, 30, 45, 60, 89.5]) {
    const p = projectHorizontal(200, altitude);
    assert.ok(close(Math.hypot(p.x - G.cx, p.y - G.cy), (G.radius * (90 - altitude)) / 90, 1e-9));
  }
});

test('azimuth wraps: 0° and 360°, −90° and 270° land on the same point', () => {
  const pairs = [[0, 360], [-90, 270], [450, 90]];
  for (const [a, b] of pairs) {
    const p = projectHorizontal(a, 20);
    const q = projectHorizontal(b, 20);
    assert.ok(close(p.x, q.x, 1e-9) && close(p.y, q.y, 1e-9));
  }
});

test('the projection follows the geometry it is given', () => {
  const geometry = { cx: 100, cy: 200, radius: 50 };
  const p = projectHorizontal(90, 0, geometry);
  assert.ok(close(p.x, 50) && close(p.y, 200));
  const o = oracle(300, 33, geometry);
  const q = projectHorizontal(300, 33, geometry);
  assert.ok(close(q.x, o.x, 1e-9) && close(q.y, o.y, 1e-9));
});

test('below the horizon, beyond the zenith, non-numbers, and non-finite values are never drawn', () => {
  for (const [azimuth, altitude] of [[10, -0.001], [10, -45], [10, 90.0001], [NaN, 10], [10, NaN], [Infinity, 10], [10, -Infinity], ['10', 10], [10, '10'], [null, 10], [10, undefined]]) {
    assert.equal(projectHorizontal(azimuth, altitude), null, `${String(azimuth)}, ${String(altitude)}`);
  }
  assert.notEqual(projectHorizontal(10, 0), null, 'exactly on the horizon is on the circle');
});

test('the direction letters sit on the horizon circle in the documented places', () => {
  const points = cardinalPoints();
  assert.deepEqual(points.map((p) => p.label), ['N', 'E', 'S', 'W']);
  const east = points.find((p) => p.label === 'E');
  const west = points.find((p) => p.label === 'W');
  assert.ok(east.x < G.cx && west.x > G.cx, 'East is on the left, West on the right');
  for (const p of points) assert.ok(close(Math.hypot(p.x - G.cx, p.y - G.cy), G.radius));
});

test('dot sizes: brighter is bigger, linear between −1.5 and 5.5, clamped outside, smallest for unknown', () => {
  assert.equal(markerRadius(MARKER_SIZES.brightMag), MARKER_SIZES.maxRadius);
  assert.equal(markerRadius(MARKER_SIZES.faintMag), MARKER_SIZES.minRadius);
  assert.equal(markerRadius(-4.6), MARKER_SIZES.maxRadius, 'brighter than the bright end is clamped');
  assert.equal(markerRadius(9), MARKER_SIZES.minRadius, 'fainter than the faint end is clamped');
  assert.ok(close(markerRadius(2), (MARKER_SIZES.maxRadius + MARKER_SIZES.minRadius) / 2), 'the midpoint magnitude gets the midpoint size');
  for (let mag = -1.5; mag < 5.5; mag += 0.5) assert.ok(markerRadius(mag) > markerRadius(mag + 0.5));
  for (const bad of [NaN, Infinity, null, undefined, '1']) assert.equal(markerRadius(bad), MARKER_SIZES.minRadius);
});
