// Eye on the Sky service worker. Served from the site root so it controls the whole app.
//
// Caches are versioned: change SHELL_CACHE whenever a cached file changes, so the
// new worker installs a fresh copy and removes the old cache when it activates. Change
// APP_VERSION in js/app-update.js to the same value (a test checks that they match).
//
// Update lifecycle: a new version caches every file below and the pinned engine first; only
// then does it call skipWaiting(). On activation it deletes the obsolete eots- caches and
// calls clients.claim(). An open page asks the worker in charge for its version (the message
// handler at the end) and, when it differs from the page's own, offers “Update available —
// reload” (js/app-update.js); the page is never reloaded automatically. If any file fails to
// download, the install fails and the current version stays in charge.
// Only Cache Storage is touched: localStorage and sessionStorage are never cleared.

const CACHE_PREFIX = 'eots-';
const SHELL_CACHE = 'eots-shell-v9';
const CURRENT_CACHES = [SHELL_CACHE];

// Pinned exactly; keep in step with the <script> tag in index.html.
const ASTRONOMY_ENGINE = {
  url: 'https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js',
  integrity: 'sha384-LTVHvxfbG3XHla4Lu0C0s9U18B2sBOuzJIeOoVHm2t05SOOORvMbBMEVjXrGau9g',
};

const SHELL_FILES = [
  './',
  './index.html',
  './css/app.css',
  './catalog.json',
  './facts.json',
  './sky-constellations.json',
  './sky-stars.json',
  './js/theme-boot.js',
  './js/app.js',
  './js/app-update.js',
  './js/astro-core.js',
  './js/astro-events.js',
  './js/bortle.js',
  './js/bortle-ui.js',
  './js/catalog.js',
  './js/fact-history.js',
  './js/fact-selection.js',
  './js/facts.js',
  './js/facts-ui.js',
  './js/fixed-objects.js',
  './js/location.js',
  './js/location-ui.js',
  './js/moon-interference.js',
  './js/object-view.js',
  './js/observing-ui.js',
  './js/outlook.js',
  './js/pointing.js',
  './js/pointing-reference.js',
  './js/pointing-view.js',
  './js/router.js',
  './js/settings.js',
  './js/sky.js',
  './js/sky-map.js',
  './js/sky-map-data.js',
  './js/sky-map-export.js',
  './js/sky-map-ui.js',
  './js/sky-projection.js',
  './js/storage.js',
  './js/theme.js',
  './js/time-selection.js',
  './js/time-zone.js',
  './js/tonight-ui.js',
  './js/twilight.js',
  './js/update-ui.js',
  './js/wake-lock.js',
  './js/wake-lock-ui.js',
  './js/weather.js',
  './js/weather-cache.js',
  './js/weather-controller.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

const SHELL_URLS = new Set(SHELL_FILES.map((file) => new URL(file, self.location.href).href));

// The CDN sends Access-Control-Allow-Origin: *, so a CORS request yields a readable
// response whose status can be checked, and the integrity hash guarantees the exact
// pinned file is what gets stored.
async function cacheAstronomyEngine(cache) {
  const request = new Request(ASTRONOMY_ENGINE.url, {
    mode: 'cors',
    credentials: 'omit',
    integrity: ASTRONOMY_ENGINE.integrity,
  });
  const response = await fetch(request);
  if (!response.ok || response.type !== 'cors') {
    throw new Error(
      `Astronomy Engine could not be cached: status ${response.status}, response type ${response.type}.`,
    );
  }
  await cache.put(ASTRONOMY_ENGINE.url, response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await cache.addAll(SHELL_FILES.map((file) => new Request(file, { cache: 'reload' })));
      await cacheAstronomyEngine(cache);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(request, matchOptions) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, matchOptions);
  if (cached !== undefined) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
}

async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached !== undefined) {
    return cached;
  }
  try {
    return await fetch(request);
  } catch (error) {
    // Offline and not cached: send the browser to the cached app shell at the root of
    // the scope, where the shell's relative asset paths resolve correctly.
    const shellUrl = new URL('./', self.registration.scope).href;
    if ((await cache.match(shellUrl)) !== undefined) {
      return Response.redirect(shellUrl, 302);
    }
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  if (request.url === ASTRONOMY_ENGINE.url) {
    event.respondWith(cacheFirst(request, { ignoreVary: true }));
    return;
  }

  if (request.mode === 'navigate' && new URL(request.url).origin === self.location.origin) {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (SHELL_URLS.has(request.url)) {
    event.respondWith(cacheFirst(request));
  }
});

// A page asks which version this worker is, to tell whether it is running older code.
self.addEventListener('message', (event) => {
  const port = event.ports && event.ports[0];
  if (port && event.data !== null && typeof event.data === 'object' && event.data.type === 'eots-version') {
    port.postMessage({ type: 'eots-version', version: SHELL_CACHE });
  }
});
