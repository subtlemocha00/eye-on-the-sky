import { loadSettings, nightModeOf, saveNightMode } from './settings.js';
import { applyTheme } from './theme.js';

const SAVE_FAILED_MESSAGE =
  'This choice could not be saved on this device, so it will reset the next time the app opens.';

function setUpNightMode() {
  const toggle = document.getElementById('night-mode-toggle');
  const stateLabel = toggle.querySelector('.switch-state');
  const note = document.getElementById('night-mode-note');

  const { record, warning } = loadSettings();
  if (warning !== null) {
    console.warn(`Eye on the Sky: ${warning}`);
  }

  let nightMode = nightModeOf(record);

  function render() {
    applyTheme(nightMode);
    toggle.setAttribute('aria-checked', String(nightMode));
    stateLabel.textContent = nightMode ? 'On' : 'Off';
  }

  render();

  toggle.addEventListener('click', () => {
    nightMode = !nightMode;
    render();
    note.textContent = saveNightMode(nightMode) ? '' : SAVE_FAILED_MESSAGE;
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
registerServiceWorker();
