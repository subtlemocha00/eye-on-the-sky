// Pointing setup (#pointing): choose True North or a bright object, centre it, confirm.
// Choosing an object here only selects it; nothing becomes the reference until the user
// taps the confirmation button after centring it.

import { OBSERVABLE_BODIES, observableBodyPositions } from './astro-core.js';
import { directionCue, formatRawPosition } from './pointing.js';

const byId = (id) => document.getElementById(id);

/**
 * Objects the user can centre right now: the Moon and planets above the horizon at the
 * actual current instant (never a future one), highest first.
 */
export function referenceCandidates(observer, now) {
  return observableBodyPositions(now, observer)
    .filter((position) => position.altitude > 0)
    .sort((a, b) => b.altitude - a.altitude || OBSERVABLE_BODIES.indexOf(a.body) - OBSERVABLE_BODIES.indexOf(b.body));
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

  function choiceRow(body) {
    const label = document.createElement('label');
    label.className = 'choice';
    label.dataset.body = body;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'pointing-body';
    input.value = body;
    const text = document.createElement('span');
    text.className = 'choice-text';
    const name = document.createElement('span');
    name.className = 'choice-name';
    name.textContent = body;
    const detail = document.createElement('span');
    detail.className = 'choice-detail';
    text.append(name, detail);
    label.append(input, text);
    return label;
  }

  // Keeps existing rows (and keyboard focus) when the same objects are still up.
  function renderCandidates() {
    const bodies = positions.map((position) => position.body);
    const rows = [...el.candidates.children];
    if (rows.map((row) => row.dataset.body).join() !== bodies.join()) {
      el.candidates.replaceChildren(...bodies.map(choiceRow));
    }
    for (const [index, position] of positions.entries()) {
      const row = el.candidates.children[index];
      row.querySelector('.choice-detail').textContent = `${directionCue(position)} · ${formatRawPosition(position)}`;
      row.querySelector('input').checked = position.body === chosen;
    }
    el.field.hidden = positions.length === 0;
    el.none.hidden = positions.length > 0;
  }

  function renderConfirm() {
    const position = positions.find((item) => item.body === chosen);
    el.confirm.hidden = position === undefined;
    if (position === undefined) return;
    el.stepFind.textContent = `Find ${chosen} in the sky: ${directionCue(position).toLowerCase()}.`;
    el.confirmButton.textContent = `It’s centred — use ${chosen} as my reference`;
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
        positions = referenceCandidates(observer, new Date());
      } catch (error) {
        el.status.textContent = ctx.errorText(error);
      }
    }
    if (!positions.some((position) => position.body === chosen)) chosen = null;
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
    if (chosen === null || observer === null) return;
    const result = references.confirmObject(chosen, observer, new Date());
    if (!result.ok) {
      el.status.textContent = `${chosen} has just gone below the horizon, so it can’t be used. Choose another object or True North.`;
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
