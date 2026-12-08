// The home screen's Tonight and Weather outlook cards. Darkness and the Moon come from the
// P2 calculations; the weather from weather-controller.js. The two are independent: a weather
// failure never hides the darkness times, and the time scrubber never touches either card.

import { AstronomyError, bodyIllumination, createObserver } from './astro-core.js';
import { evaluateDew, evaluateWeather, eveningWindow, weatherTimeZone } from './outlook.js';
import { createWeatherController } from './weather-controller.js';
import { formatAge, weatherAgeMinutes } from './weather-cache.js';
import { formatClockInZone, formatTimeInZone } from './time-zone.js';

const TICK_MS = 60_000;
/** Data younger than this, fetched in this session, may be called current. */
const CURRENT_FOR_MINUTES = 60;

const byId = (id) => document.getElementById(id);

const VERDICTS = {
  'clear': 'Clear skies',
  'partly-cloudy': 'Partly cloudy',
  'stay-inside': 'Stay inside',
};

const WINDOW_REASONS = {
  'no-zone': 'Set the observing time zone in Settings to check tonight’s forecast.',
  'no-dusk': 'It doesn’t get astronomically dark tonight here, so there’s no dusk-to-midnight window to check.',
  'dusk-after-midnight': 'It doesn’t get astronomically dark until after midnight, so there’s no dusk-to-midnight window to check.',
  'astronomy': 'Tonight’s darkness couldn’t be calculated, so the evening forecast can’t be checked.',
};

const COVERAGE_REASONS = {
  'window-too-short': 'Tonight’s dusk-to-midnight window is shorter than one forecast hour, so there’s nothing to check.',
  'outside-forecast': 'This forecast doesn’t cover tonight. Refresh for a newer one.',
};

const FAILURE_TEXT = {
  'offline': 'This device is offline.',
  'network': 'The weather service couldn’t be reached.',
  'timeout': 'The weather service didn’t answer within 8 seconds.',
};

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const tenths = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

function failureText(result) {
  return FAILURE_TEXT[result.reason] ?? result.message;
}

// A calendar date such as "Tue, Dec 22". It names a day, not an instant, so it is written
// out from the date's own numbers (a UTC date at noon is just a container for them).
const dateFormat = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
function calendarDateText({ year, month, day }) {
  return dateFormat.format(new Date(Date.UTC(year, month - 1, day, 12)));
}

