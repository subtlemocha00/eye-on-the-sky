// Pointing setup (#pointing): choose True North or a bright object, centre it, confirm.
// Choosing an object here only selects it; nothing becomes the reference until the user
// taps the confirmation button after centring it.

import { OBSERVABLE_BODIES, bodyIllumination, bodyPosition } from './astro-core.js';
import { fixedObjectPosition } from './fixed-objects.js';
import { directionCue, formatRawPosition } from './pointing.js';

const byId = (id) => document.getElementById(id);

/** Alignment targets must be easy to pick out by eye: magnitude 4.0 or brighter. */
export const ALIGNMENT_MAX_MAGNITUDE = 4.0;

/** Below this altitude a target is still offered but marked low (haze, trees, buildings). */
export const MARGINAL_ALTITUDE_DEG = 15;

/** The most alignment targets offered at once, so the choice stays simple. */
export const MAX_ALIGNMENT_TARGETS = 8;

function brightness(body, now) {
  try {
    return bodyIllumination(body, now).magnitude;
  } catch {
    return null; // Brightness unknown: it is not offered, since it can't be shown to be bright.
  }
}

// Non-marginal first, brightest first (then higher); marginal ones after, highest first.
// The id breaks any remaining tie, so the order is always the same for the same sky.
function compareCandidates(a, b) {
  if (a.marginal !== b.marginal) return a.marginal ? 1 : -1;
  const byLook = a.marginal
    ? b.altitude - a.altitude || a.magnitude - b.magnitude
    : a.magnitude - b.magnitude || b.altitude - a.altitude;
  return byLook || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Alignment Targets: bright objects the user can identify by eye and centre right now, at the
 * actual current instant `now` (a reference can only be confirmed now, never at a planned time).
 * Candidates are the Moon and planets, plus catalog objects of type 'star' marked naked-eye,
 * each with a magnitude of ALIGNMENT_MAX_MAGNITUDE or brighter and above the horizon. Never
 * the Sun, deep-sky objects, or constellation guide stars.
 * @returns {{ id: string, kind: 'body'|'fixed', name: string, label: string,
 *   target: string|object, azimuth: number, altitude: number, magnitude: number,
 *   marginal: boolean }[]}  at most MAX_ALIGNMENT_TARGETS, in a fixed ranked order.
 *   target: what to pass to the reference store (a body name or the catalog object).
 */
export function referenceCandidates(observer, now, catalog = []) {
  const candidates = [];
  for (const body of OBSERVABLE_BODIES) {
    const position = bodyPosition(body, now, observer);
    const magnitude = brightness(body, now);
    candidates.push({
      id: body.toLowerCase(), kind: 'body', name: body, label: body === 'Moon' ? 'Moon' : 'Planet', target: body,
      azimuth: position.azimuth, altitude: position.altitude, magnitude,
    });
  }
  for (const object of catalog) {
    if (object.type !== 'star' || object.nakedEye !== true || object.mag === null || object.mag > ALIGNMENT_MAX_MAGNITUDE) continue;
    const position = fixedObjectPosition(object, now, observer);
    candidates.push({
      id: object.id, kind: 'fixed', name: object.name, label: 'Star', target: object,
      azimuth: position.azimuth, altitude: position.altitude, magnitude: object.mag,
    });
  }
  return candidates
    .filter((item) => item.altitude > 0 && item.magnitude !== null && item.magnitude <= ALIGNMENT_MAX_MAGNITUDE)
    .map((item) => ({ ...item, marginal: item.altitude < MARGINAL_ALTITUDE_DEG }))
    .sort(compareCandidates)
    .slice(0, MAX_ALIGNMENT_TARGETS);
}

export function setUpPointingView(ctx) {
  const el = {
    missing: byId('pointing-missing'),
    currentCard: byId('pointing-current-card'),
    currentTitle: byId('pointing-current-title'),
    current: byId('pointing-current'),
    clear: byId('pointing-clear'),
    status: byId('pointing-status'),
    northCard: byId('pointing-north-card'),
    north: byId('pointing-north'),
    objectCard: byId('pointing-object-card'),
    field: byId('pointing-candidates-field'),
    candidates: byId('pointing-candidates'),
    none: byId('pointing-no-candidates'),
    confirm: byId('pointing-confirm'),
    stepFind: byId('pointing-step-find'),
    confirmButton: byId('pointing-confirm-button'),
  };

  const { references, fmt } = ctx;
  let chosen = null;
  let positions = [];

  function currentText(reference) {
    if (reference === null) return 'None yet. Choose one of the options below when you’re at the telescope.';
    if (reference.mode === 'north') {
      return `True North, confirmed at ${fmt.full(new Date(reference.confirmedAtMs))}.`;
    }
    return `${reference.body}. The telescope direction recorded at ${fmt.full(new Date(reference.capturedAtMs))} was ${formatRawPosition(reference)}. It stays fixed until you confirm a new reference.`;
  }

  function choiceRow(candidate) {
    const label = document.createElement('label');
    label.className = 'choice';
    label.dataset.id = candidate.id;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'pointing-body';
    input.value = candidate.id;
    const text = document.createElement('span');
    text.className = 'choice-text';
    const name = document.createElement('span');
    name.className = 'choice-name';
    name.textContent = candidate.name;
    const detail = document.createElement('span');
    detail.className = 'choice-detail';
    const low = document.createElement('span');
    low.className = 'choice-warning';
    text.append(name, detail, low);
    label.append(input, text);
    return label;
  }

  // Keeps existing rows (and keyboard focus) when the same objects are still offered.
  function renderCandidates() {
    const ids = positions.map((candidate) => candidate.id);
    const rows = [...el.candidates.children];
    if (rows.map((row) => row.dataset.id).join() !== ids.join()) {
      el.candidates.replaceChildren(...positions.map(choiceRow));
    }
    for (const [index, candidate] of positions.entries()) {
      const row = el.candidates.children[index];
      // The raw position stays on one line, so “AZ” is never separated from its value, and the
      // separator before it stays with the cue's last word, so a line never starts with “·”.
      const cue = directionCue(candidate);
      const cut = cue.lastIndexOf(' ') + 1;
      const lastWord = document.createElement('span');
      lastWord.className = 'nowrap';
      lastWord.textContent = `${cue.slice(cut)} ·`;
      const raw = document.createElement('span');
      raw.className = 'nowrap';
      raw.textContent = formatRawPosition(candidate);
      row.querySelector('.choice-detail').replaceChildren(`${candidate.label} · ${cue.slice(0, cut)}`, lastWord, ' ', raw);
      const low = row.querySelector('.choice-warning');
      low.hidden = !candidate.marginal;
      low.textContent = candidate.marginal ? 'Low in the sky: haze, trees, or buildings may hide it' : '';
      row.querySelector('input').checked = candidate.id === chosen;
    }
    el.field.hidden = positions.length === 0;
    el.none.hidden = positions.length > 0;
  }

  const chosenCandidate = () => positions.find((item) => item.id === chosen);

  function renderConfirm() {
    const candidate = chosenCandidate();
    el.confirm.hidden = candidate === undefined;
    if (candidate === undefined) return;
    el.stepFind.textContent = `Find ${candidate.name} in the sky: ${directionCue(candidate).toLowerCase()}.`;
    el.confirmButton.textContent = `It’s centred — use ${candidate.name} as my reference`;
  }

  function render() {
    const observer = ctx.observer();
    const hasLocation = ctx.hasLocation();
    el.missing.hidden = hasLocation;
    for (const card of [el.currentCard, el.northCard, el.objectCard]) card.hidden = !hasLocation;
    if (!hasLocation) return;

    const reference = references.get();
    el.current.textContent = currentText(reference);
    el.clear.hidden = reference === null;

    positions = [];
    if (observer !== null) {
      try {
        positions = referenceCandidates(observer, new Date(), ctx.catalog());
      } catch (error) {
        el.status.textContent = ctx.errorText(error);
      }
    }
    if (chosenCandidate() === undefined) chosen = null;
    renderCandidates();
    renderConfirm();
  }

  el.candidates.addEventListener('change', (event) => {
    if (event.target.name !== 'pointing-body') return;
    chosen = event.target.value;
    el.status.textContent = '';
    renderConfirm();
  });

  el.confirmButton.addEventListener('click', () => {
    const observer = ctx.observer();
    const candidate = chosenCandidate();
    if (candidate === undefined || observer === null) return;
    const result = references.confirmObject(candidate.target, observer, new Date());
    if (!result.ok) {
      el.status.textContent = `${candidate.name} has just gone below the horizon, so it can’t be used. Choose another object or True North.`;
      render();
      return;
    }
    chosen = null;
    ctx.showNow();
    ctx.goBack('');
  });

  el.north.addEventListener('click', () => {
    references.useNorth(new Date());
    chosen = null;
    ctx.goBack('');
  });

  el.clear.addEventListener('click', () => {
    references.clear('cleared');
    el.status.textContent = 'The reference was cleared. Directions are off until you set a new one.';
    // The Clear button is now hidden, so keep keyboard focus in this card.
    el.currentTitle.focus();
  });

  return {
    reset() {
      chosen = null;
      el.status.textContent = '';
    },
    render,
  };
}
