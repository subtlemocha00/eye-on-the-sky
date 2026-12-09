// Object details (#object/<id>): position and events at the selected instant, pointing
// directions for the active reference, copy-to-clipboard, and "use as my reference".

import { bodyPosition } from './astro-core.js';
import { bortleVisibility } from './bortle.js';
import { fixedObjectPosition } from './fixed-objects.js';
import { isDeepSky } from './moon-interference.js';
import { findSkyEntry } from './sky.js';
import {
  directionCue,
  formatAzimuth,
  formatDegrees,
  formatRawPosition,
  formatSignedDegrees,
  compassPoint,
  pointingClipboardText,
  pointingGuidance,
} from './pointing.js';
import { isLive, selectedInstant } from './time-selection.js';

const byId = (id) => document.getElementById(id);
const MINUS = '−';

// ---- Text for values (pure; `fmt` formats instants in the observing time zone)

export function altitudeText(altitude) {
  if (Math.round(altitude * 10) === 0) return '0.0° (on the horizon)';
  return altitude > 0
    ? `${formatDegrees(altitude)} above the horizon`
    : `${formatDegrees(-altitude)} below the horizon`;
}

export function azimuthText(azimuth) {
  return `${formatAzimuth(azimuth)} (${compassPoint(azimuth)})`;
}

export function magnitudeText(magnitude) {
  if (magnitude === null || !Number.isFinite(magnitude)) return 'Not available';
  const rounded = Math.round(magnitude * 10) / 10;
  const value = rounded < 0 ? `${MINUS}${Math.abs(rounded).toFixed(1)}` : rounded.toFixed(1);
  return `Magnitude ${value} (lower is brighter)`;
}

/** A rise or set result: its time, or an honest statement that none was found. */
export function eventText(result, fmt) {
  if (result === null) return 'Couldn’t be calculated';
  if (result.found) return fmt.full(result.date);
  return 'None in the 24 hours after the selected time';
}

export function eventsNote(entry) {
  if (entry.rise === null || entry.set === null || entry.rise.found || entry.set.found) {
    return 'Rise and set are the next ones after the selected time.';
  }
  return entry.altitude > 0
    ? 'It stays above the horizon for the whole 24 hours after the selected time.'
    : 'It stays below the horizon for the whole 24 hours after the selected time.';
}

export function bestText(best, fmt) {
  if (best === null) return 'Couldn’t be calculated';
  if (best.status !== 'found') return 'Not above the horizon in the next 12 hours';
  const degrees = Math.round(best.altitude);
  return `${fmt.full(best.date)}, ${degrees < 1 ? 'less than 1°' : `${degrees}°`} up`;
}

/** Brightness for a catalog object: its catalog magnitude, or an honest note when it has none. */
export function catalogMagnitudeText(magnitude) {
  if (magnitude === null) return 'No single reliable magnitude, so its visibility isn’t assessed';
  return magnitudeText(magnitude);
}

/** The Moon's illuminated fraction as a percentage that never rounds across the 60% limit. */
export function illuminationText(fraction) {
  const percent = fraction * 100;
  const rounded = Math.round(percent);
  if (rounded === 60 && percent !== 60) return `${percent.toFixed(2)}%`;
  return `${rounded}%`;
}

/**
 * What the Bortle filter says about an entry, in plain words.
 * `filter`: bortleFilterState(settings); `status`: bortleVisibility(entry, filter).
 */
export function bortleText(entry, filter, status = bortleVisibility(entry, filter)) {
  if (status.status === 'always') return 'Always listed: the light-pollution filter never hides the Moon or the planets.';
  if (filter.needsClass) return 'Choose your Bortle class in Settings to check this.';
  if (status.status === 'not-filtered') return 'Not checked: the light-pollution filter is off in Settings.';
  const sky = `a Bortle ${filter.bortleClass} sky`;
  if (status.status === 'unassessed') {
    return `Visibility unassessed: there’s no single reliable magnitude for it, so the filter keeps it listed for ${sky} without judging it.`;
  }
  if (status.status === 'too-faint') {
    return `Probably too faint for ${sky} (limits: magnitude ${status.limits.nakedEye.toFixed(1)} by eye, ${status.limits.telescope.toFixed(1)} in a 6-inch telescope), so it’s hidden from the sky list.`;
  }
  const ways = [status.nakedEye ? 'by eye' : null, status.telescope ? 'in a 6-inch telescope' : null].filter(Boolean).join(' and ');
  return `Should be visible ${ways} from ${sky}. That’s an estimate, not a promise: haze, the Moon, and your eyes all matter.`;
}

