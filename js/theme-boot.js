// Runs synchronously in <head> so a saved red night-mode choice is applied
// before the first paint and the screen never flashes the brighter palette.
// It only reads storage; js/settings.js owns validation and writing, and
// js/app.js re-applies the authoritative theme once it loads.
(function () {
  try {
    var raw = window.localStorage.getItem('eots.settings.v1');
    var saved = raw === null ? null : JSON.parse(raw);
    if (saved !== null && typeof saved === 'object' && !Array.isArray(saved) && saved.nightMode === true) {
      document.documentElement.setAttribute('data-theme', 'night');
    }
  } catch (error) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
