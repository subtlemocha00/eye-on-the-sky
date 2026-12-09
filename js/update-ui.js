// The “Update available — reload” banner at the top of every view. It appears once a new
// version is installed and ready (js/app-update.js); the page reloads only when the person
// taps Reload. “Later” hides the banner for now; the next launch opens the new version anyway,
// and a later version shows the banner again.

import { createUpdateWatcher } from './app-update.js';

/**
 * @param {{ container?: ServiceWorkerContainer|null, reload?: () => void, doc?: Document }} options
 * @returns {{ watcher: ReturnType<typeof createUpdateWatcher>, show: () => void }}
 */
export function setUpUpdatePrompt({
  container = navigator.serviceWorker ?? null,
  reload = () => window.location.reload(),
  doc = document,
} = {}) {
  const banner = doc.getElementById('update-banner');
  const reloadButton = doc.getElementById('update-reload');
  const laterButton = doc.getElementById('update-later');
  const announce = doc.getElementById('update-announce');
  let reloading = false;

  function show() {
    if (!banner.hidden) return;
    banner.hidden = false;
    announce.textContent = 'Update available: a new version of Eye on the Sky is ready. Reload to use it.';
  }

  reloadButton.addEventListener('click', () => {
    if (reloading) return;
    reloading = true;
    reloadButton.disabled = true;
    laterButton.disabled = true;
    reloadButton.textContent = 'Reloading…';
    reload();
  });

  laterButton.addEventListener('click', () => {
    banner.hidden = true;
    announce.textContent = 'The update will be used the next time the app opens.';
  });

  const watcher = createUpdateWatcher({
    container,
    onUpdateReady: show,
    isOnline: () => navigator.onLine !== false,
  });

  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible') watcher.check();
  });

  return { watcher, show };
}
