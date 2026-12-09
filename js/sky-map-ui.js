// The Sky Map view (#skymap): draws the chart for the app's one selected instant and saved
// observer, with its key, a text summary, and saving as a picture. It holds no time of its own:
// observing-ui.js owns the selection and calls render() whenever the sky or the view changes,
// at most once per frame. Calculation and drawing come from the pure modules.

import { skyMapStarPositions } from './fixed-objects.js';
import { loadSkyMapData } from './sky-map-data.js';
import { EXPORT_SIZE, PNG_SCALE, buildSkyMap, chartSvg, exportBaseName, exportSvg, legendItems } from './sky-map.js';
import { browserExportEnv, createSkyMapExporter } from './sky-map-export.js';
import { directionCue } from './pointing.js';
import { formatDateTimeInZone, zonedParts } from './time-zone.js';

const byId = (id) => document.getElementById(id);

/** Credits carried by every exported picture. */
export const EXPORT_ATTRIBUTION = Object.freeze([
  'Stars: HYG Database v4.4 by astronexus (codeberg.org/astronexus/hyg), CC BY-SA 4.0; selection by Eye on the Sky.',
  'Constellation figures: Stellarium sky culture “modern” by Stellarium’s team, CC BY-SA 4.0; selection.',
  'This picture is shared under CC BY-SA 4.0: creativecommons.org/licenses/by-sa/4.0',
]);

export const EXPORT_NOTE = 'A calculated chart, not a photo. North up, East left, as when looking up. Shapes stretch towards the edge.';

/** The theme's colours, read from the page so the chart always matches the current theme. */
function themePalette() {
  const style = getComputedStyle(document.documentElement);
  const v = (name) => style.getPropertyValue(name).trim();
  return { bg: v('--bg'), surface: v('--surface'), text: v('--text'), muted: v('--text-muted'), accent: v('--accent'), moon: v('--moon'), line: v('--text-muted'), ring: v('--border-strong') };
}

const LEGEND_SYMBOLS = {
  star: (p) => `<circle cx="9" cy="12" r="6" fill="${p.text}"/><circle cx="21" cy="12" r="3" fill="${p.text}"/>`,
  moon: (p) => `<circle cx="14" cy="12" r="9" fill="${p.moon}"/>`,
  planet: (p) => `<circle cx="14" cy="12" r="7" fill="${p.accent}"/>`,
  'deep-sky': (p) => `<circle cx="14" cy="12" r="8" fill="none" stroke="${p.accent}" stroke-width="2" stroke-dasharray="3 2.5"/>`,
  line: (p) => `<line x1="2" y1="12" x2="26" y2="12" stroke="${p.line}" stroke-opacity="0.55" stroke-width="2"/>`,
  faint: (p) => `<circle cx="14" cy="12" r="5" fill="${p.text}" opacity="0.3"/>`,
};

/** “Jupiter: 30° up, toward the south-west”, for the text summary. */
export function summaryLine(name, entry, washedOut = false) {
  return `${name}: ${directionCue(entry)}${washedOut ? ' (the Moon may wash it out)' : ''}`;
}

