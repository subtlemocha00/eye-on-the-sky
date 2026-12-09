// The observing views: the time scrubber, the sky list, the pointing-reference status on
// the home screen, and the object, pointing, and sky map views (object-view.js,
// pointing-view.js, sky-map-ui.js).
// Every calculation comes from the pure modules; this file only renders and wires events.

import { AstronomyError, createObserver } from './astro-core.js';
import { DEFAULT_SKY_SORT, SKY_CATEGORIES, SKY_SORTS, bodyFromId, groupSkyEntries, skySnapshot } from './sky.js';
import { directionCue } from './pointing.js';
import { applyBortleFilter, bortleFilterState } from './bortle.js';
import { deprioritizeWashedOut, isDeepSky } from './moon-interference.js';
import { createReferenceStore } from './pointing-reference.js';
import {
  advanceSelection,
  formatOffset,
  isLive,
  rangeEnd,
  rangeStart,
  selectedInstant,
  selectionAtInstant,
  selectionAtMinutes,
  selectionNow,
  sliderMinutes,
  tonightAt10,
} from './time-selection.js';
import { formatClockInZone, formatTimeInZone } from './time-zone.js';
import { setUpObjectView } from './object-view.js';
import { setUpPointingView } from './pointing-view.js';
import { setUpFacts } from './facts-ui.js';
import { setUpSkyMap } from './sky-map-ui.js';

const TICK_MS = 30_000;
const NO_ZONE_TEXT = 'time unknown: set the observing time zone in Settings';

const byId = (id) => document.getElementById(id);

// The catalog groups under the Moon and planets, and the words used in their summaries.
const CATALOG_GROUPS = [
  { key: 'deep-sky', category: 'deepSky', noun: 'deep-sky objects' },
  { key: 'stars', category: 'stars', noun: 'bright stars' },
  { key: 'constellations', category: 'constellations', noun: 'constellations' },
];

const SORT_HINTS = {
  altitude: 'Highest in the sky first. Higher objects are easier to find and look sharper.',
  magnitude: 'Brightest first. Lower magnitude numbers are brighter.',
  best: 'Soonest highest point first, within the next 12 hours.',
};

const TONIGHT_MESSAGES = {
  'passed': 'It’s already past 10 PM tonight, so there’s no 10 PM left in the next 12 hours. The time was not changed.',
  'beyond-range': (when) => `Tonight’s 10 PM (${when}) is more than 12 hours away, so it’s outside the time range. Try again after 10 AM, or move the slider. The time was not changed.`,
  'no-zone': 'Set the observing time zone in Settings to use this. The time was not changed.',
  'no-such-time': 'The clocks skip 10 PM today in the observing time zone, so there’s no 10 PM to show. The time was not changed.',
};

