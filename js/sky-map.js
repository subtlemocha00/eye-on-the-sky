// The Sky Map: what to draw and where, and the SVG that draws it. Pure: no DOM, storage,
// network, or astronomy. Every position comes in already calculated for one observer and one
// exact instant (the sky snapshot from sky.js and skyMapStarPositions from fixed-objects.js),
// so the chart on screen and both exports always show the same sky. See
// docs/PROJECT_SPEC.md §9 and docs/ASTRONOMY_CONTRACT.md §17.

import { bortleVisibility } from './bortle.js';
import { DEEP_SKY_TYPES } from './catalog.js';
import { CHART_GEOMETRY, cardinalPoints, markerRadius, projectHorizontal } from './sky-projection.js';

/** On-screen chart and exported picture sizes, in SVG user units (1 unit = 1 px at 1×). */
export const CHART_SIZE = 1000;
export const EXPORT_SIZE = Object.freeze({ width: 1000, height: 1480 });
/** PNG export scale: 1000 × 1480 units become 1600 × 2368 pixels. */
export const PNG_SCALE = 1.6;

const LABEL_SIZE = 34;
const FIGURE_LABEL_SIZE = 28;
const CARDINAL_SIZE = 44;
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';

/** A short label for a catalog object: “M42” for “Orion Nebula (M42)”, else its name. */
export function shortLabel(name) {
  const match = /\((M\d+|NGC \d+)\)$/.exec(name);
  return match === null ? name : match[1];
}

const isUp = (altitude) => typeof altitude === 'number' && Number.isFinite(altitude) && altitude > 0;

/**
 * Builds the chart model.
 * @param {{ entries: object[], stars: object[], starPositions: { hip, azimuth, altitude }[],
 *   figures: object[], bortleFilter: object, geometry?: object }} input
 *   entries: the sky snapshot (Moon, planets, and validated catalog objects) for the instant.
 *   starPositions: skyMapStarPositions(stars, instant, observer), in the same order as stars.
 * @returns {object} plain values only; every x/y is finite.
 */
