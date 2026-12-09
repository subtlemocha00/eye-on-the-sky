// The Sky Map's projection: a zenith-centred azimuthal equidistant chart of the sky above the
// local horizon, drawn as seen when looking up (docs/ASTRONOMY_CONTRACT.md §17).
//
// - The zenith (altitude 90°) is the centre; the horizon (altitude 0°) is the outer circle.
// - Distance from the centre is proportional to zenith distance: r = R · (90 − alt) / 90.
// - North is at the top and South at the bottom. As on a planisphere held overhead, East is on
//   the LEFT and West on the RIGHT, so star patterns appear the right way round when you look
//   up (a compass map seen from above would be the mirror image). Owner decision for P8.
// - Azimuth is the app's navigational azimuth: degrees clockwise from true North
//   (0° N, 90° E, 180° S, 270° W). x = cx − r·sin(az), y = cy − r·cos(az) (SVG y grows down).
//
// Shapes and distances are stretched more the further a point is from the zenith; the chart
// says so. Pure: no DOM, storage, or astronomy.

/** Chart geometry in SVG user units. The horizon circle has radius `radius` around (cx, cy). */
export const CHART_GEOMETRY = Object.freeze({ cx: 500, cy: 500, radius: 440 });

/**
 * Chart position for a horizontal position, or null when it cannot be drawn: below the horizon
 * (altitude < 0), a non-number or non-finite value, or an altitude above 90°.
 * @returns {{ x: number, y: number, r: number }|null} r: distance from the centre.
 */
export function projectHorizontal(azimuth, altitude, geometry = CHART_GEOMETRY) {
  if (typeof azimuth !== 'number' || typeof altitude !== 'number') return null;
  if (!Number.isFinite(azimuth) || !Number.isFinite(altitude)) return null;
  if (altitude < 0 || altitude > 90) return null;
  const { cx, cy, radius } = geometry;
  const r = (radius * (90 - altitude)) / 90;
  const az = (azimuth * Math.PI) / 180;
  return { x: cx - r * Math.sin(az), y: cy - r * Math.cos(az), r };
}

/** Where the four direction letters go: just inside the horizon circle. */
export function cardinalPoints(geometry = CHART_GEOMETRY) {
  return [
    { label: 'N', azimuth: 0 },
    { label: 'E', azimuth: 90 },
    { label: 'S', azimuth: 180 },
    { label: 'W', azimuth: 270 },
  ].map(({ label, azimuth }) => ({ label, azimuth, ...projectHorizontal(azimuth, 0, geometry) }));
}

/**
 * Star dot radius (SVG units) for an apparent magnitude: brighter is larger. Linear between
 * magnitude −1.5 (7 units) and 5.5 (1.2 units), clamped outside that range. Illustrative
 * only: a dot's size is not the star's real size or angular size. A non-finite magnitude gets
 * the smallest dot.
 */
export const MARKER_SIZES = Object.freeze({ brightMag: -1.5, faintMag: 5.5, maxRadius: 7, minRadius: 1.2 });

export function markerRadius(magnitude) {
  const { brightMag, faintMag, maxRadius, minRadius } = MARKER_SIZES;
  if (typeof magnitude !== 'number' || !Number.isFinite(magnitude) || magnitude >= faintMag) return minRadius;
  if (magnitude <= brightMag) return maxRadius;
  const t = (magnitude - brightMag) / (faintMag - brightMag);
  return maxRadius - t * (maxRadius - minRadius);
}
