// When to ask for the forecast, and what to show meanwhile. Network first, with the last
// good saved forecast as the fallback. A request is made only when the observing
// coordinates change (including the first location of the session), when the user taps
// Refresh, or when the connection returns after a failure: never for a time change, a view
// change, or a redraw. At most one request runs at a time. No DOM.

import { browserStorage } from './storage.js';
import { requestForecast } from './weather.js';
import {
  createWeatherRecord,
  loadWeatherRecord,
  saveWeatherRecord,
  sameWeatherRequest,
  weatherRequestKey,
} from './weather-cache.js';

/**
 * @typedef {{
 *   location: object|null,          the saved observing location in use
 *   data: { forecast: object, fetchedAt: Date, origin: 'network' | 'cache' } | null,
 *   pending: boolean,               a request is running
 *   lastResult: null | { ok: true } | { ok: false, reason: string, message: string },
 *   saved: boolean|null,            whether the last good reply could be stored
 *   cacheStatus: string|null,       what loading the saved forecast found
 * }} WeatherState
 */

export function createWeatherController({
  request = requestForecast,
  storage = browserStorage,
  onChange = () => {},
} = {}) {
  const state = { location: null, data: null, pending: false, lastResult: null, saved: null, cacheStatus: null };
  let active = null; // the running request: { location, cancel }

  const snapshot = () => ({ ...state });
  const changed = () => onChange(snapshot());

  function cancelActive() {
    if (active !== null) {
      active.cancel();
      active = null;
    }
    state.pending = false;
  }

  async function run() {
    const location = state.location;
    const handle = request(location);
    const ticket = { location, cancel: handle.cancel };
    active = ticket;
    state.pending = true;
    changed();

    const result = await handle.promise;
    if (active !== ticket) return; // superseded by a newer location or request
    active = null;
    state.pending = false;
    if (result.ok) {
      state.data = { forecast: result.forecast, fetchedAt: result.fetchedAt, origin: 'network' };
      state.saved = saveWeatherRecord(storage(), createWeatherRecord({ location, source: result.source, fetchedAt: result.fetchedAt }));
      state.lastResult = { ok: true };
    } else {
      // The last good data stays on screen and in storage; a failure never replaces it.
      state.lastResult = { ok: false, reason: result.reason, message: result.message };
    }
    changed();
  }

  return {
    state: snapshot,

    /**
     * The observing location (a P1 record, or null). Loads the saved forecast for it and asks
     * for a new one, but only when the request coordinates differ from the current ones; a
     * time-zone-only change does nothing here.
     */
    setLocation(location) {
      if (location === null) {
        if (state.location === null) return;
        cancelActive();
        Object.assign(state, { location: null, data: null, lastResult: null, saved: null, cacheStatus: null });
        changed();
        return;
      }
      if (state.location !== null && sameWeatherRequest(weatherRequestKey(state.location), weatherRequestKey(location))) {
        state.location = location;
        return;
      }
      cancelActive();
      const cached = loadWeatherRecord(storage(), location);
      Object.assign(state, {
        location,
        data: cached.status === 'ok' ? { forecast: cached.forecast, fetchedAt: cached.fetchedAt, origin: 'cache' } : null,
        lastResult: null,
        saved: null,
        cacheStatus: cached.status,
      });
      run();
    },

    /** User-requested refresh. Ignored (returns false) while a request is running or without a location. */
    refresh() {
      if (state.location === null || state.pending) return false;
      run();
      return true;
    },
  };
}
