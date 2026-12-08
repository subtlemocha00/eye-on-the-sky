import test from 'node:test';
import assert from 'node:assert/strict';
import {
  altitudeDelta,
  azimuthDelta,
  compassPoint,
  directionCue,
  formatAzimuth,
  formatDegrees,
  formatRawPosition,
  formatSignedDegrees,
  pointingClipboardText,
  pointingGuidance,
} from '../js/pointing.js';

const north = { mode: 'north' };
const target = (azimuth, altitude, name = 'Saturn') => ({ name, azimuth, altitude });
const objectRef = (azimuth, altitude, name = 'Jupiter') => ({ mode: 'object', name, azimuth, altitude });

// ------------------------------------------------------------- delta-AZ / delta-ALT

test('delta-AZ wraps the short way round: 350° to 10° is +20°, 10° to 350° is −20°', () => {
  assert.equal(azimuthDelta(350, 10), 20);
  assert.equal(azimuthDelta(10, 350), -20);
  assert.equal(azimuthDelta(358, 4), 6);
  assert.equal(azimuthDelta(4, 358), -6);
});

test('delta-AZ is positive toward East (increasing azimuth) and negative toward West', () => {
  assert.equal(azimuthDelta(90, 135), 45);
  assert.equal(azimuthDelta(135, 90), -45);
  assert.equal(azimuthDelta(0, 90), 90);
  assert.equal(azimuthDelta(0, 270), -90);
  assert.equal(azimuthDelta(270, 0), 90);
  assert.equal(azimuthDelta(180, 90), -90);
});

test('delta-AZ is zero for the same direction and stays inside [−180, 180)', () => {
  assert.equal(azimuthDelta(123.4, 123.4), 0);
  for (let reference = 0; reference < 360; reference += 7.5) {
    for (let to = 0; to < 360; to += 7.5) {
      const delta = azimuthDelta(reference, to);
      assert.ok(delta >= -180 && delta < 180, `${reference}→${to} gave ${delta}`);
      // Applying the turn lands on the target.
      const landed = (((reference + delta) % 360) + 360) % 360;
      assert.ok(Math.abs(landed - to) < 1e-9, `${reference}+${delta} → ${landed}, not ${to}`);
    }
  }
});

test('an exact half turn resolves to −180° (toward West); a hair either side keeps its sign', () => {
  assert.equal(azimuthDelta(0, 180), -180);
  assert.equal(azimuthDelta(90, 270), -180);
  assert.equal(azimuthDelta(270, 90), -180);
  assert.ok(Math.abs(azimuthDelta(0, 179.9) - 179.9) < 1e-9);
  assert.ok(Math.abs(azimuthDelta(0, 180.1) - -179.9) < 1e-9);
});

test('delta-ALT is the plain altitude difference: positive raises, negative lowers', () => {
  assert.equal(altitudeDelta(20, 50), 30);
  assert.equal(altitudeDelta(50, 20), -30);
  assert.equal(altitudeDelta(40, 40), 0);
});

test('pointing arithmetic rejects values outside the coordinate ranges', () => {
  for (const bad of [-1, 360, 400, Number.NaN, Infinity, '10', null]) {
    assert.throws(() => azimuthDelta(bad, 10), RangeError);
    assert.throws(() => azimuthDelta(10, bad), RangeError);
  }
  for (const bad of [-91, 91, Number.NaN, undefined]) {
    assert.throws(() => altitudeDelta(bad, 10), RangeError);
  }
});

// ------------------------------------------------------------- True North instructions

test('True North instructions cover every quadrant and the cardinal points', () => {
  const base = (azimuth) => pointingGuidance({ reference: north, target: target(azimuth, 42) }).base;
  assert.equal(base(0), 'Keep the base facing North.');
  assert.equal(base(45), 'From North, rotate the base 45° toward East.');
  assert.equal(base(78), 'From North, rotate the base 78° toward East.');
  assert.equal(base(90), 'From North, rotate the base 90° toward East.');
  assert.equal(base(135), 'From North, rotate the base 135° toward East.');
  assert.equal(base(180), 'From North, rotate the base 180° to face South (either way round).');
  assert.equal(base(225), 'From North, rotate the base 135° toward West.');
  assert.equal(base(270), 'From North, rotate the base 90° toward West.');
  assert.equal(base(315), 'From North, rotate the base 45° toward West.');
});

