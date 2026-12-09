# Eye on the Sky

A family-friendly, mobile-first stargazing companion for observing the night sky with a 6-inch (150 mm) Dobsonian telescope.

Eye on the Sky helps a family decide when to observe, find worthwhile objects, understand where to point a telescope, and learn a little astronomy along the way. It is designed to be approachable enough for children to use with an adult, while keeping the underlying astronomical calculations accurate.

## What it does

- **Plan the evening:** show the astronomical-darkness window, twilight milestones, weather outlook, Moon illumination, and a plain-language observing recommendation.
- **Explore tonight's sky:** calculate the positions of planets, the Moon, bright stars, and selected deep-sky objects for the saved observing location and selected time.
- **Match your sky:** optionally hide stars and deep-sky objects that are probably too faint for your sky's Bortle class, and warn when a bright Moon may wash an object out.
- **Find an object:** show simple direction and height instructions based on azimuth and altitude, with more detailed values available when needed.
- **Establish a pointing reference:** choose either a physical True North reference or a bright celestial object recommended by the app. Object mode supports relative telescope movements from one confirmed object to the next.
- **Learn together:** show curated astronomy facts and short object notes, with a child-friendly “Tell the Kids” interaction.
- **Keep working offline:** astronomical calculations, the bundled catalog, facts, and the app shell work offline after the first successful load. Weather is the only core feature that needs a network connection.
- **Stay awake at the telescope:** an optional **Keep the screen on** setting stops the screen locking while the app is open, where the browser supports it.
- **See it as a sky map:** a chart of the whole sky above your horizon, worked out on the phone for your location and the chosen time. It shows about 550 stars, 53 constellation stick figures, the Moon, the planets, and the catalog's deep-sky objects. It works offline and can be saved as a PNG or SVG picture.

## Design principles

1. **Approachable first.** The main screen should emphasize only the information that helps the family decide what to do next. Technical values belong in object details or the explanatory help section, not everywhere at once.
2. **Useful outdoors.** Large readable values, high contrast, generous touch targets, simple language, and a dark interface are required.
3. **Deterministic.** Runtime behavior comes from astronomical calculations, public data, and bundled content. There are no runtime AI or inference calls.
4. **Self-contained.** The app runs on the phone or tablet. It does not require a home computer, local server, account, or companion process.
5. **Honest about limitations.** The app does not know where the telescope is physically pointing. It calculates directions from the user-confirmed True North or celestial-object reference; it never reads a compass or detects whether an object is centered.

## Important limitations

- Eye on the Sky does **not** control the telescope or connect to telescope motors.
- It does **not** use the phone's compass, gyroscope, camera, or augmented reality.
- It does **not** establish True North or detect what the telescope is pointing at. The user either establishes True North independently or physically centers a recommended celestial object and confirms it as the current reference.
- The Sun is used only for twilight and darkness calculations. It is never shown as an observing target, never receives pointing instructions, and is never eligible for a fact.
- Weather is forecast guidance, not a guarantee of local sky conditions. Weather failure must never prevent the astronomy features from working.
- The Sky Map is a calculated chart, not a photograph. It does not know about trees, buildings, or hills, and it does not turn as you turn the phone.

## Technology

- Vanilla HTML5, CSS3, and JavaScript.
- No framework, bundler, transpiler, or build step.
- Astronomy Engine for solar-system positions, object coordinates, rise/set, culmination, and twilight calculations.
- Open-Meteo Forecast API for weather.
- Browser geolocation for an explicit one-shot location refresh, with saved and manual location options.
- Native SVG for the Sky Map, drawn by the app's own code; a canvas turns it into a PNG on the device.
- `localStorage` for versioned settings, saved location, cached weather, and fact history.
- Service worker and web app manifest for installability and offline caching.
- GitHub as the source repository; Vercel serves the static app over HTTPS and deploys the production branch automatically.

See [`docs/PROJECT_SPEC.md`](docs/PROJECT_SPEC.md) for the complete product requirements and [`CLAUDE.md`](CLAUDE.md) for development instructions.

## Using the app

### First-time setup

1. Open the deployed HTTPS URL on the phone.
2. Set the observing location using the one-shot GPS refresh or enter latitude and longitude manually.
3. Confirm the saved location and optional elevation in Settings. Check the observing time zone: the app starts with the device's time zone, labelled as provisional, and you can enter the observing location's zone (for example `America/Toronto`).
4. Level the Dobsonian base reasonably well. The app assumes the mount's azimuth and altitude axes correspond to the local horizon.
5. When ready to observe, choose a pointing reference:
   - **True North:** use a separately established True North direction. If using a magnetic compass, account for local magnetic declination.
   - **Celestial object:** choose a bright object recommended by the app, physically center it in the eyepiece, and confirm it as the reference. This mode does not require a True North marker.
6. Add the app to the phone's Home Screen for a full-screen app experience.

### Pointing instructions

The app offers two ways to describe telescope movement.

**True North reference:** the app reports absolute azimuth and altitude. Azimuth is measured clockwise from True North: 0° North, 90° East, 180° South, 270° West. For example: **“From North, rotate the base 78° toward East. Set the tube 42° up.”**

**Celestial-object reference:** physically center a recommended bright object, such as a visible planet or star, and confirm it in the app. For another target, the app calculates the difference in the Dobsonian's two axes. For example: **“From Vega, rotate the base 24° toward East. Raise the tube 8°.”** Once the target is found and centered, use **“I'm on this object — use as my reference”** to make it the starting point for the next hop.

