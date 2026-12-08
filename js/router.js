// Hash-based views (#settings, #help). Hash changes never reach the network or the
// service worker, so every view works offline, and the Android back button moves
// between views naturally.

const VIEWS = {
  '': { id: 'view-home', title: 'Eye on the Sky' },
  settings: { id: 'view-settings', title: 'Settings — Eye on the Sky' },
  help: { id: 'view-help', title: 'What does this mean? — Eye on the Sky' },
};

function routeFromHash() {
  const name = window.location.hash.replace(/^#/, '');
  return Object.hasOwn(VIEWS, name) ? name : '';
}

export function startRouter() {
  let current = null;
  let previous = null;

  function show(moveFocus) {
    const route = routeFromHash();
    if (route === current) {
      return;
    }
    previous = current;
    current = route;

    for (const [name, view] of Object.entries(VIEWS)) {
      document.getElementById(view.id).hidden = name !== route;
    }
    document.title = VIEWS[route].title;

    if (moveFocus) {
      window.scrollTo(0, 0);
      document.querySelector(`#${VIEWS[route].id} h1`).focus();
    }
  }

  // A back link returns through history when it leads to the view we just came from,
  // so the system back button and the on-screen one stay in step.
  for (const link of document.querySelectorAll('[data-back]')) {
    link.addEventListener('click', (event) => {
      if (previous === link.dataset.back) {
        event.preventDefault();
        window.history.back();
      }
    });
  }

  window.addEventListener('hashchange', () => show(true));
  show(false);
}
