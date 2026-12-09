// Hash-based views (#settings, #help, #pointing, #skymap, #object/<id>). Hash changes never reach
// the network or the service worker, so every view works offline, and the Android back
// button moves between views naturally.

const VIEWS = {
  '': { id: 'view-home', title: 'Eye on the Sky' },
  settings: { id: 'view-settings', title: 'Settings — Eye on the Sky' },
  help: { id: 'view-help', title: 'What does this mean? — Eye on the Sky' },
  pointing: { id: 'view-pointing', title: 'Telescope pointing — Eye on the Sky' },
  skymap: { id: 'view-skymap', title: 'Sky map — Eye on the Sky' },
  object: { id: 'view-object', title: 'Sky object — Eye on the Sky', param: true },
};

/**
 * The route for a hash: { name, param, key }. A view that takes a parameter is used only when
 * `acceptParam(name, param)` allows it; anything unknown shows the home view.
 */
export function parseRoute(hash, acceptParam) {
  const [name, param = null, ...rest] = hash.replace(/^#/, '').split('/');
  const view = Object.hasOwn(VIEWS, name) ? VIEWS[name] : null;
  const valid = view !== null && rest.length === 0
    && (view.param ? param !== null && acceptParam(name, param) : param === null);
  if (!valid) return { name: '', param: null, key: '' };
  return { name, param, key: param === null ? name : `${name}/${param}` };
}

/**
 * @param {{ acceptParam?: (name: string, param: string) => boolean,
 *   onRoute?: (route: { name: string, param: string|null }) => void }} options
 *   onRoute runs after the view is shown and before focus moves, so it can fill the view.
 */
export function startRouter({ acceptParam = () => false, onRoute = () => {} } = {}) {
  let current = null;
  let previous = null;

  function show(moveFocus) {
    const route = parseRoute(window.location.hash, acceptParam);
    if (current !== null && route.key === current.key) {
      return;
    }
    previous = current;
    current = route;

    for (const [name, view] of Object.entries(VIEWS)) {
      document.getElementById(view.id).hidden = name !== route.name;
    }
    document.title = VIEWS[route.name].title;
    onRoute(route);

    if (moveFocus) {
      window.scrollTo(0, 0);
      document.querySelector(`#${VIEWS[route.name].id} h1`).focus();
    }
  }

  // Returning through history keeps the system back button and the on-screen one in step.
  // data-back names the view the link leads to; "*" means whichever in-app view came before.
  function cameFrom(target) {
    return previous !== null && (target === '*' || previous.key === target);
  }

  for (const link of document.querySelectorAll('[data-back]')) {
    link.addEventListener('click', (event) => {
      if (cameFrom(link.dataset.back)) {
        event.preventDefault();
        window.history.back();
      }
    });
  }

  window.addEventListener('hashchange', () => show(true));
  show(false);

  return {
    current: () => current,
    /**
     * Re-reads the address after what acceptParam allows has changed (the catalog finished
     * loading), so a link such as #object/m42 opened at launch shows its object. A view
     * reached this way counts as the first one, so Back still behaves as for a fresh launch.
     */
    refresh() {
      const first = previous === null;
      show(true);
      if (first) previous = null;
    },
    /** Goes back to the previous in-app view, or to `fallbackHash` when there was none. */
    back(fallbackHash = '') {
      if (previous !== null) {
        window.history.back();
      } else {
        window.location.hash = fallbackHash;
      }
    },
  };
}