/**
 * The Moon line for an entry. `moon` is the Moon's own snapshot entry (for its brightness);
 * `when` is 'now' or 'at <time>'.
 */
export function moonText(entry, moonEntry, when) {
  const fraction = moonEntry?.phaseFraction;
  const lit = typeof fraction === 'number' ? `${illuminationText(fraction)} lit` : null;
  if (entry.moon.reason === 'moon-itself') return lit === null ? 'Couldn’t be calculated.' : `${lit} ${when}.`;
  if (entry.moon.reason === 'unknown' || lit === null) return 'Couldn’t be checked.';
  const away = `${formatDegrees(entry.moon.separation)} away`;
  switch (entry.moon.reason) {
    case 'moon-dim': return `No problem: the Moon is only ${lit} ${when} (warnings start above 60%).`;
    case 'moon-down': return `No problem: the Moon (${lit}) is below the horizon ${when}.`;
    case 'target-down': return `Not checked: ${entry.name} is below the horizon ${when}.`;
    case 'far': return `No problem: the Moon is ${lit} but ${away} ${when} (warnings are for less than 30°).`;
    default: return `Moon may wash this out: it’s ${lit} and only ${away} ${when}.`
      + (isDeepSky(entry) ? ' Faint, spread-out objects suffer most, so it’s listed lower in the sky list.' : '');
  }
}

/** The pointing reference in the shape pointingGuidance expects (the stored numbers, unchanged). */
export function guidanceReference(reference) {
  if (reference === null) return null;
  if (reference.mode === 'north') return { mode: 'north' };
  return { mode: 'object', name: reference.body, azimuth: reference.azimuth, altitude: reference.altitude };
}

