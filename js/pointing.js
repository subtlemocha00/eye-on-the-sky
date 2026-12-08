// Telescope pointing arithmetic and wording for a level alt-azimuth (Dobsonian) mount.
// Pure functions: no DOM, storage, clock, or astronomy calls. Callers pass the target's
// calculated position and, in object mode, the fixed mechanical reference direction the
// user confirmed. See docs/ASTRONOMY_CONTRACT.md §5 and docs/ALIGNMENT_AND_POINTING.md.

const MINUS = '−';

function requireAzimuth(value, name) {
  if (!Number.isFinite(value) || value < 0 || value >= 360) {
    throw new RangeError(`${name} must be an azimuth from 0 up to 360 degrees`);
  }
  return value;
}

function requireAltitude(value, name) {
  if (!Number.isFinite(value) || value < -90 || value > 90) {
    throw new RangeError(`${name} must be an altitude from -90 to 90 degrees`);
  }
  return value;
}

/**
 * Shortest signed turn of the azimuth axis from the reference to the target, in [-180, 180).
 * Positive is toward increasing azimuth (East), negative toward decreasing azimuth (West).
 * An exact half turn gives -180 (toward West): the documented tie convention.
 */
export function azimuthDelta(referenceAz, targetAz) {
  requireAzimuth(referenceAz, 'reference azimuth');
  requireAzimuth(targetAz, 'target azimuth');
  return ((targetAz - referenceAz + 540) % 360) - 180;
}

/** Independent altitude-axis movement: positive raises the tube, negative lowers it. */
export function altitudeDelta(referenceAlt, targetAlt) {
  requireAltitude(referenceAlt, 'reference altitude');
  requireAltitude(targetAlt, 'target altitude');
  return targetAlt - referenceAlt;
}

// ---- Display formatting (rounding is for display only; callers keep full precision)

/** One decimal place, with a true minus sign and never "-0.0". */
export function formatDegrees(value) {
  const rounded = Math.round(value * 10) / 10;
  const text = Math.abs(rounded).toFixed(1);
  return rounded < 0 ? `${MINUS}${text}°` : `${text}°`;
}

/** Signed with one decimal place: "+20.0°", "−20.0°", or "0.0°". */
export function formatSignedDegrees(value) {
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return '0.0°';
  return `${rounded > 0 ? '+' : MINUS}${Math.abs(rounded).toFixed(1)}°`;
}

/** Azimuth with one decimal place in [0, 360): 359.96 shows as "0.0°", never "360.0°". */
export function formatAzimuth(azimuth) {
  let rounded = Math.round(azimuth * 10) / 10;
  if (rounded >= 360) rounded -= 360;
  return `${rounded.toFixed(1)}°`;
}

/** "AZ 135.2° · ALT 40.1°": raw values for the detail view and the copied text. */
export function formatRawPosition({ azimuth, altitude }) {
  return `AZ ${formatAzimuth(azimuth)} · ALT ${formatDegrees(altitude)}`;
}

const COMPASS_POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** Nearest of the eight compass directions for a navigational azimuth. */
export function compassPoint(azimuth) {
  requireAzimuth(azimuth, 'azimuth');
  return COMPASS_POINTS[Math.round(azimuth / 45) % 8];
}

/** Where something is, in a few words: "52° up, toward the south-east". */
export function directionCue({ azimuth, altitude }) {
  const where = `toward the ${compassPoint(azimuth)}`;
  if (altitude <= 0) return `Below the horizon, ${where}`;
  const degrees = Math.round(altitude);
  if (degrees < 1) return `Just above the horizon, ${where}`;
  return `${degrees < 10 ? 'Low, ' : ''}${degrees}° up, ${where}`;
}

// ---- Instruction sentences

function baseTurnFromNorth(azimuth) {
  const whole = Math.round(azimuth) % 360;
  if (whole === 0) return 'Keep the base facing North.';
  if (whole === 180) return 'From North, rotate the base 180° to face South (either way round).';
  if (whole < 180) return `From North, rotate the base ${whole}° toward East.`;
  return `From North, rotate the base ${360 - whole}° toward West.`;
}

function tubeFromHorizon(altitude) {
  const whole = Math.round(altitude);
  if (whole <= 0) return 'Set the tube just above level (less than 1° up).';
  if (whole >= 90) return 'Set the tube straight up (90°).';
  return `Set the tube ${whole}° up.`;
}