export function setUpObserving() {
  const el = {
    skyCard: byId('sky-card'),
    referenceCard: byId('reference-card'),
    referenceSummary: byId('reference-summary'),
    referenceStatus: byId('reference-status'),
    referenceLink: byId('reference-link'),
    timePanel: byId('time-panel'),
    homeTimeSlot: byId('home-time-slot'),
    objectTimeSlot: byId('object-time-slot'),
    skyMapTimeSlot: byId('skymap-time-slot'),
    timeMode: byId('time-mode'),
    timeValue: byId('time-value'),
    timeRelative: byId('time-relative'),
    slider: byId('time-slider'),
    timeStart: byId('time-start'),
    timeEnd: byId('time-end'),
    timeNow: byId('time-now'),
    timeTonight: byId('time-tonight'),
    timeStatus: byId('time-status'),
    timeZoneNote: byId('time-zone-note'),
    skyError: byId('sky-error'),
    skyResults: byId('sky-results'),
    upTitle: byId('sky-up-title'),
    sort: byId('sky-sort'),
    sortHint: byId('sky-sort-hint'),
    upList: byId('sky-up'),
    upEmpty: byId('sky-up-empty'),
    risingTitle: byId('sky-rising-title'),
    risingList: byId('sky-rising'),
    down: byId('sky-down'),
    catalogStatus: byId('sky-catalog-status'),
    bortleNote: byId('sky-bortle-note'),
    groups: byId('sky-groups'),
  };
  const groupEls = CATALOG_GROUPS.map((group) => ({
    ...group,
    count: byId(`sky-${group.key}-count`),
    up: byId(`sky-${group.key}-up`),
    empty: byId(`sky-${group.key}-empty`),
    moon: byId(`sky-${group.key}-moon`),
    risingTitle: byId(`sky-${group.key}-rising-title`),
    rising: byId(`sky-${group.key}-rising`),
    down: byId(`sky-${group.key}-down`),
    hidden: byId(`sky-${group.key}-hidden`),
  }));

  const references = createReferenceStore();
  let getLocation = () => ({ location: null, timeZone: null, timeZoneSource: null });
  let goBack = () => {};
  let selection = selectionNow(new Date());
  let sortKey = DEFAULT_SKY_SORT;
  let route = { name: '', param: null };
  let observer = null;
  let observerError = null;
  let snapshot = null;
  let snapshotError = null;
  // The exact instant the snapshot was calculated for; the sky map uses the same Date.
  let snapshotInstant = null;
  let frame = 0;
  let started = false;
  // The bundled catalog: loading until app.js hands over the result of loadCatalog.
  let catalog = [];
  let catalogById = new Map();
  let catalogState = { status: 'loading', message: '' };
  let bortleFilter = bortleFilterState(null);

  // ---- Formatting in the observing time zone (never UTC or the device zone by default)

  const fmt = {
    full(date) {
      const { timeZone } = getLocation();
      return timeZone === null ? NO_ZONE_TEXT : formatTimeInZone(date, timeZone);
    },
    clock(date) {
      const { timeZone } = getLocation();
      return timeZone === null ? NO_ZONE_TEXT : formatClockInZone(date, timeZone);
    },
  };

  // ---- Calculation

  function rebuildObserver() {
    const { location } = getLocation();
    observer = null;
    observerError = null;
    if (location === null) return;
    try {
      observer = createObserver(location);
    } catch (error) {
      observerError = error;
    }
  }

  function compute() {
    snapshot = null;
    snapshotError = observerError;
    snapshotInstant = null;
    if (observer === null) return;
    const selected = selectedInstant(selection);
    try {
      snapshot = skySnapshot({
        observer,
        selected,
        rangeStart: rangeStart(selection),
        rangeEnd: rangeEnd(selection),
        catalog,
      });
      snapshotInstant = selected;
    } catch (error) {
      snapshotError = error;
    }
  }

  function errorText(error) {
    if (error instanceof AstronomyError && /not loaded/.test(error.message)) {
      return 'The sky can’t be calculated because the astronomy library didn’t load. Connect to the internet and reload the app once; after that it works offline.';
    }
    return `The sky couldn’t be calculated: ${error.message}`;
  }

  // ---- Shared context for the object and pointing views

  const context = {
    references,
    fmt,
    errorText,
    hasLocation: () => getLocation().location !== null,
    timeZone: () => getLocation().timeZone,
    observer: () => observer,
    snapshot: () => snapshot,
    snapshotError: () => snapshotError,
    snapshotInstant: () => (snapshotInstant === null ? null : new Date(snapshotInstant.getTime())),
    catalog: () => catalog,
    catalogStatus: () => catalogState.status,
    bortleFilter: () => bortleFilter,
    /** Name and reference target for a stable id, or null for an unknown id. */
    objectInfo(id) {
      const body = bodyFromId(id);
      if (body !== null) return { id, name: body, target: body };
      const object = catalogById.get(id);
      return object === undefined ? null : { id, name: object.name, target: object };
    },
    selection: () => selection,
    /** Sets the selected time to the actual current instant. */
    showNow() {
      selection = selectionNow(new Date());
      el.timeStatus.textContent = '';
      render();
    },
    goBack: (fallback) => goBack(fallback),
    /** Asks for a redraw on the next frame (the sky map's data has arrived). */
    requestRender: () => scheduleRender(),
  };

  context.facts = setUpFacts(context);
  const objectView = setUpObjectView(context);
  const pointingView = setUpPointingView(context);
  const skyMapView = setUpSkyMap(context);

  // ---- Time panel

  function renderTime() {
    const live = isLive(selection);
    const selected = selectedInstant(selection);
    el.timeMode.textContent = live ? 'Now' : 'Planned time';
    el.timeValue.textContent = fmt.full(selected);
    el.timeRelative.textContent = live
      ? 'Showing the sky right now. It updates as time passes.'
      : `${formatOffset(selection.offsetMs)} from now. Positions and directions are a plan for this time, not for right now.`;
    el.slider.value = String(sliderMinutes(selection));
    el.slider.style.setProperty('--fill', `${(Number(el.slider.value) / Number(el.slider.max)) * 100}%`);
    el.slider.setAttribute('aria-valuetext', live ? `Now, ${fmt.clock(selected)}` : `${fmt.clock(selected)}, ${formatOffset(selection.offsetMs)}`);
    el.timeStart.textContent = `Now ${fmt.clock(rangeStart(selection))}`;
    el.timeEnd.textContent = `+12 h ${fmt.clock(rangeEnd(selection))}`;

    const { timeZone, timeZoneSource } = getLocation();
    el.timeZoneNote.hidden = timeZoneSource === 'manual';
    el.timeZoneNote.textContent = timeZone === null
      ? 'No observing time zone is set, so clock times can’t be shown. Set it in Settings.'
      : `Times are in your device’s time zone (${timeZone}), which is provisional. If you observe somewhere else, set that place’s zone in Settings.`;
  }

  el.slider.addEventListener('input', () => {
    selection = selectionAtMinutes(advanceSelection(selection, new Date()).selection, Number(el.slider.value));
    el.timeStatus.textContent = '';
    renderTime();
    scheduleRender();
  });

  el.timeNow.addEventListener('click', () => {
    context.showNow();
    el.timeStatus.textContent = 'Showing the sky right now.';
  });

  el.timeTonight.addEventListener('click', () => {
    selection = advanceSelection(selection, new Date()).selection;
    const result = tonightAt10(selection, getLocation().timeZone);
    if (result.ok) {
      selection = selectionAtInstant(selection, result.instant);
      render();
      el.timeStatus.textContent = `Showing tonight at 10 PM (${fmt.full(result.instant)}).`;
      return;
    }
    renderTime();
    const message = TONIGHT_MESSAGES[result.reason];
    el.timeStatus.textContent = typeof message === 'function' ? message(fmt.full(result.instant)) : message;
  });

  // ---- Sky list

  function listItem(entry) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'sky-link';
    link.href = `#object/${entry.id}`;
    const text = document.createElement('span');
    text.className = 'sky-text';
    for (const part of ['sky-name', 'sky-type', 'sky-status', 'sky-next', 'sky-warning']) {
      const span = document.createElement('span');
      span.className = part;
      text.append(span);
    }
    link.append(text);
    link.insertAdjacentHTML('beforeend', '<svg class="button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7"/></svg>');
    item.append(link);
    item.dataset.id = entry.id;
    return item;
  }

  function nextEventText(entry, end) {
    if (entry.state === 'rising') return `Rises at ${fmt.clock(entry.rise.date)}`;
    if (entry.set === null) return 'Setting time unavailable';
    if (entry.set.found && entry.set.date.getTime() <= end.getTime()) return `Sets at ${fmt.clock(entry.set.date)}`;
    return `Stays up past ${fmt.clock(end)}`;
  }

  // Updates items in place and only moves them when the order changes, so focus survives.
  function syncList(list, entries, end) {
    const existing = new Map([...list.children].map((item) => [item.dataset.id, item]));
    const items = entries.map((entry) => {
      const item = existing.get(entry.id) ?? listItem(entry);
      existing.delete(entry.id);
      const [name, type, status, next, warning] = item.querySelector('.sky-text').children;
      name.textContent = entry.name;
      type.textContent = entry.type;
      status.textContent = entry.state === 'up' ? directionCue(entry) : 'Below the horizon';
      next.textContent = nextEventText(entry, end);
      warning.textContent = entry.moon?.applies ? 'Moon may wash this out' : '';
      warning.hidden = !entry.moon?.applies;
      return item;
    });
    for (const item of existing.values()) item.remove();
    const inOrder = items.every((item, index) => list.children[index] === item);
    if (!inOrder) list.append(...items);
  }

  function renderList() {
    const failed = snapshot === null;
    el.skyError.hidden = !failed;
    el.skyResults.hidden = failed;
    if (failed) {
      el.skyError.textContent = snapshotError === null ? '' : errorText(snapshotError);
      return;
    }

    const live = isLive(selection);
    const end = rangeEnd(selection);
    const groups = groupSkyEntries(snapshot.filter(SKY_CATEGORIES.planets), sortKey);
    const when = live ? 'now' : `at ${fmt.clock(selectedInstant(selection))}`;
    const catalogUp = renderCatalogGroups(when, end);

    el.upTitle.textContent = `Above the horizon ${when}`;
    el.sort.hidden = groups.up.length + catalogUp < 2;
    el.sortHint.textContent = SORT_HINTS[sortKey];
    syncList(el.upList, groups.up, end);
    el.upEmpty.hidden = groups.up.length > 0;
    el.upEmpty.textContent = `The Moon and the planets are all below the horizon ${when}.`;

    el.risingTitle.hidden = groups.rising.length === 0;
    syncList(el.risingList, groups.rising, end);

    el.down.hidden = groups.down.length === 0;
    el.down.textContent = `Below the horizon until after ${fmt.clock(end)}: ${groups.down.map((entry) => entry.name).join(', ')}.`;
  }

  function catalogStatusText() {
    if (catalogState.status === 'loading') return 'Loading the stars and deep-sky objects…';
    if (catalogState.status === 'failed') {
      return `${catalogState.message} Only the Moon and planets are shown. Reload the app with a connection to try again.`;
    }
    return '';
  }

  // Renders the catalog groups; returns how many listed catalog objects are up.
  function renderCatalogGroups(when, end) {
    el.catalogStatus.textContent = catalogStatusText();
    el.catalogStatus.hidden = catalogState.status === 'ready';
    el.groups.hidden = catalogState.status !== 'ready';
    el.bortleNote.hidden = !bortleFilter.needsClass;
    el.bortleNote.textContent = bortleFilter.needsClass
      ? 'The light-pollution filter is on, but no Bortle class is chosen, so nothing is hidden. Choose your class in Settings.'
      : '';
    if (catalogState.status !== 'ready') return 0;

    let totalUp = 0;
    for (const group of groupEls) {
      const { shown, hidden } = applyBortleFilter(snapshot.filter(SKY_CATEGORIES[group.category]), bortleFilter);
      const grouped = groupSkyEntries(shown, sortKey);
      const up = deprioritizeWashedOut(grouped.up);
      const washedOut = up.filter((entry) => entry.moon.applies && isDeepSky(entry)).length;
      totalUp += up.length;

      group.count.textContent = `${up.length} up ${when}`;
      syncList(group.up, up, end);
      group.empty.hidden = up.length > 0;
      group.empty.textContent = shown.length === 0 ? `No ${group.noun} are listed for your sky.` : `None of these is above the horizon ${when}.`;
      group.moon.hidden = washedOut === 0;
      group.moon.textContent = washedOut === 0 ? ''
        : `The bright Moon may wash out ${washedOut === 1 ? 'one of these' : `${washedOut} of these`}, so ${washedOut === 1 ? 'it’s' : 'they’re'} listed last.`;
      group.risingTitle.hidden = grouped.rising.length === 0;
      syncList(group.rising, grouped.rising, end);
      group.down.hidden = grouped.down.length === 0;
      group.down.textContent = `Below the horizon until after ${fmt.clock(end)}: ${grouped.down.map((entry) => entry.name).join(', ')}.`;
      group.hidden.hidden = hidden.length === 0;
      group.hidden.textContent = hidden.length === 0 ? ''
        : `Hidden as probably too faint for a Bortle ${bortleFilter.bortleClass} sky: ${hidden.map((entry) => entry.name).join(', ')}.`;
    }
    return totalUp;
  }

  el.sort.addEventListener('change', (event) => {
    if (event.target.name !== 'sky-sort' || !Object.hasOwn(SKY_SORTS, event.target.value)) return;
    sortKey = event.target.value;
    renderList();
  });

  // ---- Reference status on the home screen

  function referenceSummary(reference) {
    if (reference === null) {
      return 'No reference yet. You can browse the sky without one; set it up when you’re at the telescope to get directions.';
    }
    if (reference.mode === 'north') {
      return `True North, confirmed at ${fmt.clock(new Date(reference.confirmedAtMs))}. Directions are given from North.`;
    }
    return `${reference.body}: the telescope direction you confirmed at ${fmt.clock(new Date(reference.capturedAtMs))}. Directions are measured from there.`;
  }

  function renderReference() {
    const reference = references.get();
    el.referenceSummary.textContent = referenceSummary(reference);
    el.referenceLink.textContent = reference === null ? 'Set up pointing' : 'Change reference';
  }

  const REFERENCE_MESSAGES = {
    'north': () => 'True North is now your pointing reference.',
    'object': (reference) => `${reference.body} is now your pointing reference.`,
    'cleared': () => 'The pointing reference was cleared.',
    'location-changed': () => 'Your observing location changed, so the pointing reference was cleared. Set it up again at the telescope.',
  };

  references.subscribe((reference, reason) => {
    el.referenceStatus.textContent = REFERENCE_MESSAGES[reason]?.(reference) ?? '';
    render();
  });

  // ---- Rendering

  function render() {
    if (!started) return;
    if (frame !== 0) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    const hasLocation = getLocation().location !== null;
    el.skyCard.hidden = !hasLocation;
    el.referenceCard.hidden = !hasLocation;
    compute();
    renderTime();
    renderList();
    renderReference();
    context.facts.renderHome();
    if (route.name === 'object') objectView.render(route.param);
    if (route.name === 'pointing') pointingView.render();
    if (route.name === 'skymap') skyMapView.render();
  }

  // Slider input can arrive faster than the screen redraws. Each frame renders the latest
  // selection once, so an older position is never shown after a newer one.
  function scheduleRender() {
    if (frame === 0) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        render();
      });
    }
  }

  function tick() {
    const { selection: next, reachedPlan } = advanceSelection(selection, new Date());
    selection = next;
    render();
    if (reachedPlan) el.timeStatus.textContent = 'The planned time has arrived, so the sky is shown for right now.';
  }

  return {
    /** Wires the location source and router callbacks, then draws everything. */
    start({ location, back }) {
      getLocation = location;
      goBack = back;
      started = true;
      rebuildObserver();
      render();
      window.setInterval(tick, TICK_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') tick();
      });
    },
    /**
     * The result of loadCatalog. Invalid entries were already dropped by validation; a
     * failure leaves the Moon and planets working and says so.
     */
    setCatalog(result) {
      if (result.ok) {
        catalog = [...result.objects];
        catalogById = new Map(catalog.map((object) => [object.id, object]));
        catalogState = { status: 'ready', message: '' };
      } else {
        catalogState = { status: 'failed', message: result.message };
      }
      render();
    },
    /** The result of loadFacts, for “Tell the Kids”. */
    setFacts(result) {
      context.facts.setData(result);
    },
    /** True for an id the object view can show: a body or a loaded catalog object. */
    knownObjectId(id) {
      return context.objectInfo(id) !== null;
    },
    /** The Bortle filter changed in Settings. */
    bortleChanged(filter) {
      bortleFilter = filter;
      render();
    },
    /** Location or time-zone change from Settings. */
    locationChanged({ observerChanged }) {
      if (observerChanged) {
        rebuildObserver();
        references.clear('location-changed');
        context.facts.locationChanged();
      }
      render();
    },
    /** Called by the router whenever the view changes. */
    routeChanged(next) {
      route = next;
      const slots = { object: el.objectTimeSlot, skymap: el.skyMapTimeSlot };
      const slot = slots[route.name] ?? el.homeTimeSlot;
      if (el.timePanel.parentElement !== slot) slot.append(el.timePanel);
      if (route.name === 'object') objectView.reset();
      if (route.name === 'pointing') pointingView.reset();
      if (route.name === 'skymap') skyMapView.reset();
      render();
    },
  };
}