export function setUpObjectView(ctx) {
  const el = {
    type: byId('object-type'),
    title: byId('object-title'),
    summary: byId('object-summary'),
    missing: byId('object-missing'),
    missingText: byId('object-missing-text'),
    missingLink: byId('object-missing-link'),
    timeSlot: byId('object-time-slot'),
    position: byId('object-position'),
    altitude: byId('object-altitude'),
    azimuth: byId('object-azimuth'),
    magnitude: byId('object-magnitude'),
    events: byId('object-events'),
    rise: byId('object-rise'),
    set: byId('object-set'),
    best: byId('object-best'),
    eventsNote: byId('object-events-note'),
    pointing: byId('object-pointing'),
    when: byId('pointing-when'),
    text: byId('pointing-text'),
    values: byId('pointing-values'),
    baseLabel: byId('pointing-base-label'),
    baseValue: byId('pointing-base-value'),
    tubeLabel: byId('pointing-tube-label'),
    tubeValue: byId('pointing-tube-value'),
    targetRaw: byId('pointing-target-raw'),
    referenceRow: byId('pointing-row-reference'),
    referenceRaw: byId('pointing-reference-raw'),
    note: byId('pointing-note'),
    copy: byId('copy-button'),
    copyStatus: byId('copy-status'),
    setupLink: byId('pointing-setup-link'),
    rebase: byId('object-rebase'),
    rebaseText: byId('rebase-text'),
    rebaseButton: byId('rebase-button'),
    rebaseStatus: byId('rebase-status'),
    about: byId('object-about'),
    aboutNoteRow: byId('object-note-row'),
    aboutNote: byId('object-note'),
    constellationRow: byId('object-constellation-row'),
    constellation: byId('object-constellation'),
    guideRow: byId('object-guide-row'),
    guide: byId('object-guide'),
    visibility: byId('object-visibility'),
    moonLabel: byId('object-moon-label'),
    moon: byId('object-moon'),
  };

  const { references, fmt } = ctx;
  let info = null; // { id, name, target } from ctx.objectInfo, or null
  let copyText = null;

  function showSections(visible) {
    for (const section of [el.timeSlot, el.position, el.events, el.about, el.pointing, el.rebase]) {
      section.hidden = !visible;
    }
  }

  function renderPointing(entry) {
    const selection = ctx.selection();
    const live = isLive(selection);
    const selected = selectedInstant(selection);
    const reference = references.get();
    const guidance = pointingGuidance({ reference: guidanceReference(reference), target: entry });
    const when = live ? 'right now' : `at ${fmt.clock(selected)}`;

    el.when.textContent = live ? 'Now' : `Plan for ${fmt.clock(selected)}`;
    el.setupLink.textContent = reference === null ? 'Set up pointing' : 'Change reference';
    el.values.hidden = guidance.status !== 'ok';
    el.copy.hidden = guidance.status !== 'ok';

    let nextCopyText = null;
    if (guidance.status === 'no-reference') {
      el.text.textContent = 'Set up a pointing reference to get directions for the telescope. The position above works without one.';
      el.note.textContent = '';
    } else if (guidance.status === 'below-horizon') {
      el.text.textContent = `${entry.name} is below the horizon ${when}, so there’s nowhere to point the telescope.`;
      el.note.textContent = entry.state === 'rising' ? `It rises at ${fmt.full(entry.rise.date)}.` : '';
    } else {
      el.text.textContent = `${guidance.base} ${guidance.tube}`;
      el.targetRaw.textContent = formatRawPosition(entry);
      const plan = live ? '' : ` This is a plan for ${fmt.full(selected)}, not where to point right now.`;

      if (guidance.mode === 'north') {
        el.baseLabel.textContent = 'Base turn from North';
        el.baseValue.textContent = Math.round(guidance.azimuthTurn * 10) === 0
          ? '0.0° (facing North)'
          : `${formatSignedDegrees(guidance.azimuthTurn)} (toward ${guidance.azimuthTurn > 0 ? 'East' : 'West'})`;
        el.tubeLabel.textContent = 'Tube angle above level';
        el.tubeValue.textContent = formatDegrees(guidance.altitude);
        el.referenceRow.hidden = true;
        el.note.textContent = `You found True North yourself; the app can’t check it. The base must be reasonably level.${plan}`;
      } else {
        const captured = new Date(reference.capturedAtMs);
        el.baseLabel.textContent = 'ΔAZ (turn the base)';
        el.baseValue.textContent = `${formatSignedDegrees(guidance.deltaAz)} (${guidance.deltaAz > 0 ? 'toward East' : guidance.deltaAz < 0 ? 'toward West' : 'no turn'})`;
        el.tubeLabel.textContent = 'ΔALT (raise or lower the tube)';
        el.tubeValue.textContent = `${formatSignedDegrees(guidance.deltaAlt)} (${guidance.deltaAlt > 0 ? 'raise' : guidance.deltaAlt < 0 ? 'lower' : 'no change'})`;
        el.referenceRow.hidden = false;
        el.referenceRaw.textContent = `${formatRawPosition(reference)} (${reference.body}, confirmed ${fmt.clock(captured)})`;
        el.note.textContent = `Measured from where the telescope pointed when you confirmed ${reference.body} at ${fmt.clock(captured)}. `
          + `${reference.body} slowly drifts across the sky, which doesn’t change these numbers. `
          + `If you move the telescope or re-centre ${reference.body}, confirm a reference again. `
          + `The base must be reasonably level, and the app can’t tell whether the telescope has moved.${plan}`;
      }
      nextCopyText = pointingClipboardText({
        target: entry,
        guidance,
        reference: guidanceReference(reference),
        timeText: fmt.full(selected),
        isPlan: !live,
        referenceTimeText: reference.mode === 'object' ? fmt.full(new Date(reference.capturedAtMs)) : undefined,
      });
    }
    if (nextCopyText !== copyText) el.copyStatus.textContent = '';
    copyText = nextCopyText;
  }

  function renderAbout(entry, when) {
    const fixed = entry.kind === 'fixed';
    el.aboutNoteRow.hidden = !fixed;
    el.constellationRow.hidden = !fixed || entry.constellation === null;
    el.guideRow.hidden = !fixed || entry.anchorStar === null;
    if (fixed) {
      el.aboutNote.textContent = entry.note;
      el.constellation.textContent = entry.constellation ?? '';
      el.guide.textContent = entry.anchorStar ?? '';
    }
    el.visibility.textContent = bortleText(entry, ctx.bortleFilter());
    const moonEntry = findSkyEntry(ctx.snapshot(), 'moon');
    el.moonLabel.textContent = entry.body === 'Moon' ? 'Moon phase' : 'Moonlight';
    el.moon.textContent = moonText(entry, moonEntry, when);
  }

  function renderRebase(entry) {
    const observer = ctx.observer();
    let upNow = false;
    try {
      const now = new Date();
      const position = entry.kind === 'fixed' ? fixedObjectPosition(entry.object, now, observer) : bodyPosition(entry.body, now, observer);
      upNow = position.altitude > 0;
    } catch (error) {
      console.warn('Eye on the Sky: the current position could not be calculated.', error);
    }
    const reference = references.get();
    el.rebaseButton.hidden = !upNow;
    if (!upNow) {
      el.rebaseText.textContent = `${entry.name} is below the horizon right now, so it can’t be centred or used as a reference.`;
    } else if (reference?.mode === 'object' && reference.id === entry.id) {
      el.rebaseText.textContent = `${entry.name} is your current reference, confirmed at ${fmt.clock(new Date(reference.capturedAtMs))}. If you have moved the telescope to re-centre it, tap the button to record the new direction.`;
    } else {
      el.rebaseText.textContent = `Once ${entry.name} is centred in the eyepiece, tap the button. The app records where the telescope is pointing right now, and directions to other objects start from there.`
        + (reference?.mode === 'north' ? ' This replaces True North as your reference.' : '');
    }
  }

  el.copy.addEventListener('click', async () => {
    const text = copyText;
    if (text === null) return;
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      el.copyStatus.textContent = 'Copied the directions.';
    } catch {
      el.copyStatus.textContent = 'Couldn’t copy. This browser blocked it, so select the directions above and copy them yourself.';
    }
  });

  el.rebaseButton.addEventListener('click', () => {
    const observer = ctx.observer();
    if (info === null || observer === null) return;
    const { name } = info;
    const result = references.confirmObject(info.target, observer, new Date());
    if (!result.ok) {
      el.rebaseStatus.textContent = `${name} has just gone below the horizon, so it can’t be used as a reference.`;
      return;
    }
    ctx.showNow();
    const { reference } = result;
    el.rebaseStatus.textContent = `Done. ${name} is now your reference: the telescope direction ${formatRawPosition(reference)} at ${fmt.clock(new Date(reference.capturedAtMs))}. The time is set to now.`;
  });

  return {
    /** A fresh visit: clear messages left from the previous object. */
    reset() {
      el.copyStatus.textContent = '';
      el.rebaseStatus.textContent = '';
      copyText = null;
      ctx.facts.resetObject();
    },
    /** Renders the object with this stable id (a body or catalog id). */
    render(id) {
      info = ctx.objectInfo(id);
      const name = info?.name ?? '';
      el.title.textContent = name;
      document.title = `${name} — Eye on the Sky`;

      const entry = ctx.snapshot() === null ? null : findSkyEntry(ctx.snapshot(), id);
      if (!ctx.hasLocation() || entry === null) {
        const noLocation = !ctx.hasLocation();
        showSections(false);
        ctx.facts.renderObject(null);
        el.type.hidden = true;
        el.summary.textContent = '';
        el.missing.hidden = false;
        el.missingLink.hidden = !noLocation;
        el.missingText.textContent = noLocation
          ? `Set your observing location to see where ${name} is in your sky.`
          : ctx.snapshotError() === null
            ? `${name || 'This object'} isn’t available right now. Go back to the sky list and choose it again.`
            : ctx.errorText(ctx.snapshotError());
        copyText = null;
        return;
      }

      const selection = ctx.selection();
      const when = isLive(selection) ? 'now' : `at ${fmt.clock(selectedInstant(selection))}`;
      el.missing.hidden = true;
      showSections(true);
      el.type.hidden = false;
      el.type.textContent = entry.type;

      if (entry.state === 'up') {
        el.summary.textContent = `${directionCue(entry)} ${when}.`;
      } else if (entry.state === 'rising') {
        el.summary.textContent = `Below the horizon ${when}. Rises at ${fmt.clock(entry.rise.date)}.`;
      } else {
        el.summary.textContent = `Below the horizon ${when}.`;
      }

      el.altitude.textContent = altitudeText(entry.altitude);
      el.azimuth.textContent = azimuthText(entry.azimuth);
      el.magnitude.textContent = entry.kind === 'fixed' ? catalogMagnitudeText(entry.magnitude) : magnitudeText(entry.magnitude);
      el.rise.textContent = eventText(entry.rise, fmt);
      el.set.textContent = eventText(entry.set, fmt);
      el.best.textContent = bestText(entry.best, fmt);
      el.eventsNote.textContent = eventsNote(entry);
      renderAbout(entry, when);
      ctx.facts.renderObject(entry);

      renderPointing(entry);
      renderRebase(entry);
    },
  };
}
