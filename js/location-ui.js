// Settings › Observing location and Observing time zone, plus the home-screen summary.
// GPS is requested only when the user taps the button, one getCurrentPosition() per tap.

import { browserStorage } from './storage.js';
import {
  createLocation,
  effectiveTimeZone,
  formatCoordinate,
  loadLocation,
  locationFromGpsPosition,
  saveLocation,
  validateLocationInput,
  withTimeZone,
} from './location.js';
import { formatTimeInZone, getDeviceTimeZone, normalizeTimeZone, timeZoneInputError } from './time-zone.js';

// One fix per tap. High accuracy lets the phone use satellite GPS for a precise observing
// site; 30 s leaves time for a cold GPS start outdoors; a fix up to 5 minutes old is
// still the same site and avoids a needless wait.
const GPS_OPTIONS = Object.freeze({ enableHighAccuracy: true, timeout: 30000, maximumAge: 300000 });

const GPS_ERROR_MESSAGES = {
  1: 'Location permission is off for this app. You can type in the coordinates instead, or allow location for this site in your browser settings and try again.',
  2: 'Your device couldn’t work out where it is. Try again outside with a clear view of the sky, or type in the coordinates.',
  3: 'Finding your location took too long. Try again, or type in the coordinates.',
};
const GPS_FALLBACK_MESSAGE = 'Your location couldn’t be found. Try again, or type in the coordinates.';
const NOT_SAVED = 'It couldn’t be saved on this device, so it will only be used until the app is closed.';
const ZONE_RESET = 'The time zone has gone back to your device’s time zone, so check it below.';

const byId = (id) => document.getElementById(id);

const elevationFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

/**
 * @param {{ onChange?: (change: { observerChanged: boolean }) => void }} options
 *   onChange runs after the saved location or its time zone changes. observerChanged is true
 *   when the coordinates or elevation changed (not for a time-zone-only change).
 * @returns {{ current: () => { location: object|null, timeZone: string|null,
 *   timeZoneSource: string|null } }}
 */
