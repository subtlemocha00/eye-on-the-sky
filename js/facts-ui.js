// “Tell the Kids”: one approved fact at a time, on the home screen and in object details, with
// “Another one”. Choosing the subject, the pool, and the fact is done by fact-selection.js;
// this file only renders and wires events. Fact text is shown exactly as approved.

import { browserStorage } from './storage.js';
import { browserSessionStorage, createSeenFactsHistory } from './fact-history.js';
import { createFactSelector, factSubject, highestVisibleEntry } from './fact-selection.js';
import { isLive, selectedInstant } from './time-selection.js';

const byId = (id) => document.getElementById(id);

/** Plain-language names for the fact categories. */
export const CATEGORY_LABELS = Object.freeze({
  science: 'Science',
  mythology: 'Myths and legends',
  scale: 'Size and distance',
  kids: 'Just for kids',
});

const FIRST_LABEL = 'Show a fact';
const NEXT_LABEL = 'Another one';

/** A name as it reads in a sentence: “the Moon”, otherwise the name unchanged. */
export function subjectPhrase(name) {
  return name === 'Moon' ? 'the Moon' : name;
}

/** Where the fact came from, so it is never presented as being about something it isn't. */
export function factSourceText({ level, poolLabel, subjectName = null }) {
  if (level === 'exact') return `A fact about ${subjectPhrase(poolLabel)}.`;
  if (level === 'constellation') {
    return `There’s no fact about ${subjectPhrase(subjectName)} yet, so here’s one about ${poolLabel}, the constellation it’s in.`;
  }
  return subjectName === null
    ? 'A general space fact.'
    : `There’s no fact about ${subjectPhrase(subjectName)} yet, so here’s a general space fact.`;
}

/**
 * The home screen's subject line. `situation`: 'object' (with `name`), 'nothing-up',
 * 'no-location', or 'no-sky'. `when`: e.g. 'at 9:41 PM' or 'at 10:00 PM, the planned time'.
 */
export function dashboardSubjectText({ situation, name = null, when }) {
  switch (situation) {
    case 'object': return `Highest in your sky ${when}: ${name}.`;
    case 'nothing-up': return `Nothing on the sky list is above the horizon ${when}.`;
    case 'no-location': return 'Set your observing location to get facts about what’s up in your sky.';
    default: return 'The sky couldn’t be worked out just now.';
  }
}

/** Status text for the facts data, or '' when facts can be shown. */
export function factsStatusText(state) {
  if (state.status === 'loading') return 'Loading facts…';
  if (state.status === 'failed') return `${state.message} Reload the app with a connection to try again.`;
  if (state.status === 'empty') return 'There are no facts to show right now.';
  return '';
}

function createPanel(prefix) {
  const el = {
    card: byId(`${prefix}-card`),
    intro: byId(`${prefix}-intro`),
    fact: byId(`${prefix}-fact`),
    status: byId(`${prefix}-status`),
    button: byId(`${prefix}-button`),
  };
  let shown = false;

  function line(className, text) {
    const p = document.createElement('p');
    p.className = className;
    p.textContent = text;
    return p;
  }

  return {
    el,
    clear() {
      shown = false;
      el.fact.replaceChildren();
      delete el.fact.dataset.factId;
      el.button.textContent = FIRST_LABEL;
    },
    /** Shows a selection result, or an honest message when nothing could be chosen. */
    show(result, { subjectText = null, subjectName = null } = {}) {
      const parts = [];
      if (subjectText !== null) parts.push(line('kids-subject', subjectText));
      if (result.ok) {
        parts.push(line('badge kids-category', CATEGORY_LABELS[result.fact.category]));
        parts.push(line('kids-text', result.fact.text));
        parts.push(line('hint kids-source', factSourceText({ level: result.level, poolLabel: result.pool.label, subjectName })));
        el.fact.dataset.factId = result.fact.id;
        shown = true;
        el.button.textContent = NEXT_LABEL;
      } else {
        parts.push(line('card-text', 'There’s no fact to show for this right now.'));
        delete el.fact.dataset.factId;
      }
      el.fact.replaceChildren(...parts);
    },
    availability(state) {
      el.status.textContent = factsStatusText(state);
      el.button.hidden = state.status !== 'ready';
      if (state.status !== 'ready' && shown) this.clear();
    },
  };
}

/**
 * @param ctx the observing context: snapshot(), bortleFilter(), selection(), fmt,
 *   hasLocation(), timeZone().
 */
export function setUpFacts(ctx) {
  const history = createSeenFactsHistory({ storage: browserStorage(), sessionStore: browserSessionStorage() });
  const home = createPanel('kids');
  const object = createPanel('object-kids');
  let state = { status: 'loading', message: '' };
  let selector = null;
  let objectId = null;
  let objectSubject = null;

  function whenText() {
    const selection = ctx.selection();
    const live = isLive(selection);
    if (ctx.timeZone() === null) return live ? 'now' : 'at the planned time';
    const clock = ctx.fmt.clock(live ? new Date() : selectedInstant(selection));
    return live ? `at ${clock}` : `at ${clock}, the planned time`;
  }

  home.el.button.addEventListener('click', () => {
    if (selector === null) return;
    // The subject is chosen by a fixed rule from the sky at the selected time; only the fact is random.
    const snapshot = ctx.snapshot();
    const entry = snapshot === null ? null : highestVisibleEntry(snapshot, ctx.bortleFilter());
    const subject = factSubject(entry);
    let situation = 'object';
    if (!ctx.hasLocation()) situation = 'no-location';
    else if (snapshot === null) situation = 'no-sky';
    else if (subject === null) situation = 'nothing-up';
    const result = selector.next(subject);
    home.show(result, {
      subjectText: dashboardSubjectText({ situation, name: subject?.name ?? null, when: whenText() }),
      subjectName: subject?.name ?? null,
    });
  });

  object.el.button.addEventListener('click', () => {
    if (selector === null || objectSubject === null) return;
    object.show(selector.next(objectSubject), { subjectName: objectSubject.name });
  });

  return {
    /** The result of loadFacts. A failure or an empty set shows a message, never a blank fact. */
    setData(result) {
      if (result.ok && result.facts.length > 0) {
        selector = createFactSelector({ pools: result.pools, history });
        state = { status: 'ready', message: '' };
      } else {
        selector = null;
        state = result.ok ? { status: 'empty', message: '' } : { status: 'failed', message: result.message };
      }
      home.availability(state);
      object.availability(state);
    },
    renderHome() {
      home.availability(state);
    },
    /**
     * Object details: the card for this sky entry (hidden when there is no entry, or for anything
     * that can't have a fact). A fact already shown stays until another object is opened.
     */
    renderObject(entry) {
      const subject = entry === null ? null : factSubject(entry);
      object.el.card.hidden = subject === null;
      if (subject === null) return;
      if (subject.id !== objectId) {
        objectId = subject.id;
        object.clear();
      }
      objectSubject = subject;
      object.el.intro.textContent = `A short fact about ${subjectPhrase(subject.name)} to read aloud.`;
      object.availability(state);
    },
    /** A fresh visit to object details. */
    resetObject() {
      objectId = null;
      objectSubject = null;
      object.clear();
    },
    /** The home fact named the highest object for the old place, so it is cleared. */
    locationChanged() {
      home.clear();
    },
  };
}
