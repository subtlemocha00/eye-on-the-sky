// Settings → Screen: the “Keep the screen on” switch. The preference is saved through the
// settings layer (which keeps every other setting); the status line reports what the browser
// actually did, so the app never claims the screen is being kept on when it isn't.

import { browserStorage } from './storage.js';
import { loadSettings, updateSettings } from './settings.js';
import { createWakeLock } from './wake-lock.js';

const SAVE_FAILED_MESSAGE = 'This choice could not be saved on this device, so it will reset the next time the app opens.';

/** The status line for a wake-lock snapshot (see createWakeLock). */
export function wakeLockStatusText(snapshot) {
  switch (snapshot.state) {
    case 'unsupported':
      return 'This browser can’t keep the screen on, so your phone’s usual screen timeout applies. Everything else works as normal.';
    case 'off':
      return snapshot.error?.action === 'release'
        ? 'Off. The phone reported a problem while letting the screen turn off; its usual timeout returns once you leave the app.'
        : 'Off: your phone’s usual screen timeout applies.';
    case 'requesting':
      return 'Asking the phone to keep the screen on…';
    case 'active':
      return 'On: the screen stays on while Eye on the Sky is open and showing. This uses more battery.';
    case 'paused':
      return 'On: the screen is kept on again when you come back to the app.';
    case 'released':
      return 'On, but the phone has let the screen turn off again, for example to save battery. It tries again when you come back to the app.';
    case 'failed':
      return 'On, but the phone didn’t allow it, so the usual screen timeout applies. Battery saver can block this. It tries again when you come back to the app.';
    default:
      return '';
  }
}

/**
 * @param {{ wakeLock?: object|null, doc?: Document }} options
 * @returns {{ snapshot: () => object }}
 */
export function setUpWakeLock({ wakeLock = navigator.wakeLock ?? null, doc = document } = {}) {
  const toggle = doc.getElementById('wake-lock-toggle');
  const stateLabel = toggle.querySelector('.switch-state');
  const status = doc.getElementById('wake-lock-status');
  // Without browser support the switch is not shown at all, only the title and the explanation.
  const unsupportedTitle = doc.getElementById('wake-lock-static');
  let saveFailed = false;

  function render(snapshot) {
    toggle.hidden = !snapshot.supported;
    unsupportedTitle.hidden = snapshot.supported;
    toggle.setAttribute('aria-checked', String(snapshot.enabled));
    stateLabel.textContent = snapshot.enabled ? 'On' : 'Off';
    const text = wakeLockStatusText(snapshot);
    status.textContent = saveFailed ? `${text} ${SAVE_FAILED_MESSAGE}` : text;
  }

  const lock = createWakeLock({
    wakeLock,
    isVisible: () => doc.visibilityState === 'visible',
    onChange: render,
  });

  // The saved preference (off unless the user turned it on). Invalid or unreadable settings
  // fall back to off; the Appearance setting already reports that problem.
  const saved = loadSettings(browserStorage()).settings.wakeLockEnabled === true;
  render(lock.snapshot());
  if (lock.supported && saved) lock.setEnabled(true);

  toggle.addEventListener('click', () => {
    const on = !lock.snapshot().enabled;
    saveFailed = !updateSettings(browserStorage(), { wakeLockEnabled: on }).saved;
    lock.setEnabled(on);
  });

  doc.addEventListener('visibilitychange', () => {
    lock.visibilityChanged();
  });

  return { snapshot: lock.snapshot };
}