test('True North wording at the wrap boundaries rounds to the nearest whole degree', () => {
  const base = (azimuth) => pointingGuidance({ reference: north, target: target(azimuth, 30) }).base;
  assert.equal(base(359.6), 'Keep the base facing North.');
  assert.equal(base(359.4), 'From North, rotate the base 1° toward West.');
  assert.equal(base(0.4), 'Keep the base facing North.');
  assert.equal(base(0.6), 'From North, rotate the base 1° toward East.');
  assert.equal(base(179.6), 'From North, rotate the base 180° to face South (either way round).');
  assert.equal(base(180.6), 'From North, rotate the base 179° toward West.');
});

test('True North gives the documented example and a signed turn (+ East, − West)', () => {
  const guidance = pointingGuidance({ reference: north, target: target(78, 42) });
  assert.equal(`${guidance.base} ${guidance.tube}`, 'From North, rotate the base 78° toward East. Set the tube 42° up.');
  assert.equal(guidance.mode, 'north');
  assert.equal(guidance.azimuthTurn, 78);
  assert.equal(pointingGuidance({ reference: north, target: target(300, 10) }).azimuthTurn, -60);
  assert.equal(pointingGuidance({ reference: north, target: target(180, 10) }).azimuthTurn, -180);
});

test('True North tube wording near the horizon and the zenith', () => {
  const tube = (altitude) => pointingGuidance({ reference: north, target: target(100, altitude) }).tube;
  assert.equal(tube(0.3), 'Set the tube just above level (less than 1° up).');
  assert.equal(tube(1), 'Set the tube 1° up.');
  assert.equal(tube(42.49), 'Set the tube 42° up.');
  assert.equal(tube(89.7), 'Set the tube straight up (90°).');
});

// ------------------------------------------------------------- object-reference instructions

test('object reference: the documented example, East and raise', () => {
  const guidance = pointingGuidance({ reference: objectRef(100, 30, 'Vega'), target: target(124, 38) });
  assert.equal(`${guidance.base} ${guidance.tube}`, 'From your Vega reference, rotate the base 24° toward East. Raise the tube 8°.');
  assert.equal(guidance.deltaAz, 24);
  assert.equal(guidance.deltaAlt, 8);
});

test('object reference: West and lower, including across North', () => {
  const across = pointingGuidance({ reference: objectRef(10, 50), target: target(350, 20) });
  assert.equal(across.deltaAz, -20);
  assert.equal(across.deltaAlt, -30);
  assert.equal(`${across.base} ${across.tube}`, 'From your Jupiter reference, rotate the base 20° toward West. Lower the tube 30°.');
  const forward = pointingGuidance({ reference: objectRef(350, 20), target: target(10, 50) });
  assert.equal(forward.deltaAz, 20);
  assert.equal(forward.base, 'From your Jupiter reference, rotate the base 20° toward East.');
});

test('object reference: no movement, sub-degree movement, and a half turn', () => {
  const still = pointingGuidance({ reference: objectRef(200, 40), target: target(200.3, 40.2) });
  assert.equal(still.base, 'From your Jupiter reference, leave the base where it is (less than 1° to turn).');
  assert.equal(still.tube, 'Leave the tube where it is (less than 1° to move).');
  const half = pointingGuidance({ reference: objectRef(10, 40), target: target(190, 40) });
  assert.equal(half.deltaAz, -180);
  assert.equal(half.base, 'From your Jupiter reference, rotate the base 180° (half a turn, either way round).');
});

test('rounding is display-only: the guidance keeps the full-precision deltas', () => {
  const guidance = pointingGuidance({ reference: objectRef(10.123456, 20.654321), target: target(33.987654, 61.111111) });
  assert.equal(guidance.deltaAz, azimuthDelta(10.123456, 33.987654));
  assert.equal(guidance.deltaAlt, 61.111111 - 20.654321);
  assert.equal(guidance.base, 'From your Jupiter reference, rotate the base 24° toward East.');
  assert.equal(guidance.tube, 'Raise the tube 40°.');
  assert.equal(formatSignedDegrees(guidance.deltaAz), '+23.9°');
  assert.equal(formatSignedDegrees(guidance.deltaAlt), '+40.5°');
});

test('the stored reference numbers are used exactly as given and never changed', () => {
  const reference = Object.freeze(objectRef(123.456, 45.678));
  const before = JSON.stringify(reference);
  pointingGuidance({ reference, target: target(10, 20) });
  pointingGuidance({ reference, target: target(300, 80) });
  assert.equal(JSON.stringify(reference), before);
});

