// Settings → Light pollution: the Bortle filter switch and class picker. Saves through the
// settings layer (which keeps every other setting) and reports each change to `onChange`.

import { browserStorage } from './storage.js';
import { loadSettings, updateSettings } from './settings.js';
import { bortleFilterState, bortleLimits } from './bortle.js';

const SAVE_FAILED_MESSAGE = 'This choice could not be saved on this device, so it will reset the next time the app opens.';

function stateText(filter) {
  if (!filter.enabled) return 'Off: nothing is hidden.';
  if (filter.needsClass) return 'Choose your Bortle class above. Until you do, nothing is hidden.';
  const limits = bortleLimits(filter.bortleClass);
  return `On for Bortle ${filter.bortleClass}: hiding objects fainter than magnitude ${limits.nakedEye.toFixed(1)} by eye `
    + `or ${limits.telescope.toFixed(1)} in a 6-inch telescope.`;
}

/**
 * @param {{ onChange: (filter: ReturnType<typeof bortleFilterState>) => void }} options
 * @returns {{ current: () => ReturnType<typeof bortleFilterState> }}
 */
export function setUpBortleFilter({ onChange }) {
  const toggle = document.getElementById('bortle-toggle');
  const stateLabel = toggle.querySelector('.switch-state');
  const select = document.getElementById('bortle-class');
  const note = document.getElementById('bortle-note');

  // loadSettings already falls back to the defaults (filter off) for invalid saved values;
  // the Appearance setting reports any such problem, so it isn't repeated here.
  let filter = bortleFilterState(loadSettings(browserStorage()).settings);

  function render(saveFailed = false) {
    toggle.setAttribute('aria-checked', String(filter.enabled));
    stateLabel.textContent = filter.enabled ? 'On' : 'Off';
    select.value = filter.bortleClass === null ? '' : String(filter.bortleClass);
    note.textContent = saveFailed ? `${stateText(filter)} ${SAVE_FAILED_MESSAGE}` : stateText(filter);
  }

  function save(changes) {
    const { saved, settings } = updateSettings(browserStorage(), changes);
    filter = bortleFilterState(settings);
    render(!saved);
    onChange(filter);
  }

  toggle.addEventListener('click', () => save({ bortleEnabled: !filter.enabled }));

  select.addEventListener('change', () => {
    const value = select.value === '' ? null : Number(select.value);
    save({ bortleClass: value });
  });

  render();
  return { current: () => filter };
}