export function buildSkyMap({ entries, stars, starPositions, figures, bortleFilter, geometry = CHART_GEOMETRY }) {
  if (stars.length !== starPositions.length || stars.some((star, i) => star.hip !== starPositions[i].hip)) {
    throw new TypeError('Star positions do not match the stars.');
  }
  const project = (azimuth, altitude) => (isUp(altitude) ? projectHorizontal(azimuth, altitude, geometry) : null);

  // Catalog stars (P5 named stars) present in the snapshot, by id.
  const namedEntries = new Map(entries.filter((e) => e.kind === 'fixed' && e.catalogType === 'star').map((e) => [e.id, e]));

  // Where each line endpoint is drawn: a linked P5 star at its catalog position, else the
  // background star's own position. null when below the horizon.
  const pointByHip = new Map();
  const backgroundStars = [];
  stars.forEach((star, index) => {
    const linked = star.catalogId === null ? undefined : namedEntries.get(star.catalogId);
    if (linked !== undefined) {
      pointByHip.set(star.hip, project(linked.azimuth, linked.altitude));
      return; // plotted once, as the named star below
    }
    const { azimuth, altitude } = starPositions[index];
    const point = project(azimuth, altitude);
    pointByHip.set(star.hip, point);
    if (point === null) return;
    const status = bortleVisibility({ kind: 'fixed', magnitude: star.mag, nakedEye: true, telescope: false }, bortleFilter).status;
    backgroundStars.push({ hip: star.hip, x: point.x, y: point.y, radius: markerRadius(star.mag), mag: star.mag, faint: status === 'too-faint' });
  });

  const namedStars = [];
  let namedHidden = 0;
  for (const entry of namedEntries.values()) {
    const point = project(entry.azimuth, entry.altitude);
    if (point === null) continue;
    if (bortleVisibility(entry, bortleFilter).status === 'too-faint') {
      namedHidden += 1;
      continue;
    }
    namedStars.push({ id: entry.id, name: entry.name, x: point.x, y: point.y, radius: markerRadius(entry.magnitude), mag: entry.magnitude, entry });
  }

  const bodies = [];
  for (const entry of entries) {
    if (entry.kind !== 'body') continue; // the snapshot's bodies never include the Sun
    const point = project(entry.azimuth, entry.altitude);
    if (point !== null) bodies.push({ id: entry.id, name: entry.name, isMoon: entry.body === 'Moon', x: point.x, y: point.y, entry });
  }

  const deepSky = [];
  let deepSkyHidden = 0;
  for (const entry of entries) {
    if (entry.kind !== 'fixed' || !DEEP_SKY_TYPES.includes(entry.catalogType)) continue;
    const point = project(entry.azimuth, entry.altitude);
    if (point === null) continue;
    // The same rule as the sky list: an object the Bortle filter hides is not drawn.
    if (bortleVisibility(entry, bortleFilter).status === 'too-faint') {
      deepSkyHidden += 1;
      continue;
    }
    deepSky.push({ id: entry.id, name: entry.name, label: shortLabel(entry.name), x: point.x, y: point.y, washedOut: entry.moon?.applies === true, entry });
  }

  // A segment is drawn only when both of its stars are above the horizon; nothing is drawn
  // across the chart to a star that has set.
  const lines = [];
  const figureLabels = [];
  for (const figure of figures) {
    const drawn = [];
    for (const line of figure.lines) {
      for (let i = 1; i < line.length; i += 1) {
        const a = pointByHip.get(line[i - 1]) ?? null;
        const b = pointByHip.get(line[i]) ?? null;
        if (a !== null && b !== null) drawn.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
    }
    if (drawn.length === 0) continue;
    lines.push(...drawn.map((segment) => ({ abbr: figure.abbr, ...segment })));
    const xs = drawn.flatMap((s) => [s.x1, s.x2]);
    const ys = drawn.flatMap((s) => [s.y1, s.y2]);
    figureLabels.push({
      abbr: figure.abbr,
      name: figure.name,
      x: xs.reduce((n, v) => n + v, 0) / xs.length,
      y: ys.reduce((n, v) => n + v, 0) / ys.length,
      segments: drawn.length,
    });
  }

  return {
    geometry,
    backgroundStars,
    namedStars,
    bodies,
    deepSky,
    lines,
    figureLabels,
    cardinals: cardinalPoints(geometry),
    hidden: { namedStars: namedHidden, deepSky: deepSkyHidden },
    bortleActive: bortleFilter.active === true,
    bortleClass: bortleFilter.active === true ? bortleFilter.bortleClass : null,
  };
}

// ---- Labels

const textWidth = (text, size) => text.length * size * 0.56;

/**
 * Places labels in priority order (Moon and planets, named stars, deep-sky objects, then
 * constellation names), skipping any that would overlap a label already placed or leave the
 * chart. Returns the placed labels with their boxes.
 */
export function placeLabels(model, size = CHART_SIZE) {
  const placed = [];
  const overlaps = (box) => placed.some((p) => box.x1 < p.box.x2 && p.box.x1 < box.x2 && box.y1 < p.box.y2 && p.box.y1 < box.y2);
  const { cx } = model.geometry;
  function tryPlace(text, x, y, gap, fontSize, kind) {
    const width = textWidth(text, fontSize);
    const right = x <= cx + model.geometry.radius * 0.45; // labels near the right edge go on the left
    const anchorX = right ? x + gap : x - gap;
    const x1 = right ? anchorX : anchorX - width;
    const box = { x1, x2: x1 + width, y1: y - fontSize * 0.75, y2: y + fontSize * 0.3 };
    if (box.x1 < 4 || box.x2 > size - 4 || box.y1 < 4 || box.y2 > size - 4 || overlaps(box)) return;
    placed.push({ text, x: anchorX, y: y + fontSize * 0.35, anchor: right ? 'start' : 'end', fontSize, kind, box });
  }
  function tryCentre(text, x, y, fontSize, kind) {
    const width = textWidth(text, fontSize);
    const box = { x1: x - width / 2, x2: x + width / 2, y1: y - fontSize * 0.75, y2: y + fontSize * 0.3 };
    if (box.x1 < 4 || box.x2 > size - 4 || box.y1 < 4 || box.y2 > size - 4 || overlaps(box)) return;
    placed.push({ text, x, y: y + fontSize * 0.35, anchor: 'middle', fontSize, kind, box });
  }
  // Direction letters just inside the horizon circle (92% of the way out from the zenith).
  const { cy } = model.geometry;
  for (const c of model.cardinals) tryCentre(c.label, cx + (c.x - cx) * 0.92, cy + (c.y - cy) * 0.92, CARDINAL_SIZE, 'cardinal');
  for (const b of model.bodies) tryPlace(b.name, b.x, b.y, 16, LABEL_SIZE, 'body');
  for (const s of [...model.namedStars].sort((a, b) => a.mag - b.mag)) tryPlace(s.name, s.x, s.y, s.radius + 6, LABEL_SIZE, 'star');
  for (const d of model.deepSky) tryPlace(d.label, d.x, d.y, 14, LABEL_SIZE, 'deep-sky');
  for (const f of [...model.figureLabels].sort((a, b) => b.segments - a.segments)) tryCentre(f.name, f.x, f.y, FIGURE_LABEL_SIZE, 'constellation');
  return placed;
}

// ---- SVG

export function escapeXml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const n = (value) => {
  if (!Number.isFinite(value)) throw new RangeError('A chart coordinate is not a finite number.');
  return Number(value.toFixed(1));
};

/**
 * The chart itself (horizon circle, lines, stars, objects, labels), as SVG elements in
 * chart units. `palette`: { bg, surface, text, muted, accent, moon, line, ring }.
 */
export function chartBody(model, palette) {
  const { cx, cy, radius } = model.geometry;
  const out = [];
  out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(radius)}" fill="${palette.surface}" stroke="${palette.ring}" stroke-width="3"/>`);
  for (const altitude of [30, 60]) {
    out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n((radius * (90 - altitude)) / 90)}" fill="none" stroke="${palette.ring}" stroke-width="1" stroke-dasharray="4 8"/>`);
  }
  out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="3" fill="${palette.muted}"/>`);
  out.push(`<g stroke="${palette.line}" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round">`);
  for (const l of model.lines) out.push(`<line x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}"/>`);
  out.push('</g>');
  out.push(`<g fill="${palette.text}">`);
  for (const s of model.backgroundStars) {
    out.push(`<circle cx="${n(s.x)}" cy="${n(s.y)}" r="${n(s.radius)}"${s.faint ? ' opacity="0.3"' : ''}/>`);
  }
  for (const s of model.namedStars) out.push(`<circle cx="${n(s.x)}" cy="${n(s.y)}" r="${n(s.radius)}"/>`);
  out.push('</g>');
  for (const d of model.deepSky) {
    out.push(`<circle cx="${n(d.x)}" cy="${n(d.y)}" r="9" fill="none" stroke="${palette.accent}" stroke-width="2.5" stroke-dasharray="4 3"/>`);
  }
  for (const b of model.bodies) {
    out.push(b.isMoon
      ? `<circle cx="${n(b.x)}" cy="${n(b.y)}" r="12" fill="${palette.moon}"/>`
      : `<circle cx="${n(b.x)}" cy="${n(b.y)}" r="8" fill="${palette.accent}" stroke="${palette.surface}" stroke-width="2"/>`);
  }
  const colourFor = { cardinal: palette.text, body: palette.text, star: palette.text, 'deep-sky': palette.accent, constellation: palette.muted };
  for (const label of placeLabels(model)) {
    const weight = label.kind === 'cardinal' ? ' font-weight="700"' : '';
    const style = label.kind === 'constellation' ? ' font-style="italic"' : '';
    out.push(`<text x="${n(label.x)}" y="${n(label.y)}" font-size="${label.fontSize}" text-anchor="${label.anchor}" fill="${colourFor[label.kind]}"${weight}${style} stroke="${palette.surface}" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${escapeXml(label.text)}</text>`);
  }
  return out.join('');
}

