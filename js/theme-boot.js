// Runs synchronously in <head> so a saved red night-mode choice is applied
// before the first paint and the screen never flashes the brighter palette.
// It only reads `eots.settings.v1`; js/settings.js is the single owner of that
// record (validation and writes), and js/app.js re-applies the authoritative
// theme once it loads. This rule must match nightModeIsOn() in js/settings.js:
// night mode is on only when the record is a plain object with nightMode === true.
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
