// Deterministic Open-Meteo replies for tests, in the API's exact shape for the app's request
// (timeformat=unixtime). Never a live response. Coordinates are public landmarks.

export const HOUR_MS = 3_600_000;

const HOURLY = ['cloud_cover', 'precipitation_probability', 'precipitation', 'temperature_2m', 'relative_humidity_2m', 'dew_point_2m'];

/**
 * firstHour: the first hourly instant (an ISO string with Z, or epoch ms).
 * hourly(timeMs, index) returns per-variable overrides; the default is a clear, dry, dew-free hour.
 */
export function forecastReply({
  firstHour = '2026-12-22T00:00:00Z',
  hours = 72,
  timezone = 'Europe/London',
  hourly = () => ({}),
  current = {},
  extra = {},
} = {}) {
  const first = typeof firstHour === 'number' ? firstHour : Date.parse(firstHour);
  const data = { time: [] };
  for (const name of HOURLY) data[name] = [];
  for (let i = 0; i < hours; i += 1) {
    const time = first + i * HOUR_MS;
    const row = {
      cloud_cover: 10,
      precipitation_probability: 5,
      precipitation: 0,
      temperature_2m: 6,
      relative_humidity_2m: 60,
      dew_point_2m: -1.2,
      ...hourly(time, i),
    };
    data.time.push(time / 1000);
    for (const name of HOURLY) data[name].push(row[name]);
  }
  return {
    latitude: 51.472404,
    longitude: 0.011566162,
    generationtime_ms: 0.25,
    utc_offset_seconds: 0,
    timezone,
    timezone_abbreviation: 'GMT',
    elevation: 33,
    current_units: {
      time: 'unixtime', interval: 'seconds', temperature_2m: '°C', relative_humidity_2m: '%',
      precipitation: 'mm', cloud_cover: '%', wind_speed_10m: 'km/h',
    },
    current: {
      time: Date.parse('2026-12-22T18:00:00Z') / 1000,
      interval: 900,
      temperature_2m: 9,
      relative_humidity_2m: 87,
      precipitation: 0.13,
      cloud_cover: 100,
      wind_speed_10m: 10.1,
      ...current,
    },
    hourly_units: {
      time: 'unixtime', cloud_cover: '%', precipitation_probability: '%', precipitation: 'mm',
      temperature_2m: '°C', relative_humidity_2m: '%', dew_point_2m: '°C',
    },
    hourly: data,
    ...extra,
  };
}

/** A fetch stand-in: records calls and answers with `reply(url, init)`. */
export function mockFetch(reply) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return reply(url, init);
  };
  return { fetchImpl, calls };
}

/** A minimal Response-like object. `body` is JSON-serialised unless it is a string. */
export function jsonResponse(body, status = 200) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return JSON.parse(text); },
  };
}

/** Timers the test controls: nothing fires until `fire()` is called. */
export function manualTimers() {
  const timers = new Map();
  let next = 1;
  return {
    setTimer(callback, ms) { const id = next++; timers.set(id, { callback, ms }); return id; },
    clearTimer(id) { timers.delete(id); },
    pending: () => [...timers.values()],
    fire() { for (const [id, { callback }] of [...timers]) { timers.delete(id); callback(); } },
  };
}

export const GREENWICH_LOCATION = Object.freeze({
  latitude: 51.4779,
  longitude: -0.0015,
  elevationMeters: 46,
  elevationKnown: true,
  source: 'manual',
  timestamp: '2026-12-08T20:00:00.000Z',
  timeZone: 'Europe/London',
  timeZoneSource: 'manual',
});