/** The chart for the screen: a square SVG with an accessible name and description. */
export function chartSvg(model, palette, { title, description }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CHART_SIZE} ${CHART_SIZE}" role="img" aria-labelledby="sky-map-svg-title sky-map-svg-desc" font-family="${FONT}">`
    + `<title id="sky-map-svg-title">${escapeXml(title)}</title><desc id="sky-map-svg-desc">${escapeXml(description)}</desc>`
    + chartBody(model, palette)
    + '</svg>';
}

/** The legend's rows, shared by the screen and the exported picture. */
export function legendItems(model) {
  const items = [
    { symbol: 'star', text: 'Star: bigger dots are brighter (sizes are illustrative)' },
    { symbol: 'moon', text: 'The Moon' },
    { symbol: 'planet', text: 'Planet' },
    { symbol: 'deep-sky', text: 'Deep-sky object (cluster, nebula, or galaxy)' },
    { symbol: 'line', text: 'Constellation stick figure (a guide, not a boundary)' },
  ];
  if (model.bortleActive) {
    items.push({ symbol: 'faint', text: `Faded: probably too faint to see by eye in a Bortle ${model.bortleClass} sky (an estimate)` });
  }
  return items;
}

function legendSymbol(symbol, x, y, palette) {
  switch (symbol) {
    case 'star': return `<circle cx="${x}" cy="${y}" r="6" fill="${palette.text}"/><circle cx="${x + 18}" cy="${y}" r="3" fill="${palette.text}"/>`;
    case 'moon': return `<circle cx="${x + 9}" cy="${y}" r="11" fill="${palette.moon}"/>`;
    case 'planet': return `<circle cx="${x + 9}" cy="${y}" r="8" fill="${palette.accent}"/>`;
    case 'deep-sky': return `<circle cx="${x + 9}" cy="${y}" r="9" fill="none" stroke="${palette.accent}" stroke-width="2.5" stroke-dasharray="4 3"/>`;
    case 'line': return `<line x1="${x - 4}" y1="${y}" x2="${x + 24}" y2="${y}" stroke="${palette.line}" stroke-opacity="0.55" stroke-width="2"/>`;
    case 'faint': return `<circle cx="${x + 9}" cy="${y}" r="5" fill="${palette.text}" opacity="0.3"/>`;
    default: return '';
  }
}