test('no reference: no directions; below-horizon target: no directions', () => {
  assert.deepEqual(pointingGuidance({ reference: null, target: target(100, 30) }), { status: 'no-reference' });
  assert.deepEqual(pointingGuidance({ reference: north, target: target(100, -5) }), { status: 'below-horizon' });
  assert.deepEqual(pointingGuidance({ reference: north, target: target(100, 0) }), { status: 'below-horizon' });
  assert.deepEqual(pointingGuidance({ reference: objectRef(50, 30), target: target(100, -0.1) }), { status: 'below-horizon' });
  assert.throws(() => pointingGuidance({ reference: { mode: 'compass' }, target: target(100, 30) }), TypeError);
});

// ------------------------------------------------------------- formatting

test('display formatting: one decimal, true minus sign, no −0.0 or 360.0', () => {
  assert.equal(formatDegrees(40.06), '40.1°');
  assert.equal(formatDegrees(-12.34), '−12.3°');
  assert.equal(formatDegrees(-0.04), '0.0°');
  assert.equal(formatAzimuth(359.96), '0.0°');
  assert.equal(formatAzimuth(359.94), '359.9°');
  assert.equal(formatAzimuth(0), '0.0°');
  assert.equal(formatSignedDegrees(20), '+20.0°');
  assert.equal(formatSignedDegrees(-20), '−20.0°');
  assert.equal(formatSignedDegrees(0.04), '0.0°');
  assert.equal(formatSignedDegrees(-0.04), '0.0°');
  assert.equal(formatRawPosition({ azimuth: 7.25, altitude: 61.04 }), 'AZ 7.3° · ALT 61.0°');
});

test('compass points and direction cues', () => {
  assert.equal(compassPoint(0), 'north');
  assert.equal(compassPoint(22.4), 'north');
  assert.equal(compassPoint(22.6), 'north-east');
  assert.equal(compassPoint(90), 'east');
  assert.equal(compassPoint(180), 'south');
  assert.equal(compassPoint(270), 'west');
  assert.equal(compassPoint(359.9), 'north');
  assert.equal(directionCue({ azimuth: 131.6, altitude: 58.4 }), '58° up, toward the south-east');
  assert.equal(directionCue({ azimuth: 71.6, altitude: 2.8 }), 'Low, 3° up, toward the east');
  assert.equal(directionCue({ azimuth: 200, altitude: 0.2 }), 'Just above the horizon, toward the south');
  assert.equal(directionCue({ azimuth: 200, altitude: -3 }), 'Below the horizon, toward the south');
});

// ------------------------------------------------------------- copied text

test('copied True North text has both axes, the time, the reference, and the raw values', () => {
  const t = target(78.04, 42.26, 'Saturn');
  const guidance = pointingGuidance({ reference: north, target: t });
  const text = pointingClipboardText({ target: t, guidance, reference: north, timeText: 'Tue, 21:00 GMT', isPlan: false });
  assert.equal(text, [
    'Eye on the Sky — Saturn',
    'Now: Tue, 21:00 GMT',
    'Reference: True North',
    'From North, rotate the base 78° toward East. Set the tube 42° up.',
    'Base turn from North: +78.0° (+ is East, − is West)',
    'Target: AZ 78.0° · ALT 42.3°',
  ].join('\n'));
});

test('copied object-reference text is a labelled plan with signed deltas and both directions', () => {
  const reference = objectRef(10, 50);
  const t = target(350, 20, 'Saturn');
  const guidance = pointingGuidance({ reference, target: t });
  const text = pointingClipboardText({
    target: t, guidance, reference, timeText: 'Tue, 23:00 GMT', isPlan: true, referenceTimeText: 'Tue, 21:00 GMT',
  });
  assert.equal(text, [
    'Eye on the Sky — Saturn',
    'Plan for Tue, 23:00 GMT (not for right now)',
    'Reference: the telescope direction you confirmed on Jupiter at Tue, 21:00 GMT',
    'From your Jupiter reference, rotate the base 20° toward West. Lower the tube 30°.',
    'ΔAZ −20.0° (+ is East, − is West) · ΔALT −30.0° (+ is up, − is down)',
    'Reference direction: AZ 10.0° · ALT 50.0°',
    'Target: AZ 350.0° · ALT 20.0°',
  ].join('\n'));
});

test('there is nothing to copy without a complete instruction', () => {
  assert.throws(() => pointingClipboardText({ target: target(1, 1), guidance: { status: 'no-reference' }, reference: null, timeText: 'x', isPlan: false }), TypeError);
});
