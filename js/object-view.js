// Object details (#object/<id>): position and events at the selected instant, pointing
// directions for the active reference, copy-to-clipboard, and "use as my reference".

import { bodyPosition } from './astro-core.js';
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
  };

  const { references, fmt } = ctx;
  let body = null;
  let copyText = null;

  function showSections(visible) {
    for (const section of [el.timeSlot, el.position, el.events, el.pointing, el.rebase]) {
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

  function renderRebase(entry) {
    const observer = ctx.observer();
    let upNow = false;
    try {
      upNow = bodyPosition(entry.body, new Date(), observer).altitude > 0;
    } catch (error) {
      console.warn('Eye on the Sky: the current position could not be calculated.', error);
    }
    const reference = references.get();
    el.rebaseButton.hidden = !upNow;
    if (!upNow) {
      el.rebaseText.textContent = `${entry.name} is below the horizon right now, so it can’t be centred or used as a reference.`;
    } else if (reference?.mode === 'object' && reference.body === entry.body) {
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
    if (body === null || observer === null) return;
    const result = references.confirmObject(body, observer, new Date());
    if (!result.ok) {
      el.rebaseStatus.textContent = `${body} has just gone below the horizon, so it can’t be used as a reference.`;
      return;
    }
    ctx.showNow();
    const { reference } = result;
    el.rebaseStatus.textContent = `Done. ${body} is now your reference: the telescope direction ${formatRawPosition(reference)} at ${fmt.clock(new Date(reference.capturedAtMs))}. The time is set to now.`;
  });

  return {
    /** A fresh visit: clear messages left from the previous object. */
    reset() {
      el.copyStatus.textContent = '';
      el.rebaseStatus.textContent = '';
      copyText = null;
    },
    render(nextBody) {
      body = nextBody;
      el.title.textContent = body ?? '';
      document.title = `${body} — Eye on the Sky`;

      if (!ctx.hasLocation() || ctx.snapshot() === null) {
        const noLocation = !ctx.hasLocation();
        showSections(false);
        el.type.hidden = true;
        el.summary.textContent = '';
        el.missing.hidden = false;
        el.missingLink.hidden = !noLocation;
        el.missingText.textContent = noLocation
          ? `Set your observing location to see where ${body} is in your sky.`
          : ctx.errorText(ctx.snapshotError());
        copyText = null;
        return;
      }

      const entry = ctx.snapshot().find((item) => item.body === body);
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
      el.magnitude.textContent = magnitudeText(entry.magnitude);
      el.rise.textContent = eventText(entry.rise, fmt);
      el.set.textContent = eventText(entry.set, fmt);
      el.best.textContent = bestText(entry.best, fmt);
      el.eventsNote.textContent = eventsNote(entry);

      renderPointing(entry);
      renderRebase(entry);
    },
  };
}
