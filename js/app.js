import { browserStorage } from './storage.js';
import { loadSettings, nightModeIsOn, updateSettings } from './settings.js';
import { applyTheme } from './theme.js';
import { startRouter } from './router.js';
import { setUpLocation } from './location-ui.js';
import { setUpObserving } from './observing-ui.js';
import { setUpTonight } from './tonight-ui.js';
import { setUpBortleFilter } from './bortle-ui.js';
import { loadCatalog } from './catalog.js';
import { loadFacts } from './facts.js';
import { diagnosticsRequested, showAstronomyDiagnostics } from './astro-diagnostics.js';

const SAVE_FAILED_MESSAGE =
  'This choice could not be saved on this device, so it will reset the next time the app opens.';

function setUpNightMode() {
  const toggle = document.getElementById('night-mode-toggle');
  const stateLabel = toggle.querySelector('.switch-state');
  const note = document.getElementById('night-mode-note');

  const { settings, issue } = loadSettings(browserStorage());
  if (issue !== null) {
    console.warn(`Eye on the Sky: ${issue}`);
    note.textContent = issue;
  }

  let nightMode = nightModeIsOn(settings);

  function render() {
    applyTheme(nightMode);
    toggle.setAttribute('aria-checked', String(nightMode));
    stateLabel.textContent = nightMode ? 'On' : 'Off';
  }

  render();

  toggle.addEventListener('click', () => {
    nightMode = !nightMode;
    render();
    const { saved } = updateSettings(browserStorage(), { nightMode });
    note.textContent = saved ? '' : SAVE_FAILED_MESSAGE;
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((error) => {
      console.warn('Eye on the Sky: offline support could not be set up.', error);
    });
  });
}

setUpNightMode();
const observing = setUpObserving();
const bortle = setUpBortleFilter({ onChange: (filter) => observing.bortleChanged(filter) });
observing.bortleChanged(bortle.current());
const tonight = setUpTonight();
const locationUi = setUpLocation({
  onChange(change) {
    observing.locationChanged(change);
    tonight.locationChanged();
  },
});
const router = startRouter({
  acceptParam: (name, param) => name === 'object' && observing.knownObjectId(param),
  onRoute: observing.routeChanged,
});
observing.start({ location: locationUi.current, back: router.back });
tonight.start({ location: locationUi.current });
// The catalog loads in the background (from the offline cache after the first visit); the
// Moon and planets don't wait for it. A link to a catalog object opens once it has loaded.
loadCatalog().then((result) => {
  if (!result.ok) console.warn(`Eye on the Sky: ${result.message}`);
  observing.setCatalog(result);
  router.refresh();
});
// The facts load the same way; “Tell the Kids” says it is loading until they arrive.
loadFacts().then((result) => {
  if (!result.ok) console.warn(`Eye on the Sky: ${result.message}`);
  observing.setFacts(result);
});
registerServiceWorker();

// Development only: ?astroDebug=1 on a localhost origin. Never shown on the deployed site.
if (diagnosticsRequested(window.location.href)) {
  showAstronomyDiagnostics(document.getElementById('view-home'));
}