export function setUpLocation({ onChange = () => {} } = {}) {
  const el = {
    empty: byId('location-empty'),
    details: byId('location-details'),
    latitude: byId('location-latitude'),
    longitude: byId('location-longitude'),
    elevation: byId('location-elevation'),
    source: byId('location-source'),
    notice: byId('location-notice'),
    status: byId('location-status'),
    gpsButton: byId('gps-button'),
    gpsUnsupported: byId('gps-unsupported'),
    manualToggle: byId('manual-toggle'),
    form: byId('manual-form'),
    cancel: byId('manual-cancel'),
    inputs: {
      latitude: byId('latitude-input'),
      longitude: byId('longitude-input'),
      elevation: byId('elevation-input'),
    },
    errors: {
      latitude: byId('latitude-error'),
      longitude: byId('longitude-error'),
      elevation: byId('elevation-error'),
    },
    zoneGroup: byId('timezone-group'),
    zoneLabel: byId('timezone-label'),
    zoneValue: byId('timezone-value'),
    zoneNow: byId('timezone-now'),
    zoneExplain: byId('timezone-explain'),
    zoneForm: byId('timezone-form'),
    zoneInput: byId('timezone-input'),
    zoneError: byId('timezone-error'),
    zoneDevice: byId('timezone-device'),
    zoneStatus: byId('timezone-status'),
    homeText: byId('home-location-text'),
    homeLink: byId('home-location-link'),
  };

  // saved: the active location is in storage. restored: it was loaded at startup.
  const state = { location: null, saved: false, restored: false };
  let deviceTimeZone = getDeviceTimeZone();
  let gpsPending = false;

  const loaded = loadLocation(browserStorage());
  if (loaded.location !== null) {
    Object.assign(state, { location: loaded.location, saved: true, restored: true });
  }
  if (loaded.issue !== null) {
    console.warn(`Eye on the Sky: ${loaded.issue}`);
    el.notice.textContent = loaded.issue;
    el.notice.hidden = false;
  }

  if (!('geolocation' in navigator)) {
    el.gpsButton.hidden = true;
    el.gpsUnsupported.hidden = false;
  }

  function currentZone() {
    return effectiveTimeZone(state.location, deviceTimeZone);
  }

  function sourceText() {
    const origin = state.location.source === 'gps' ? 'from GPS' : 'typed in by hand';
    if (!state.saved) return `Location ${origin}, not saved on this device`;
    if (state.restored) return `Saved on this device (${origin})`;
    return `Location ${origin}, saved on this device`;
  }

  function elevationText(location) {
    return location.elevationKnown
      ? `${elevationFormat.format(location.elevationMeters)} m`
      : '0 m (unknown, so the default is used)';
  }

  function zoneSummary(zone) {
    if (zone.timeZoneSource === 'manual') return `Time zone: ${zone.timeZone} (set manually)`;
    if (zone.timeZoneSource === 'device') return `Time zone: ${zone.timeZone} (device time zone, provisional)`;
    return 'Time zone: not set';
  }

  function renderClock() {
    const { timeZone } = currentZone();
    el.zoneNow.textContent = timeZone === null ? '' : `Time there now: ${formatTimeInZone(new Date(), timeZone)}`;
  }

  function renderTimeZone() {
    const zone = currentZone();
    const deviceDiffers = deviceTimeZone !== null && deviceTimeZone !== zone.timeZone;

    if (zone.timeZoneSource === 'manual') {
      el.zoneLabel.textContent = 'Observing time zone — set manually';
      el.zoneValue.textContent = zone.timeZone;
      el.zoneExplain.textContent = 'You entered this for your observing location. It stays until you change it or set a new location.';
      el.zoneDevice.hidden = deviceTimeZone === null;
    } else if (zone.timeZoneSource === 'device') {
      el.zoneLabel.textContent = 'Device time zone — provisional';
      el.zoneValue.textContent = zone.timeZone;
      el.zoneExplain.textContent = 'This comes from your phone or tablet’s settings. It may not match your observing location if that place is in a different time zone; if so, enter the observing location’s time zone below.'
        + (deviceDiffers ? ` Your device is now set to ${deviceTimeZone}.` : '');
      el.zoneDevice.hidden = !deviceDiffers;
    } else {
      el.zoneLabel.textContent = 'Time zone not set';
      el.zoneValue.textContent = 'Not set';
      el.zoneExplain.textContent = 'This browser didn’t report a usable time zone, so none is assumed. Enter the observing location’s time zone below.';
      el.zoneDevice.hidden = deviceTimeZone === null;
    }
    el.zoneInput.value = zone.timeZoneSource === 'manual' ? zone.timeZone : '';
    renderClock();
  }

  function render() {
    const { location } = state;
    const hasLocation = location !== null;

    el.empty.hidden = hasLocation;
    el.details.hidden = !hasLocation;
    el.zoneGroup.hidden = !hasLocation;
    el.manualToggle.textContent = hasLocation ? 'Edit coordinates' : 'Enter coordinates';
    el.homeLink.textContent = hasLocation ? 'Change location' : 'Set your location';

    if (!hasLocation) {
      el.homeText.textContent = 'Tell the app where you observe from. You can use GPS or type in the coordinates.';
      return;
    }

    el.latitude.textContent = formatCoordinate(location.latitude, 'latitude');
    el.longitude.textContent = formatCoordinate(location.longitude, 'longitude');
    el.elevation.textContent = elevationText(location);
    el.source.textContent = sourceText();
    renderTimeZone();

    el.homeText.textContent = `${formatCoordinate(location.latitude, 'latitude')}, ${formatCoordinate(location.longitude, 'longitude')}`
      + ` · ${elevationText(location)}. ${zoneSummary(currentZone())}.`;
  }

  function sameObserver(a, b) {
    return a !== null && b !== null && a.latitude === b.latitude && a.longitude === b.longitude
      && a.elevationMeters === b.elevationMeters;
  }

  function commitLocation(input, source) {
    const previous = state.location;
    const previousZone = state.location === null ? null : currentZone();
    deviceTimeZone = getDeviceTimeZone();
    const next = createLocation(input, source, { previous: state.location, deviceTimeZone, now: new Date() });
    const saved = saveLocation(browserStorage(), next);
    Object.assign(state, { location: next, saved, restored: false });
    if (saved) {
      el.notice.hidden = true;
    }
    el.zoneStatus.textContent = '';
    el.zoneError.textContent = '';
    el.zoneInput.removeAttribute('aria-invalid');
    render();
    onChange({ observerChanged: !sameObserver(previous, next) });
    return { saved, zoneReset: previousZone?.timeZoneSource === 'manual' && next.timeZoneSource !== 'manual' };
  }

  // ---- Manual entry

  function setFieldError(name, message) {
    el.errors[name].textContent = message ?? '';
    if (message) {
      el.inputs[name].setAttribute('aria-invalid', 'true');
    } else {
      el.inputs[name].removeAttribute('aria-invalid');
    }
  }

  function openForm() {
    const { location } = state;
    el.inputs.latitude.value = location === null ? '' : String(location.latitude);
    el.inputs.longitude.value = location === null ? '' : String(location.longitude);
    el.inputs.elevation.value = location !== null && location.elevationKnown ? String(location.elevationMeters) : '';
    for (const name of Object.keys(el.inputs)) setFieldError(name, null);
    el.form.hidden = false;
    el.manualToggle.setAttribute('aria-expanded', 'true');
    el.inputs.latitude.focus();
  }

  function closeForm(returnFocus) {
    el.form.hidden = true;
    el.manualToggle.setAttribute('aria-expanded', 'false');
    for (const name of Object.keys(el.inputs)) setFieldError(name, null);
    if (returnFocus) {
      el.manualToggle.focus();
    }
  }

  el.manualToggle.addEventListener('click', () => {
    if (el.form.hidden) {
      openForm();
    } else {
      closeForm(false);
    }
  });

  el.cancel.addEventListener('click', () => {
    closeForm(true);
    el.status.textContent = state.location === null ? 'No location was saved.' : 'No changes were made.';
  });

  el.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = validateLocationInput({
      latitude: el.inputs.latitude.value,
      longitude: el.inputs.longitude.value,
      elevation: el.inputs.elevation.value,
    });

    for (const name of Object.keys(el.inputs)) setFieldError(name, result.ok ? null : result.errors[name]);
    if (!result.ok) {
      const firstInvalid = Object.keys(el.inputs).find((name) => result.errors[name]);
      el.inputs[firstInvalid].focus();
      el.status.textContent = 'Please fix the highlighted fields. Your current location has not changed.';
      return;
    }

    const { saved, zoneReset } = commitLocation(result.value, 'manual');
    closeForm(true);
    el.status.textContent = [
      saved ? 'Location saved.' : `Location updated. ${NOT_SAVED}`,
      result.value.elevationKnown ? '' : 'Elevation was left blank, so 0 m is used.',
      zoneReset ? ZONE_RESET : '',
    ].filter(Boolean).join(' ');
  });

  // ---- GPS

  function setGpsBusy(busy) {
    gpsPending = busy;
    el.gpsButton.setAttribute('aria-disabled', String(busy));
    el.gpsButton.textContent = busy ? 'Finding your location…' : 'Use my current location';
  }

  function onGpsSuccess(position) {
    setGpsBusy(false);
    const result = locationFromGpsPosition(position);
    if (!result.ok) {
      el.status.textContent = 'Your device reported a position that isn’t valid, so it wasn’t used. Try again, or type in the coordinates.';
      return;
    }
    closeForm(false);
    const { saved, zoneReset } = commitLocation(result.value, 'gps');
    el.status.textContent = [
      'Location updated from GPS.',
      result.accuracyMeters === null ? '' : `It’s accurate to about ${Math.round(result.accuracyMeters)} m.`,
      result.value.elevationKnown ? '' : 'Elevation wasn’t available, so 0 m is used. You can change it with Edit coordinates.',
      zoneReset ? ZONE_RESET : '',
      saved ? '' : NOT_SAVED,
    ].filter(Boolean).join(' ');
  }

  function onGpsError(error) {
    setGpsBusy(false);
    el.status.textContent = GPS_ERROR_MESSAGES[error?.code] ?? GPS_FALLBACK_MESSAGE;
  }

  el.gpsButton.addEventListener('click', () => {
    if (gpsPending) {
      return;
    }
    const geolocation = navigator.geolocation;
    if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
      el.status.textContent = 'This browser can’t share its location, so type in the coordinates instead.';
      return;
    }
    setGpsBusy(true);
    el.status.textContent = 'Finding your location…';
    try {
      geolocation.getCurrentPosition(onGpsSuccess, onGpsError, GPS_OPTIONS);
    } catch {
      onGpsError(null);
    }
  });

  // ---- Time zone

  function saveZone(timeZone, timeZoneSource, successMessage) {
    const next = withTimeZone(state.location, timeZone, timeZoneSource);
    const saved = saveLocation(browserStorage(), next);
    state.location = next;
    if (saved) {
      state.saved = true;
    }
    render();
    onChange({ observerChanged: false });
    el.zoneStatus.textContent = saved
      ? successMessage
      : `${successMessage} It couldn’t be saved on this device, so it will only be used until the app is closed.`;
  }

  el.zoneForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const zone = normalizeTimeZone(el.zoneInput.value);
    if (zone === null) {
      el.zoneError.textContent = timeZoneInputError(el.zoneInput.value);
      el.zoneInput.setAttribute('aria-invalid', 'true');
      el.zoneInput.focus();
      el.zoneStatus.textContent = 'The time zone was not changed.';
      return;
    }
    el.zoneError.textContent = '';
    el.zoneInput.removeAttribute('aria-invalid');
    saveZone(zone, 'manual', `Observing time zone set to ${zone}.`);
  });

  el.zoneDevice.addEventListener('click', () => {
    deviceTimeZone = getDeviceTimeZone();
    if (deviceTimeZone === null) {
      render();
      el.zoneStatus.textContent = 'This browser didn’t report a usable time zone, so please enter one.';
      return;
    }
    el.zoneError.textContent = '';
    el.zoneInput.removeAttribute('aria-invalid');
    saveZone(deviceTimeZone, 'device', `Now using your device’s time zone, ${deviceTimeZone}. It is provisional until you confirm the observing location’s zone.`);
  });

  render();
  window.setInterval(() => {
    if (state.location !== null && !el.zoneGroup.hidden) {
      renderClock();
    }
  }, 30000);

  return {
    current() {
      return state.location === null
        ? { location: null, timeZone: null, timeZoneSource: null }
        : { location: state.location, ...currentZone() };
    },
  };
}
