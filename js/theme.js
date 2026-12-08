// Applies a palette by switching data-theme on <html>; css/app.css defines
// each palette, including the --theme-color used for the browser's UI.

export function applyTheme(nightMode) {
  const root = document.documentElement;
  root.dataset.theme = nightMode ? 'night' : 'dark';

  const themeColor = getComputedStyle(root).getPropertyValue('--theme-color').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta !== null && themeColor !== '') {
    meta.setAttribute('content', themeColor);
  }
}