export function setUpSkyMap(ctx, {
  loadData = loadSkyMapData,
  exporter = createSkyMapExporter(browserExportEnv()),
} = {}) {
  const el = {
    missing: byId('skymap-missing'),
    timeSlot: byId('skymap-time-slot'),
    cards: ['skymap-chart-card', 'skymap-legend-card', 'skymap-summary-card', 'skymap-export-card'].map(byId),
    when: byId('skymap-when'),
    status: byId('skymap-status'),
    chart: byId('skymap-chart'),
    legend: byId('skymap-legend'),
    bortle: byId('skymap-bortle'),
    summary: byId('skymap-summary'),
    constellations: byId('skymap-constellations'),
    savePng: byId('skymap-save-png'),
    saveSvg: byId('skymap-save-svg'),
    exportStatus: byId('skymap-export-status'),
  };

  let data = null;
  let loading = null;
  let cache = { key: null, positions: null };
  // What is on screen now, so a saved picture is exactly the chart being shown.
  let shown = null;
  let exporting = false;

  function ensureData() {
    if (loading !== null) return;
    loading = loadData().then((result) => {
      data = result;
      ctx.requestRender();
    });
  }

  function clearChart(message) {
    shown = null;
    el.status.textContent = message;
    el.chart.replaceChildren();
    el.when.textContent = '';
    el.legend.replaceChildren();
    el.summary.replaceChildren();
    el.constellations.textContent = '';
    el.bortle.textContent = '';
    renderExport();
  }

  function renderExport() {
    const zone = ctx.timeZone();
    const ready = shown !== null && zone !== null && exporter.supported;
    el.savePng.disabled = !ready || exporting;
    el.saveSvg.disabled = !ready || exporting;
    if (exporting) return;
    if (!exporter.supported) el.exportStatus.textContent = 'This browser can’t save pictures from the app. You can take a screenshot of the chart instead.';
    else if (shown !== null && zone === null) el.exportStatus.textContent = 'Set the observing time zone in Settings to save the chart: its label and file name use that zone.';
    else if (/^(This browser|Set the observing)/.test(el.exportStatus.textContent)) el.exportStatus.textContent = '';
  }

  function starPositions(instant, observer) {
    const key = `${observer.latitude},${observer.longitude},${observer.height}|${instant.getTime()}`;
    if (cache.key !== key) cache = { key, positions: skyMapStarPositions(data.stars, instant, observer) };
    return cache.positions;
  }

  function renderLegend(model, palette) {
    el.legend.replaceChildren(...legendItems(model).map((item) => {
      const li = document.createElement('li');
      li.innerHTML = `<svg class="legend-symbol" viewBox="0 0 28 24" aria-hidden="true" focusable="false">${LEGEND_SYMBOLS[item.symbol](palette)}</svg>`;
      li.append(item.text);
      return li;
    }));
    const hidden = model.hidden.deepSky + model.hidden.namedStars;
    el.bortle.textContent = model.bortleActive
      ? `Light-pollution filter on (Bortle ${model.bortleClass}): faded stars are probably too faint to see by eye${hidden > 0 ? `, and ${hidden} object${hidden === 1 ? '' : 's'} the sky list hides ${hidden === 1 ? 'is' : 'are'} not drawn` : ''}. This is an estimate, not a promise.`
      : 'The light-pollution filter is off, so every star in the chart’s set is drawn at full strength.';
  }

  function renderSummary(model) {
    const lines = [
      ...model.bodies.map((b) => summaryLine(b.name, b.entry)),
      ...[...model.namedStars].sort((a, b) => a.mag - b.mag).map((s) => summaryLine(s.name, s.entry)),
      ...model.deepSky.map((d) => summaryLine(d.name, d.entry, d.washedOut)),
    ];
    el.summary.replaceChildren(...lines.map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }));
    if (lines.length === 0) {
      const li = document.createElement('li');
      li.textContent = 'None of the Moon, planets, named stars, or deep-sky objects is above the horizon.';
      el.summary.append(li);
    }
    const names = model.figureLabels.map((f) => f.name).sort((a, b) => a.localeCompare(b));
    el.constellations.textContent = names.length === 0
      ? 'No constellation figures are above the horizon.'
      : `Constellation figures drawn: ${names.join(', ')}.`;
  }

  function render() {
    const has = ctx.hasLocation();
    el.missing.hidden = has;
    el.timeSlot.hidden = !has;
    for (const card of el.cards) card.hidden = !has;
    if (!has) {
      shown = null;
      return;
    }
    ensureData();
    const snapshot = ctx.snapshot();
    if (snapshot === null) return clearChart(ctx.snapshotError() === null ? '' : ctx.errorText(ctx.snapshotError()));
    if (data === null) return clearChart('Loading the star chart…');
    if (!data.ok) return clearChart(`${data.message} Reload the app with a connection to try again.`);

    const instant = ctx.snapshotInstant();
    const observer = ctx.observer();
    let model;
    try {
      model = buildSkyMap({ entries: snapshot, stars: data.stars, starPositions: starPositions(instant, observer), figures: data.figures, bortleFilter: ctx.bortleFilter() });
    } catch (error) {
      return clearChart(ctx.errorText(error));
    }
    const palette = themePalette();
    const zone = ctx.timeZone();
    const whenText = zone === null ? ctx.fmt.full(instant) : `${formatDateTimeInZone(instant, zone)} (${zone})`;
    const notes = [];
    if (data.figuresProblem !== null) notes.push(`${data.figuresProblem} Stars are drawn without constellation figures.`);
    const catalog = ctx.catalogStatus();
    if (catalog === 'loading') notes.push('Loading the named stars and deep-sky objects…');
    if (catalog === 'failed') notes.push('The named stars and deep-sky objects couldn’t be loaded, so they aren’t marked.');
    el.status.textContent = notes.join(' ');
    el.when.textContent = `Positions for ${whenText}.`;
    const visible = [...model.bodies.map((b) => b.name), ...model.namedStars.map((s) => s.name)];
    el.chart.innerHTML = chartSvg(model, palette, {
      title: `Sky map for ${whenText}`,
      description: `North at the top, East on the left. ${model.backgroundStars.length + model.namedStars.length} stars, ${model.figureLabels.length} constellation figures${visible.length > 0 ? `, and ${visible.join(', ')}` : ''}. The full list follows the chart.`,
    });
    renderLegend(model, palette);
    renderSummary(model);
    shown = { model, palette, instant, zone, whenText };
    renderExport();
  }

  async function save(kind) {
    if (shown === null || shown.zone === null || exporting) return;
    const { model, palette, instant, zone, whenText } = shown;
    exporting = true;
    renderExport();
    el.exportStatus.textContent = kind === 'png' ? 'Making the PNG picture…' : 'Making the SVG picture…';
    try {
      const svg = exportSvg(model, palette, { title: 'Sky map — Eye on the Sky', timeText: whenText, note: EXPORT_NOTE, attribution: EXPORT_ATTRIBUTION });
      const baseName = exportBaseName(zonedParts(instant, zone));
      const result = kind === 'png' ? await exporter.savePng(svg, EXPORT_SIZE, PNG_SCALE, baseName) : await exporter.saveSvg(svg, baseName);
      el.exportStatus.textContent = result.message;
    } catch {
      el.exportStatus.textContent = 'The picture couldn’t be saved on this device.';
    } finally {
      exporting = false;
      renderExport();
    }
  }

  el.savePng.addEventListener('click', () => { save('png'); });
  el.saveSvg.addEventListener('click', () => { save('svg'); });

  return {
    render,
    /** Entering the view: earlier save messages no longer apply. */
    reset() {
      if (!exporting) el.exportStatus.textContent = '';
    },
  };
}
