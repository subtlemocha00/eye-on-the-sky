// Development-only astronomy diagnostic. Shows raw calculation results for fixed,
// neutral test observers so they can be checked by eye during development. It runs only
// on a local development origin with ?astroDebug=1, never on the deployed site, and never
// uses the saved location. Removing this file and its two lines in app.js removes it.

import {
  AstronomyError,
  OBSERVABLE_BODIES,
  bodyIllumination,
  bodyPosition,
  createObserver,
} from './astro-core.js';
import { findCulmination, searchRiseSet } from './astro-events.js';
import { searchTwilight } from './twilight.js';
import { formatTimeInZone } from './time-zone.js';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const CULMINATION_WINDOW_HOURS = 12;

// Public observatory sites and fixed instants; not anyone's home location.
const FIXTURES = Object.freeze([
  {
    label: 'Greenwich, London (Northern Hemisphere)',
    latitude: 51.4779,
    longitude: -0.0015,
    elevationMeters: 46,
    timeZone: 'Europe/London',
    instant: '2026-12-22T21:00:00Z',
  },
  {
    label: 'Sydney Observatory (Southern Hemisphere)',
    latitude: -33.8597,
    longitude: 151.2049,
    elevationMeters: 43,
    timeZone: 'Australia/Sydney',
    instant: '2026-12-30T18:00:00Z',
  },
  {
    label: 'Tromsø, midsummer (high latitude: twilight crossings missing)',
    latitude: 69.6492,
    longitude: 18.9553,
    elevationMeters: 0,
    timeZone: 'Europe/Oslo',
    instant: '2026-06-21T12:00:00Z',
  },
]);

/** True only for ?astroDebug=1 on localhost, 127.0.0.1, or [::1]. */
export function diagnosticsRequested(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return LOCAL_HOSTNAMES.has(url.hostname) && url.searchParams.get('astroDebug') === '1';
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function factList(rows) {
  const list = element('dl', 'facts');
  for (const [term, value] of rows) {
    const row = element('div');
    row.append(element('dt', '', term), element('dd', '', value));
    list.append(row);
  }
  return list;
}

const degrees = (value) => `${value.toFixed(4)}°`;

function instantText(date, timeZone) {
  return `${date.toISOString()} · ${formatTimeInZone(date, timeZone)}`;
}

function eventText(event, timeZone) {
  if (event.found) {
    return instantText(event.date, timeZone);
  }
  return `None found in this 24-hour search (${event.searchStart.toISOString()} to ${event.searchEnd.toISOString()})`;
}

function failureText(error) {
  return error instanceof AstronomyError || error instanceof RangeError || error instanceof TypeError
    ? `Calculation failed: ${error.message}`
    : 'Calculation failed.';
}

/** Runs one calculation; a failure is shown in place of the values rather than thrown. */
function attempt(calculate) {
  try {
    return calculate();
  } catch (error) {
    return [['Error', failureText(error)]];
  }
}

function twilightRows(observer, instant, timeZone) {
  const twilight = searchTwilight(observer, instant);
  const rows = [];
  for (const name of ['civil', 'nautical', 'astronomical']) {
    const level = twilight[name];
    rows.push([`${name} dusk (Sun ${level.altitude}°)`, eventText(level.dusk, timeZone)]);
    rows.push([`${name} dawn (Sun ${level.altitude}°)`, eventText(level.dawn, timeZone)]);
  }
  rows.push([
    'Astronomical darkness',
    twilight.darkness.found
      ? `${instantText(twilight.darkness.start, timeZone)} to ${instantText(twilight.darkness.end, timeZone)}`
      : 'No full astronomical darkness in this search',
  ]);
  return rows;
}

function bodyRows(body, observer, instant, timeZone) {
  const position = bodyPosition(body, instant, observer);
  const light = bodyIllumination(body, instant);
  const riseSet = searchRiseSet(body, observer, instant);
  const windowEnd = new Date(instant.getTime() + CULMINATION_WINDOW_HOURS * 3_600_000);
  const best = findCulmination(body, observer, instant, windowEnd);

  return [
    ['Right ascension (of date)', `${position.raHours.toFixed(4)} h`],
    ['Declination (of date)', degrees(position.decDeg)],
    ['Azimuth (0° N, 90° E)', degrees(position.azimuth)],
    ['Altitude (refracted)', degrees(position.altitude)],
    ['Apparent magnitude', light.magnitude.toFixed(2)],
    ['Illuminated fraction (0–1)', light.phaseFraction.toFixed(4)],
    ['Next rise', eventText(riseSet.rise, timeZone)],
    ['Next set', eventText(riseSet.set, timeZone)],
    [
      `Highest in next ${CULMINATION_WINDOW_HOURS} h`,
      best.status === 'found'
        ? `${instantText(best.date, timeZone)} · ALT ${degrees(best.altitude)} · AZ ${degrees(best.azimuth)} (${best.method})`
        : 'Below the horizon for the whole window, so no time is given',
    ],
  ];
}

function fixtureCard(fixture) {
  const card = element('section', 'card');
  card.append(element('h2', '', fixture.label));

  const instant = new Date(fixture.instant);
  card.append(factList([
    ['Latitude', degrees(fixture.latitude)],
    ['Longitude', degrees(fixture.longitude)],
    ['Elevation', `${fixture.elevationMeters} m`],
    ['Instant (UTC)', instant.toISOString()],
    ['Display time zone', fixture.timeZone],
    ['Local time', formatTimeInZone(instant, fixture.timeZone)],
  ]));

  let observer;
  try {
    observer = createObserver(fixture);
  } catch (error) {
    card.append(element('p', 'notice', failureText(error)));
    return card;
  }

  const twilight = element('details', 'term');
  twilight.append(element('summary', '', 'Twilight and darkness'));
  twilight.append(factList(attempt(() => twilightRows(observer, instant, fixture.timeZone))));
  card.append(twilight);

  for (const body of OBSERVABLE_BODIES) {
    const details = element('details', 'term');
    details.append(element('summary', '', body));
    details.append(factList(attempt(() => bodyRows(body, observer, instant, fixture.timeZone))));
    card.append(details);
  }
  return card;
}

/** Appends the diagnostic panel to `host`. Only call after diagnosticsRequested(). */
export function showAstronomyDiagnostics(host) {
  const panel = element('section', 'content');
  panel.id = 'astro-diagnostics';
  panel.setAttribute('aria-label', 'Astronomy diagnostic (development only)');
  panel.append(element(
    'p',
    'notice',
    'Development diagnostic: raw astronomy results for fixed test sites. Shown only on this computer because ?astroDebug=1 is set; it never uses your saved location.',
  ));
  for (const fixture of FIXTURES) {
    panel.append(fixtureCard(fixture));
  }
  host.append(panel);
}