function baseTurnBetween(deltaAz, referenceName) {
  const whole = Math.round(Math.abs(deltaAz));
  const from = `From your ${referenceName} reference`;
  if (whole === 0) return `${from}, leave the base where it is (less than 1° to turn).`;
  if (whole === 180) return `${from}, rotate the base 180° (half a turn, either way round).`;
  return `${from}, rotate the base ${whole}° toward ${deltaAz > 0 ? 'East' : 'West'}.`;
}

function tubeBetween(deltaAlt) {
  const whole = Math.round(Math.abs(deltaAlt));
  if (whole === 0) return 'Leave the tube where it is (less than 1° to move).';
  return `${deltaAlt > 0 ? 'Raise' : 'Lower'} the tube ${whole}°.`;
}

/**
 * Pointing guidance for one target at one instant.
 *
 * @param {{ reference: null | { mode: 'north' } | { mode: 'object', name: string,
 *   azimuth: number, altitude: number }, target: { name: string, azimuth: number,
 *   altitude: number } }} input  In object mode, reference azimuth/altitude are the fixed
 *   mechanical direction captured when the user confirmed the reference. They are used
 *   exactly as stored and never recalculated here.
 * @returns {{ status: 'no-reference' } | { status: 'below-horizon' } |
 *   { status: 'ok', mode: 'north', azimuthTurn: number, altitude: number, base: string, tube: string } |
 *   { status: 'ok', mode: 'object', deltaAz: number, deltaAlt: number, base: string, tube: string }}
 *   azimuthTurn is the signed turn from North (positive East, negative West).
 */
export function pointingGuidance({ reference, target }) {
  requireAzimuth(target.azimuth, 'target azimuth');
  requireAltitude(target.altitude, 'target altitude');
  if (reference === null || reference === undefined) return { status: 'no-reference' };
  if (target.altitude <= 0) return { status: 'below-horizon' };

  if (reference.mode === 'north') {
    return {
      status: 'ok',
      mode: 'north',
      azimuthTurn: azimuthDelta(0, target.azimuth),
      altitude: target.altitude,
      base: baseTurnFromNorth(target.azimuth),
      tube: tubeFromHorizon(target.altitude),
    };
  }
  if (reference.mode === 'object') {
    const deltaAz = azimuthDelta(reference.azimuth, target.azimuth);
    const deltaAlt = altitudeDelta(reference.altitude, target.altitude);
    return {
      status: 'ok',
      mode: 'object',
      deltaAz,
      deltaAlt,
      base: baseTurnBetween(deltaAz, reference.name),
      tube: tubeBetween(deltaAlt),
    };
  }
  throw new TypeError('Unknown pointing reference mode');
}

/**
 * The complete instruction as plain text, for copying. Every value it needs is passed in;
 * times are already formatted in the observing time zone by the caller.
 *
 * @param {{ target: { name: string, azimuth: number, altitude: number },
 *   guidance: object, reference: object, timeText: string, isPlan: boolean,
 *   referenceTimeText?: string }} input
 */
export function pointingClipboardText({ target, guidance, reference, timeText, isPlan, referenceTimeText }) {
  if (guidance.status !== 'ok') {
    throw new TypeError('Only a complete instruction can be copied');
  }
  const lines = [`Eye on the Sky — ${target.name}`];
  lines.push(isPlan ? `Plan for ${timeText} (not for right now)` : `Now: ${timeText}`);

  if (guidance.mode === 'north') {
    lines.push('Reference: True North');
    lines.push(`${guidance.base} ${guidance.tube}`);
    lines.push(`Base turn from North: ${formatSignedDegrees(guidance.azimuthTurn)} (+ is East, ${MINUS} is West)`);
  } else {
    lines.push(`Reference: the telescope direction you confirmed on ${reference.name} at ${referenceTimeText}`);
    lines.push(`${guidance.base} ${guidance.tube}`);
    lines.push(`ΔAZ ${formatSignedDegrees(guidance.deltaAz)} (+ is East, ${MINUS} is West) · ΔALT ${formatSignedDegrees(guidance.deltaAlt)} (+ is up, ${MINUS} is down)`);
    lines.push(`Reference direction: ${formatRawPosition(reference)}`);
  }
  lines.push(`Target: ${formatRawPosition(target)}`);
  return lines.join('\n');
}