export function setUpTonight() {
  const el = {
    tonightCard: byId('tonight-card'),
    darknessLabel: byId('darkness-label'),
    darknessValue: byId('darkness-value'),
    darknessNote: byId('darkness-note'),
    twilightDetails: byId('twilight-details'),
    twilightList: byId('twilight-list'),
    moon: byId('moon-text'),
    skyJump: byId('sky-jump'),
    skyTitle: byId('sky-title'),
    weatherCard: byId('weather-card'),
    window: byId('outlook-window'),
    verdict: byId('outlook-verdict'),
    reason: byId('outlook-reason'),
    dew: byId('dew-text'),
    conditions: byId('conditions'),
    conditionsTitle: byId('conditions-title'),
    cloud: byId('current-cloud'),
    temperature: byId('current-temperature'),
    precipitationLabel: byId('current-precipitation-label'),
    precipitation: byId('current-precipitation'),
    humidity: byId('current-humidity'),
    wind: byId('current-wind'),
    freshness: byId('weather-freshness'),
    zoneNote: byId('weather-zone-note'),
    status: byId('weather-status'),
    refresh: byId('weather-refresh'),
  };

  let getLocation = () => ({ location: null, timeZone: null, timeZoneSource: null });
  let started = false;
  let lastAnnounced = null;
  const windows = new Map();

  const weather = createWeatherController({ onChange: (state) => { announce(state); render(); } });

  // ---- Darkness and twilight (astronomy only)

  // Tonight's window depends only on the observer, the zone, and the zone's calendar date, so
  // it is recalculated only when one of those changes (at most two zones are in use).
  function computeTonight(location, timeZone, now) {
    const key = JSON.stringify([location.latitude, location.longitude, location.elevationMeters, timeZone,
      timeZone === null ? null : new Intl.DateTimeFormat('en-CA', { timeZone }).format(now)]);
    if (!windows.has(key)) {
      if (windows.size >= 2) windows.clear();
      try {
        windows.set(key, { window: eveningWindow({ observer: createObserver(location), timeZone, now }), error: null });
      } catch (error) {
        windows.set(key, { window: null, error });
      }
    }
    return windows.get(key);
  }

  function eventTime(result, zone) {
    return result.found ? formatClockInZone(result.date, zone) : 'None in the 24 hours searched';
  }

  function renderDarkness(result, timeZone, timeZoneSource) {
    el.twilightDetails.hidden = true;
    if (result.error !== null) {
      el.darknessValue.textContent = 'Not available';
      el.darknessNote.textContent = result.error instanceof AstronomyError && /not loaded/.test(result.error.message)
        ? 'The astronomy library didn’t load. Connect to the internet and reload the app once; after that it works offline.'
        : `Darkness couldn’t be calculated: ${result.error.message}`;
      return;
    }
    const win = result.window;
    if (timeZone === null || win.twilight === undefined) {
      el.darknessValue.textContent = 'Time zone not set';
      el.darknessNote.textContent = 'Set the observing time zone in Settings to see tonight’s darkness times.';
      return;
    }

    const { twilight } = win;
    const { dusk, dawn } = twilight.astronomical;
    const night = `The night of ${calendarDateText(win.date)}`;
    const zoneText = `Times are in ${timeZone}${timeZoneSource === 'device' ? ' (device time zone, provisional)' : ''}.`;
    if (twilight.darkness.found) {
      el.darknessValue.textContent = `${formatClockInZone(dusk.date, timeZone)} to ${formatClockInZone(dawn.date, timeZone)}`;
      el.darknessNote.textContent = `${night}, while the Sun is more than 18° below the horizon. ${zoneText}`;
    } else if (dusk.found) {
      el.darknessValue.textContent = `From ${formatClockInZone(dusk.date, timeZone)}`;
      el.darknessNote.textContent = `${night}. The end of darkness wasn’t found in the 24 hours after it begins, so the full window can’t be shown. ${zoneText}`;
    } else {
      el.darknessValue.textContent = 'No full darkness tonight';
      el.darknessNote.textContent = `${night}: the Sun doesn’t get 18° below the horizon here, so the sky never gets fully dark.`;
    }

    const rows = [
      ['Civil dusk (6° below)', twilight.civil.dusk],
      ['Nautical dusk (12° below)', twilight.nautical.dusk],
      ['Astronomical dusk (18° below)', twilight.astronomical.dusk],
      ['Astronomical dawn', twilight.astronomical.dawn],
      ['Nautical dawn', twilight.nautical.dawn],
      ['Civil dawn', twilight.civil.dawn],
    ];
    el.twilightList.replaceChildren(...rows.map(([label, event]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = eventTime(event, timeZone);
      row.append(dt, dd);
      return row;
    }));
    el.twilightDetails.hidden = false;
  }

  function renderMoon(now) {
    try {
      const { phaseFraction } = bodyIllumination('Moon', now);
      el.moon.textContent = `Moon: ${Math.round(phaseFraction * 100)}% lit right now`;
    } catch {
      el.moon.textContent = 'Moon: illumination not available';
    }
  }

  // ---- Weather

  function zoneLabel(zone) {
    if (zone.source === 'provider') {
      return `No observing time zone is set, so weather times use ${zone.timeZone}, the zone the forecast service gave for these coordinates. It’s used for the weather only.`;
    }
    if (zone.source === null) {
      return 'No observing time zone is set, so forecast times can’t be shown. Set it in Settings.';
    }
    return '';
  }

  function renderOutlook(state, zone, result) {
    const forecast = state.data?.forecast ?? null;
    el.window.hidden = true;
    el.verdict.removeAttribute('data-tier');
    el.dew.removeAttribute('data-risk');

    if (forecast === null) {
      el.verdict.textContent = state.pending ? 'Checking the forecast…' : 'Weather unavailable';
      el.reason.textContent = state.pending ? '' : 'There’s no saved forecast for this location yet.';
      el.dew.textContent = '';
      return;
    }

    let win = null;
    let windowReason = null;
    if (zone.timeZone === null) {
      windowReason = 'no-zone';
    } else if (zone.source === 'observing') {
      if (result.error !== null) windowReason = 'astronomy';
      else if (!result.window.ok) windowReason = result.window.reason;
      else win = result.window;
    } else {
      // Provider zone (weather only): the same window, worked out in that zone.
      const provider = computeTonight(getLocation().location, zone.timeZone, new Date());
      if (provider.error !== null) windowReason = 'astronomy';
      else if (!provider.window.ok) windowReason = provider.window.reason;
      else win = provider.window;
    }

    if (win === null) {
      el.verdict.textContent = 'Evening outlook unavailable';
      el.reason.textContent = WINDOW_REASONS[windowReason];
      el.dew.textContent = 'Dew risk unavailable without an evening window.';
      return;
    }

    el.window.hidden = false;
    el.window.textContent = `Dusk to midnight · ${formatClockInZone(win.start, zone.timeZone)}–${formatClockInZone(win.end, zone.timeZone)}`;

    const outlook = evaluateWeather(forecast.hourly, win);
    if (outlook.status === 'ok') {
      el.verdict.textContent = VERDICTS[outlook.tier];
      el.verdict.dataset.tier = outlook.tier;
      el.reason.textContent = `Average cloud ${whole.format(outlook.meanCloudCover)}%, and at most a ${whole.format(outlook.maxPrecipitationProbability)}% chance of rain or snow in any hour.`;
    } else {
      el.verdict.textContent = 'Evening outlook unavailable';
      el.reason.textContent = outlook.reason === 'incomplete'
        ? `The forecast is missing too many hours of tonight’s window (${outlook.coverage.valid} of ${outlook.coverage.expected} usable), so no recommendation is given.`
        : COVERAGE_REASONS[outlook.reason];
    }

    const dew = evaluateDew(forecast.hourly, win);
    el.dew.dataset.risk = dew.status !== 'ok' ? 'unavailable' : dew.warning ? 'warning' : 'low';
    if (dew.status !== 'ok') {
      el.dew.textContent = 'Dew risk unavailable: the forecast doesn’t have enough temperature and humidity hours for tonight’s window.';
    } else if (dew.warning) {
      el.dew.textContent = `Dew risk: the air comes within ${tenths.format(dew.minSpreadC)} °C of its dew point (around ${formatClockInZone(dew.minSpreadAt, zone.timeZone)}). Mirrors and eyepieces may fog, and glass can get colder than the air, so cover them between looks.`;
    } else {
      el.dew.textContent = `Low dew risk: the air stays at least ${tenths.format(dew.minSpreadC)} °C above its dew point. Glass can still cool below the air temperature, so this isn’t a promise.`;
    }
  }

  const valueText = (value, format) => (value === null ? 'Not available' : format(value));

  function renderConditions(state, zone, now) {
    const data = state.data;
    el.conditions.hidden = data === null;
    if (data === null) return;
    const { current } = data.forecast;
    const age = weatherAgeMinutes(data.fetchedAt, now);
    const isCurrent = data.origin === 'network' && age < CURRENT_FOR_MINUTES;
    const reported = zone.timeZone === null ? '' : ` at ${formatClockInZone(new Date(current.time), zone.timeZone)}`;
    el.conditionsTitle.textContent = isCurrent
      ? 'Current conditions'
      : `Conditions${reported} (${data.origin === 'cache' ? 'saved' : 'not current'})`;
    el.cloud.textContent = valueText(current.cloudCover, (v) => `${whole.format(v)}%`);
    el.temperature.textContent = valueText(current.temperatureC, (v) => `${number.format(v)} °C`);
    el.precipitationLabel.textContent = `Precipitation, last ${Math.round(current.intervalSeconds / 60)} min`;
    el.precipitation.textContent = valueText(current.precipitationMm, (v) => `${number.format(v)} mm`);
    el.humidity.textContent = valueText(current.relativeHumidity, (v) => `${whole.format(v)}%`);
    el.wind.textContent = valueText(current.windSpeedKmh, (v) => `${whole.format(v)} km/h`);
  }

  function renderFreshness(state, zone, now) {
    const data = state.data;
    if (data === null) {
      el.freshness.textContent = '';
      return;
    }
    const age = formatAge(weatherAgeMinutes(data.fetchedAt, now));
    const clock = zone.timeZone === null ? '' : ` (${formatTimeInZone(data.fetchedAt, zone.timeZone)})`;
    if (data.origin === 'cache') {
      el.freshness.textContent = `Saved forecast, downloaded ${age}${clock}. It isn’t live.`;
    } else if (weatherAgeMinutes(data.fetchedAt, now) < CURRENT_FOR_MINUTES) {
      el.freshness.textContent = `Updated ${age}${clock}.`;
    } else {
      el.freshness.textContent = `Last updated ${age}${clock}. Refresh for a newer forecast.`;
    }
  }

  function renderRefresh(state) {
    el.refresh.setAttribute('aria-disabled', String(state.pending));
    el.refresh.textContent = state.pending ? 'Updating…' : 'Refresh weather';
  }

  // Status messages are spoken by screen readers, so they change only when something happens.
  function announce(state) {
    let message = '';
    const result = state.lastResult;
    if (state.pending) {
      message = state.data === null ? 'Getting the forecast…' : 'Checking for a newer forecast…';
    } else if (result?.ok === true) {
      message = state.saved === false
        ? 'Weather updated. It couldn’t be saved on this device, so it won’t be available offline.'
        : 'Weather updated.';
    } else if (result?.ok === false) {
      const why = failureText(result);
      message = state.data === null
        ? `Couldn’t get the weather: ${why} The sky list and darkness times still work.`
        : `Couldn’t update the weather: ${why} Showing the ${state.data.origin === 'cache' ? 'saved' : 'last'} forecast, downloaded ${formatAge(weatherAgeMinutes(state.data.fetchedAt, new Date()))}.`;
    }
    if (message !== lastAnnounced) {
      el.status.textContent = message;
      lastAnnounced = message;
    }
  }

  // ---- Rendering

  function render() {
    if (!started) return;
    const { location, timeZone, timeZoneSource } = getLocation();
    const hasLocation = location !== null;
    el.tonightCard.hidden = !hasLocation;
    el.weatherCard.hidden = !hasLocation;
    if (!hasLocation) return;

    const now = new Date();
    const result = computeTonight(location, timeZone, now);
    renderDarkness(result, timeZone, timeZoneSource);
    renderMoon(now);

    const state = weather.state();
    const zone = weatherTimeZone(timeZone, state.data?.forecast ?? null);
    el.zoneNote.hidden = zone.source === 'observing';
    el.zoneNote.textContent = zoneLabel(zone);
    renderOutlook(state, zone, result);
    renderConditions(state, zone, now);
    renderFreshness(state, zone, now);
    renderRefresh(state);
  }

  el.refresh.addEventListener('click', () => {
    if (!weather.refresh()) {
      el.status.textContent = 'The weather is already updating.';
      lastAnnounced = el.status.textContent;
    }
  });

  el.skyJump.addEventListener('click', () => {
    el.skyTitle.scrollIntoView({ block: 'start' });
    el.skyTitle.focus({ preventScroll: true });
  });

  return {
    /** Wires the location source, shows the cards, and asks for the forecast once. */
    start({ location }) {
      getLocation = location;
      started = true;
      weather.setLocation(getLocation().location);
      render();
      window.setInterval(render, TICK_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') render();
      });
      // A failed request is tried again once when the connection comes back.
      window.addEventListener('online', () => {
        if (weather.state().lastResult?.ok === false) weather.refresh();
      });
    },
    /** Location or time-zone change from Settings. Only new coordinates fetch new weather. */
    locationChanged() {
      weather.setLocation(getLocation().location);
      render();
    },
  };
}