/**
 * The exported picture: title, observing time, the chart, legend, and attribution, as one
 * self-contained SVG document (inline attributes, system fonts, no external resources).
 * `meta`: { title, timeText, note, attribution: string[] }. No coordinates are included.
 */
export function exportSvg(model, palette, meta) {
  const { width, height } = EXPORT_SIZE;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">`);
  out.push(`<title>${escapeXml(`${meta.title}, ${meta.timeText}`)}</title>`);
  out.push(`<rect width="${width}" height="${height}" fill="${palette.bg}"/>`);
  out.push(`<text x="40" y="62" font-size="40" font-weight="700" fill="${palette.text}">${escapeXml(meta.title)}</text>`);
  out.push(`<text x="40" y="106" font-size="28" fill="${palette.muted}">${escapeXml(meta.timeText)}</text>`);
  out.push(`<g transform="translate(0 120)">${chartBody(model, palette)}</g>`);
  let y = 1150;
  for (const item of legendItems(model)) {
    out.push(legendSymbol(item.symbol, 50, y, palette));
    out.push(`<text x="90" y="${y + 7}" font-size="21" fill="${palette.text}">${escapeXml(item.text)}</text>`);
    y += 34;
  }
  y += 12;
  out.push(`<text x="40" y="${y}" font-size="18" fill="${palette.muted}">${escapeXml(meta.note)}</text>`);
  meta.attribution.forEach((line, index) => {
    out.push(`<text x="40" y="${y + 26 + index * 24}" font-size="16" fill="${palette.muted}">${escapeXml(line)}</text>`);
  });
  out.push('</svg>');
  return out.join('');
}

/** The export file name for an instant, in the observing zone: eye-on-the-sky-sky-map_2026-12-22_2100. */
export function exportBaseName({ year, month, day, hour, minute }) {
  const two = (v) => String(v).padStart(2, '0');
  return `eye-on-the-sky-sky-map_${year}-${two(month)}-${two(day)}_${two(hour)}${two(minute)}`;
}