The object-reference method does not require a physical North marker. Both methods assume the telescope base is reasonably level. The app does not know whether the telescope is actually centered on an object; you must confirm that yourself. Active alignment is temporary and must be re-established after a full app reload or observing-location change. A fist at arm's length spans approximately 10° and a hand span approximately 20°; these are rough aiming aids, not precision measurements.

### Sky map

Tap **See it as a sky map** below the sky list.

- **Reading the chart.** The chart is drawn as if you lie on your back and look up, holding the phone overhead with North at the top. East is on the left and West on the right, as on a planisphere.
  - The centre is the point straight overhead, and the outer circle is the horizon.
  - The dashed circles are 30° and 60° up.
  - Shapes are stretched more towards the edge.
- **Time.** The chart follows the same time panel as the rest of the app, so moving the slider moves the stars.
- **Light pollution.** With the light-pollution filter on, stars that are probably too faint for your Bortle class are faded. The faded stars are an estimate. The Moon and planets are always drawn.
- **Text list.** A list below the chart gives each object's direction in words.
- **Saving.** **Save as PNG** or **Save as SVG** makes the picture on the phone and gives it to the browser to save. Your coordinates are not included in the picture.

The star positions come from the HYG Database v4.4 (astronexus), and the stick figures from Stellarium's “modern” sky culture (Stellarium's team). Both are CC BY-SA 4.0, and the app and every saved picture credit them. Details: [`docs/SKY_MAP_DATA_SOURCES.md`](docs/SKY_MAP_DATA_SOURCES.md).

### Install on a phone

- **Android / Chrome:** open the deployed site, open Chrome's menu, and choose **Install app** or **Add to Home screen** (the wording varies by device/version).
- **iPhone / Safari:** open the deployed site, tap **Share**, then **Add to Home Screen**.

The exact installation wording is controlled by the browser and operating system.

## Running locally

There is no build step. Serve the repository root using a local static HTTP server; do not open `index.html` directly with `file://`, because service workers and some browser APIs require an HTTP(S) origin.

For example, if Python is installed:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in a browser. Local HTTPS is not required for localhost, but deployed use must be over HTTPS.

Unit tests for the pure modules use Node's built-in test runner (Node 22 or later; no packages to install):

```bash
node --test "tests/*.test.mjs"
```

The astronomy tests use the real pinned Astronomy Engine file. The first run downloads it once and checks it against the integrity hash in `index.html`, so it needs a network connection. See [`docs/TESTING.md`](docs/TESTING.md).

## Deployment

The production deployment flow is:

1. Push the approved code to the GitHub repository's `main` branch.
2. Vercel builds/serves the repository as a static site, with the repository root as the output directory and no build command.
3. Vercel automatically deploys the new production version over HTTPS.
4. The next time the app is opened, or when the user returns to it (checked at most once an hour), the browser downloads and caches the new version in the background. An **Update available** banner then offers **Reload**; **Later** keeps the current screen, and the new version is used the next time the app opens. The app never reloads by itself, and location, settings, and the saved forecast are kept. Use the banner rather than pull-to-refresh as the update mechanism.
5. Each release must change the cache name in `sw.js` (`SHELL_CACHE`) and `APP_VERSION` in `js/app-update.js` to the same new value; an automated test checks that they match.

No secrets or API keys are required for the planned V1 integrations. Do not add server functions or environment-dependent runtime services without explicit approval.

## Privacy and network use

- The app has no account or application backend in V1.
- The saved location and settings are stored locally in the browser.
- GPS is requested only when the user presses the location-refresh control; the app must not continuously track location.
- Weather requests send the saved latitude and longitude (and the elevation, when it is known) to Open-Meteo. The last good response is cached on the device (`eots.weather.v1`) with its fetch time, so stale data can be clearly labelled.
- Astronomy calculations, facts, the object catalog, and the Sky Map (including saved pictures) are processed locally. Nothing is uploaded.
- Do not add analytics, tracking pixels, advertising, or runtime AI services.

## Documentation

- [`CLAUDE.md`](CLAUDE.md) — repository-wide instructions for Claude Code.
- [`docs/PROJECT_SPEC.md`](docs/PROJECT_SPEC.md) — authoritative product and functional specification.
- [`docs/ASTRONOMY_CONTRACT.md`](docs/ASTRONOMY_CONTRACT.md) — astronomy-engine usage and coordinate correctness requirements.
- [`docs/ALIGNMENT_AND_POINTING.md`](docs/ALIGNMENT_AND_POINTING.md) — setup, True North and object-reference modes, and telescope movement instructions.
- [`docs/DATA_SCHEMAS.md`](docs/DATA_SCHEMAS.md) — facts, catalog, and local persistence contracts.
- [`docs/CATALOG_SOURCES.md`](docs/CATALOG_SOURCES.md) — the source of every value in the bundled object catalog.
- [`docs/SKY_MAP_DATA_SOURCES.md`](docs/SKY_MAP_DATA_SOURCES.md) — the sources, licences, and selection of the Sky Map's star and constellation data.
- [`docs/BUILD_PHASES.md`](docs/BUILD_PHASES.md) — phased implementation plan and acceptance gates.
- [`docs/TESTING.md`](docs/TESTING.md) — automated, astronomical, responsive, and real-device testing.
- [`docs/OPEN_DECISIONS.md`](docs/OPEN_DECISIONS.md) — decisions that must be made before the affected phase.

## External references

- [Astronomy Engine JavaScript reference](https://github.com/cosinekitty/astronomy/blob/master/source/js/README.md)
- [Astronomy Engine on jsDelivr](https://cdn.jsdelivr.net/npm/astronomy-engine/)
- [Open-Meteo Forecast API documentation](https://open-meteo.com/en/docs)
