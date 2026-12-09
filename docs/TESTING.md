# Testing Strategy

## 1. Test layers

### Pure unit tests

Prioritize pure functions that do not depend on the DOM:

- True North absolute AZ/ALT instruction formatting.
- Signed delta-AZ/delta-ALT calculations, including 0°/360° wraparound.
- Altitude up/down instruction formatting.
- Angular separation.
- Bortle visibility thresholds.
- Moon interference predicate.
- Weather-window averaging and verdict selection.
- Dew-point warning predicate.
- Fact validation, target mapping, fallback, and no-repeat pool behavior.
- Storage parsing, validation, and safe-default behavior.
- Local time construction and formatting.

Keep astronomy engine calls behind small functions so tests can use fixed dates and locations.

### Integration tests

- Pinned Astronomy Engine browser script loads and exposes required functions.
- Observer/location data flows into all position calculations.
- The time scrubber updates every dependent view.
- Weather failure does not break astronomy.
- Service worker installs, activates, caches the app shell, and serves offline content.
- App update cache lifecycle surfaces an update prompt.

### Responsive and interaction tests

Required viewports:

- 390 × 844 CSS pixels.
- 768 × 1024 CSS pixels.

Also test on the actual target Android phone. Verify:

- No horizontal overflow.
- No clipping or overlapping controls.
- No controls hidden behind browser/system safe areas.
- Touch targets are at least 48 × 48 CSS pixels.
- Night mode applies to all views, dialogs, status labels, controls, and scrollbars.
- Settings and glossary are reachable without hunting through the interface.

## 2. Astronomical correctness tests

- Use fixed ISO instants and fixed observer coordinates as deterministic test fixtures.
- Compare Moon, Jupiter, and Saturn altitude/azimuth against Stellarium for the same observer and instant. Target tolerance: 0.5°.
- Include at least one Southern Hemisphere test location.
- Verify the standard azimuth convention: North 0°, East 90°, South 180°, West 270°.
- Verify object-reference delta-AZ uses the shortest signed wraparound and delta-ALT is calculated independently.
- Verify an object reference stores the object's AZ/ALT at the confirmation instant for the same observer, and that scrubbing the selected time changes the target but never the stored reference.
- Verify below-horizon references are rejected, location changes invalidate the reference, and a full reload clears it.
- Verify a target can be made the next reference for object-to-object hopping.
- Include dates around both spring-forward and fall-back daylight-saving transitions.
- Test high-latitude null twilight searches and circumpolar/no-event rise/set cases.
- Test a fixed-object catalog larger than eight entries; confirm star slots are defined and consumed sequentially.
- Confirm that the Sun is only used for twilight/darkness and cannot enter any target, detail, pointing, or fact collection.

Record the reference source, version, location, date/time, and measured difference for each external comparison. Do not claim a match from visual inspection alone.

## 3. Weather tests

Use deterministic mock responses to test:

- Low cloud cover and low precipitation probability.
- Mixed/partly cloudy conditions.
- Heavy cloud cover or high precipitation probability.
- Missing hourly values.
- API error response.
- Network timeout and the 8-second abort.
- Cached weather with a visible age label.
- Corrupt cached weather.
- A timezone/DST boundary.

The approved weather-verdict thresholds are recorded in `OPEN_DECISIONS.md` and `PROJECT_SPEC.md` §4.9, and are tested at, below, and just above each limit. Avoid tests that rely on live weather being a particular value. The P4 tests are listed in §10.

## 4. Storage and malformed-data tests

- Missing settings key.
- Valid settings key.
- Invalid JSON.
- Valid JSON with invalid field types or out-of-range values.
- Storage unavailable or quota/write exception.
- Corrupt location, weather, and seen-fact values.
- Facts file with malformed individual entries.
- Facts file with malformed top-level structure.
- Duplicate fact IDs and duplicate catalog IDs.

A bad value must not produce a white screen or crash unrelated functionality.

## 5. Offline / PWA tests

After one successful load while online:

1. Confirm the service worker controls the page.
2. Enable airplane mode.
3. Close and reopen the installed app.
4. Confirm the app shell, location/settings, astronomical calculations, catalog, facts, and pointing instructions work.
5. Confirm weather is shown as stale with its fetch age or unavailable; it must not look live.
6. Restore network and verify normal weather refresh.
7. Deploy or simulate a version change and verify the in-app update prompt and cache cleanup.

Also test a first-run offline visit: the UI must clearly explain that initial setup requires one successful online load. Do not claim full first-run offline operation.

## 6. Field test checklist

At the actual telescope location, after P7:

- Confirm saved location and elevation are sensible.
- Test True North mode using an independently established reference.
- Compare several recommended Alignment Targets against the sky and an independent reference.
- Test object-reference mode by centering a recommended bright object, confirming it, and following the relative delta-AZ/delta-ALT instruction to another object.
- Center the new target, set it as the next reference, and complete a second hop.
- Verify the hand-scale hint is understandable.
- Have a child use the app with an adult and note terminology or controls they cannot understand.
- Test deep-red night mode under actual dark conditions.
- Test “Tell the Kids” and confirm the facts are easy to read aloud.
- Leave the app open long enough to evaluate screen wake behavior.
- Test offline behavior at the observing location.

## 7. Reporting

Every phase report must distinguish:

- Automated tests run and exact pass/fail counts.
- Manual tests performed by Claude in a browser/emulator.
- Manual tests still required from the user on the actual phone.
- Tests skipped and why.
- Known failures or limitations.

Never report a test as passed unless it was actually executed.

## 8. Automated tests in this repository

Run every unit test with Node's built-in runner (Node 22 or later; nothing to install):

```bash
node --test "tests/*.test.mjs"
```

The astronomy tests run the real engine, not a stub. `tests/astronomy-engine.mjs` reads the pinned Astronomy Engine URL and integrity hash from `index.html`, downloads that file once, checks its SHA-384, and keeps it in the operating system's temp folder. It loads the file into Node the same way the browser exposes `Astronomy`. The first run therefore needs a network connection. Later runs work offline, and a file that fails the hash check is never used.

| File | Covers |
|---|---|
| `storage.test.mjs`, `settings.test.mjs`, `location.test.mjs`, `time-zone.test.mjs`, `theme-boot.test.mjs` | P1: guarded storage, settings and location records, validation, time-zone rules, and DST display formatting. P7 added the “GMT+0” → “GMT” display mapping to `time-zone.test.mjs`. |
| `astro-core.test.mjs` | Observer construction and rejection, the documented `Equator`/`Horizon` arguments, the azimuth convention, normalization, illumination, and Sun exclusion. |
| `astro-events.test.mjs` | Rise/set found and not-found cases, culmination by hour angle, the 10-minute sampling fallback, and no culmination time when a body stays below the horizon. |
| `twilight.test.mjs` | The −6°, −12° and −18° thresholds, dusk/dawn direction and order, high-latitude missing crossings, the Southern Hemisphere, and the Sun used only in `js/twilight.js`. |
| `astro-time.test.mjs` | Exact-instant invariance, including across machine time zones, and display in the observing zone across the Toronto, London and Sydney DST changes and a local/UTC date boundary. |
| `astro-diagnostics.test.mjs` | Since P7: the P2 development diagnostic stays removed. The file is absent; no module imports it; no shipped file mentions it or its `astroDebug` flag; the service worker does not precache it; and no `console.log`, `debug`, `info`, `trace`, `table`, or `dir` call remains in `js/`. (In P2–P6 it tested the diagnostic's localhost-only gate.) |
| `stellarium.test.mjs` | Moon, Jupiter and Saturn against independent Stellarium values in `stellarium-reference.json`, with azimuth and altitude each asserted within 0.5°. |
| `pointing.test.mjs` | P3: ΔAZ/ΔALT arithmetic, wraparound, the 180° tie, True North wording in every quadrant and at the boundaries, object-reference wording, display rounding, and the copied text. |
| `pointing-reference.test.mjs` | P3: confirmation-time capture, the fixed mechanical reference while scrubbing, rebasing, below-horizon rejection, the Sun, no storage writes, and reference candidates. |
| `time-selection.test.mjs` | P3: the captured instant and 12-hour range, slider steps and clamping, the clock moving on, “Tonight at 10 PM” edge cases across DST, and the zoned wall-time helpers. |
| `sky.test.mjs` | P3: the sky snapshot from the P2 modules, the 6 PM–2 AM scrub, states, sorting with missing values, and circumpolar/never-rising cases. |
| `object-view.test.mjs` | P3: detail value text, honest no-event text, observing-zone formatting across DST, and route parsing (no Sun route). |
| `weather.test.mjs` | P4: the Open-Meteo URL, variables, and units; elevation only when known; reply validation with nulls kept as null; the 8-second abort; every failure resolving without throwing; no request offline; and weather isolated in `js/weather.js`. |
| `weather-cache.test.mjs` | P4: the `eots.weather.v1` record, revalidation on read, matching by coordinates and elevation, corrupt and unavailable storage, independence from other keys, and age text. |
| `outlook.test.mjs` | P4: the verdict thresholds and inclusive limits, maximum precipitation probability, 75% coverage, the `[dusk, midnight)` window across DST and high latitudes, Magnus and the dew warning, and the weather time-zone choice. |
| `weather-controller.test.mjs` | P4: one request per location, duplicate-tap prevention, cancelling a request on a location change, keeping the last good forecast on failure, and storage failures. |
| `catalog.test.mjs` | P5: bundled catalog validity and coverage, guide stars, fact targets against `facts.json` labels (read-only), provenance rows, strict non-coercing validation, duplicate ids, and loading failures. |
| `fixed-objects.test.mjs` | P5: the sequential single-slot rule (recorded engine calls for more than 8 objects, batch equals individual, a wrong order detected), the 1000 ly fallback, circumpolar and never-rising stars, and reuse of the highest point while scrubbing. |
| `bortle.test.mjs` | P5: limits by class, inclusive boundaries, either-mode rule, off or no-class hides nothing, Moon and planets never removed, null magnitude unassessed, and settings persistence. |
| `moon-interference.test.mjs` | P5: separation values, symmetry, RA wraparound, stability near 0° and 180°, the strict 60% and 30° boundaries, altitude conditions, no warning for the Moon, and the stable deprioritising. |
| `catalog-sky.test.mjs` | P5: catalog entries in the snapshot, Moon interference on real positions, deprioritising, the Bortle filter on real entries, Alignment Targets, and catalog-star references with rebasing. |
| `stellarium-fixed.test.mjs` | P5: 18 catalog positions against independent Stellarium values in `stellarium-fixed-reference.json`, with each axis within 0.5°. |
| `facts.test.mjs` | P6: the versioned facts file, 165 records, unique permanent ids in the approved scheme, exact target and category counts, the content hash against the P5 source, strict non-coercing validation, duplicate ids, the old plain-array shape rejected, loading failures, and the service-worker precache list. |
| `fact-selection.test.mjs` | P6: subjects, the exact → constellation → General chain for every body and catalog object, unknown targets and empty pools, the Sun on every path, the dashboard's highest-object rule on a real sky, no repeats and per-pool exhaustion with a seeded random source, and the display text. |
| `fact-history.test.mjs` | P6: the `eots.seenfacts.v1` record, session scoping through `sessionStorage`, reload in the same session, corrupt and tampered records, unavailable storage, and no writes to other keys. |
| `wake-lock.test.mjs` | P7: Keep the screen on, with a fake Wake Lock API and document. Unsupported API, off by default, enable and request, duplicate prevention, disable and release, release when hidden, reacquire when visible, a lock released by the system, request and release failures, no unhandled rejections, the status text for every state, corrupt or unavailable storage, and other settings preserved. |
| `app-update.test.mjs` | P7: the real `sw.js` run with recording stand-ins (v9 since P8, and its file list, install order ending in `skipWaiting`, a failed install, activation deleting only obsolete `eots-` caches then claiming, no storage access, the version reply). `APP_VERSION` equals the cache name. The update watcher with real `MessageChannel` replies: first install, no update, one prompt per new version, a new worker already controlling at start-up, older worker, silent or failing workers, stale answers, and the hourly check limit. The banner: hidden at first, shown once, Reload runs once, Later. |
| `sky-projection.test.mjs` | P8: the projection against an independent vector oracle on a 5° grid, the zenith, horizon, and N/E/S/W (East on the left), equidistance, azimuth wrap, null for below-horizon and non-finite values, and dot sizes. |
| `sky-map-data.test.mjs` | P8: both data files' versions, sources, commits, and CC BY-SA 4.0 licences against `tools/build-sky-map-data.mjs` and `SKY_MAP_DATA_SOURCES.md`; no `western_SnT` and no artwork; the count, real numbers, order, the selection rule, and no Sun; each P5 star linked once within 5″; strict validation and duplicates; and loader failures (network, HTTP, invalid JSON, invalid data, timeout, figures missing). |
| `sky-map.test.mjs` | P8: background stars equal to direct engine calls; 30 stars in strict slot order; the 1000 ly fallback; 37 positions against Stellarium (`stellarium-skymap-reference.json`); named stars once at P5 positions; the Moon and planets equal to `bodyPosition`; the exact instant and a 0.5 s change; north and south; a zone-only versus a location change; partial figures; no Sun at any hour; Bortle classes 1–9 at the boundary; P5 rules for named and deep-sky objects; non-overlapping labels; well-formed, finite, self-contained SVG; the export's contents and no coordinates; file names in the zone; and the time label. |
| `sky-map-export.test.mjs` | P8: the PNG signature check; the SVG file; saving SVG and PNG with a recording stand-in (1600 × 2368 canvas, URLs released); and every failure path (unsupported, SVG blob, decode, no context, no blob, wrong type, wrong bytes, read failure, canvas error), each with an honest message and nothing offered. |

The azimuth oracle is spherical geometry, independent of the code under test:

- A point on the meridian south of the zenith is at 180°, and one north of the zenith at 0°.
- On the celestial equator, hour angle −6 h is due east (90°) and +6 h due west (270°).

Real bodies are also checked: due south at a northern transit, due north at a southern one, rising in the eastern half of the sky, and setting in the western half.

Fixture sites are public landmarks (`tests/astro-fixtures.mjs`). They are not anyone's home location, and every instant is a fixed ISO string ending in `Z`.

### Stellarium reference comparison (P2 gate)

`tests/stellarium-reference.json` records every comparison:

- the Stellarium version and settings;
- the observer for each fixture: site, latitude, longitude, elevation and time zone;
- the UTC instant;
- the Stellarium and Astronomy Engine azimuth and altitude;
- the absolute difference for each.

The Stellarium values were generated by a Stellarium script and written into the file by a program, not typed by hand.

The reference is **Stellarium 26.3** (v26.3.0) on Windows 11, with these settings:

- Atmosphere on, so refraction is applied (1013 mbar, 15 °C).
- Topocentric coordinates and azimuth measured from North. Both are Stellarium defaults, and the agreeing results confirm them.
- Values are Stellarium's apparent `azimuth` and `altitude`.
- The observer location was set with `setObserverLocation` and the instant with `setDate(…, "utc")`.

Both systems used the same observer and the same UTC instant. The table rounds to 4 decimal places.

| Fixture | Observer | UTC instant | Object | Stellarium AZ / ALT | Calculated AZ / ALT | \|ΔAZ\| / \|ΔALT\| |
|---|---|---|---|---|---|---|
| N1 | Greenwich 51.4779° N, 0.0015° W, 46 m | 2026-12-22 21:00 | Moon | 131.5650° / 58.4154° | 131.5634° / 58.4152° | 0.0016° / 0.0003° |
| N1 | Greenwich | 2026-12-22 21:00 | Saturn | 225.4646° / 30.2130° | 225.4675° / 30.2120° | 0.0030° / 0.0011° |
| N2 | Greenwich | 2026-12-21 02:00 | Jupiter | 136.9112° / 44.9942° | 136.9124° / 44.9944° | 0.0012° / 0.0001° |
| S1 | Sydney Observatory 33.8597° S, 151.2049° E, 43 m | 2026-12-30 18:00 | Moon | 47.5111° / 53.3461° | 47.5120° / 53.3462° | 0.0009° / 0.0001° |
| S1 | Sydney Observatory | 2026-12-30 18:00 | Jupiter | 345.2555° / 41.4004° | 345.2544° / 41.4009° | 0.0010° / 0.0005° |
| S2 | Sydney Observatory | 2026-12-05 11:30 | Saturn | 315.0420° / 45.5562° | 315.0384° / 45.5548° | 0.0036° / 0.0014° |

Every comparison passes the 0.5° tolerance. The largest difference is 0.0036° in azimuth. Each object is at least 30° above the horizon, so refraction-model differences near the horizon do not dominate.

## 9. P3 tests: sky list, time scrubber, and pointing

### Unit tests (Node, real engine)

Fixtures are fixed public sites and instants: Greenwich on 2026-12-22 (6 PM to 2 AM London time) and Tromsø on 2026-12-09 and 2026-12-23.

**Sky list and scrubbing** (`sky.test.mjs`)

- The snapshot has exactly the eight `OBSERVABLE_BODIES`, never the Sun; `#object/sun` is not a route.
- Positions equal `bodyPosition` at the selected instant.
- Scrubbing Greenwich from 6 PM to 2 AM hour by hour gives these states:
  - Saturn and Neptune are up until midnight and set (about 00:35 and 00:02 UTC).
  - Jupiter is “rising later” until it rises (about 20:38), then up.
  - Mars is “rising later” until it rises (about 21:37), then up.
  - Mercury stays down; the Moon's azimuth increases.
- Sorting: by altitude (default), magnitude, and best time. Missing magnitudes and best times sort last.
- Tromsø: a Moon that never rises and a circumpolar Moon give no event times and no invalid values.
- Engine failures for magnitude or events give `null`, never invented values; with no engine the snapshot throws.

**Time selection** (`time-selection.test.mjs`)

- The exact captured instant and the exact 12-hour end; slider steps, endpoints, and clamping.
- A plan keeps its instant as the clock moves and becomes Now when it arrives.
- “Tonight at 10 PM”:
  - selected at 6 PM London;
  - more than 12 hours away for Sydney at the same instant;
  - edges at exactly 10 AM, exactly 10 PM, after 10 PM, and after midnight;
  - Toronto on both 2026 DST dates;
  - no zone gives no time.

**Pointing arithmetic and wording** (`pointing.test.mjs`)

- ΔAZ: 350°→10° is +20° and 10°→350° is −20°.
- Every pair on a 7.5° grid stays in [−180°, 180°) and lands on the target.
- An exact 180° difference gives −180° (toward West).
- True North: 0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°, and the 0°/360° and 180° rounding boundaries.
- Rounding is display-only; the full-precision deltas are kept.

**Mechanical reference** (`pointing-reference.test.mjs`)

- Confirming Saturn at 21:00 UTC stores exactly `bodyPosition(Saturn, 21:00)`.
- Scrubbing to 22:00, 23:00, and 00:00 recalculates Jupiter each time. The stored reference stays identical even though Saturn moves more than 5° in azimuth, and every delta is measured from the stored numbers.
- Rebasing to Jupiter at 22:30 stores Jupiter's position at 22:30.
- A below-horizon object (Mercury) or the Sun can never become the reference, and a failed confirmation keeps the previous one.
- Store operations write nothing to `localStorage` or `sessionStorage`, and the reference modules' code does not reference storage.

**Details** (`object-view.test.mjs`)

- Units and compass directions; magnitude “lower is brighter”, or “Not available”.
- Event times in the observing zone across both Toronto DST changes.
- No-event, circumpolar, and never-rising text with no `Invalid Date`, `NaN`, or `Infinity`.

### Browser checks (Chrome, static server)

These were run against `python -m http.server` with Chrome DevTools Protocol scripts kept outside the repository. A controlled page clock fixes the instant, the device zone is deliberately `America/Toronto`, and the observing zone is `Europe/London`. The scripts checked:

- **Sky list and sorting:** list contents, the rising-later and down states, and all three sorts, by tap and by arrow keys.
- **Scrubber input:** keyboard (arrows, Home, End), touch drag, and 93 rapid input events, after which only the final position is shown.
- **Scrubber presets:** Now, “Tonight at 10 PM” at 6 PM, 10:30 PM, and 8 AM, a plan reaching its time, the provisional device-zone note, and no location.
- **Scrubbing results:** the 6 PM–2 AM scrub, matching the unit test.
- **Details and navigation:** AZ/ALT, magnitude, and events; the deep link; the back link through history; `#object/sun` showing home; and Tromsø circumpolar and never-rising text.
- **Setting a reference:** candidates up right now, highest first. Choosing a candidate (by tap or arrow keys) does not activate it. Confirmation returns to the previous view and captures the AZ/ALT at the confirmation instant.
- **Using the reference:** relative directions and signed deltas, and scrubbing 2 hours that leaves the captured reference text identical while the target changes and is labelled a plan.
- **Copy directions:** the copied text read back from the clipboard, and a forced copy failure with its message.
- **Rebasing and other modes:** rebasing from a future-scrubbed detail captures at the actual time and returns to Now. True North works in the east and west quadrants. Clear works.
- **Clearing the reference:** a full reload and a coordinate change clear it; a time-zone-only change keeps it. `localStorage` is unchanged by reference actions.
- **Help, accessibility, and layout:** Help wording and accessible names. At 390 × 844 and 768 × 1024: no overflow, clipping, overlap, or covered controls, and every target at least 48 × 48.
- **Themes and the network:** every visible colour comes from the active palette in both themes. Network requests go only to the app and the pinned engine, with zero console errors.
- **Offline and upgrade:** offline, with the server stopped and DNS blocked, the list, scrubber, details, capture, rebase, True North, Settings, Help, and theme all work from the service-worker cache. The P2 (`eots-shell-v3`) to P3 (`eots-shell-v4`) upgrade keeps the saved settings and location and deletes the old cache.

The P0/P1/P2 browser regression scripts were re-run with only their expected cache name (v4) and shell-file list updated. In the P1 keyboard check, a radio group counts as one Tab stop, which is standard browser behaviour.

### Manual checks on the phone

- Touch scrubbing outdoors.
- Copy directions into another app.
- Confirm a reference on a real object, hop to a second object, and rebase.
- Night mode readability.

## 10. P4 tests: weather, darkness window, and observing outlook

### P4 unit tests (Node)

No unit test calls the real weather service. Replies are deterministic fixtures in Open-Meteo's exact shape (`tests/weather-fixtures.mjs`), `fetch` and the timers are injected, and locations are the public Greenwich, Toronto, Santiago, and Tromsø fixture sites. The window tests use the real engine through P2's `searchTwilight`.

**Request and validation** (`weather.test.mjs`)

- The URL has the documented endpoint, current and hourly variables, units, `timezone=auto`, `timeformat=unixtime`, and `forecast_days=3`, with no API key; elevation is sent only when known; coordinates are never in exponent notation; invalid coordinates send nothing.
- Valid replies become instants and plain values; `null` readings stay `null`.
- Wrong units, bad times, uneven hours, mismatched array lengths, out-of-range values, and non-objects are rejected; an API error object is reported with its reason.
- The 8-second abort, including a timeout while the body is being read; the real timer is cleared after a reply.
- HTTP errors, API errors, invalid JSON, invalid data, network failures, cancellation, and an offline browser all resolve with a reason and never throw.
- Only `js/weather.js` mentions the weather service or calls `fetch`; the astronomy, scrubber, and view modules do not import weather.

**Cache** (`weather-cache.test.mjs`)

- The saved record's fields; loading returns the same forecast as the live reply.
- Matching: a time-zone-only change still matches; other coordinates or elevation do not; unknown elevation is `null`.
- Missing, unavailable, unreadable, corrupt, and tampered records are safe and never used; a corrupt weather record does not affect location or settings.
- Age is whole minutes, never negative, with minute, hour, and day wording.

**Verdict, window, and dew** (`outlook.test.mjs`)

- Thresholds: each tier below, exactly at, and just above both limits; either partly-cloudy limit alone gives Stay inside; missing values are refused, never 0.
- One wet hour in a dry evening raises the maximum precipitation probability; averaged boundaries are inclusive.
- Samples are selected by instant in `[start, end)`, including a half-hour-offset grid.
- Coverage: missing samples are skipped while coverage is at least 75%; below that there is no tier; a window outside the forecast or shorter than one hour step gives no tier.
- Window: Greenwich dusk equals P2 `searchTwilight` and ends at the next London midnight. After midnight, the coming evening is used. Toronto works on both 2026 DST dates and across the UTC date. A Santiago skipped midnight is handled. A missing zone, no dusk, dusk after midnight, and a too-short window are explicit. Tromsø midsummer and polar night are covered.
- Dew: Magnus against published values and at 100% humidity; out-of-domain inputs give `null`. The returned dew point is preferred. The 3.0 °C boundary is inclusive at forecast precision. The minimum spread and its time are reported. Insufficient data is unavailable.
- The weather time zone: P1 zone first, then the provider zone, otherwise none.

**Controller** (`weather-controller.test.mjs`)

- The first location loads the saved forecast and makes one request.
- Repeated refreshes while a request is pending make no new request. The same coordinates never fetch again.
- New coordinates cancel the old request and never show the old place's weather. An elevation change is a new request.
- A failure keeps the last good forecast on screen and in storage. With no saved forecast, nothing is written.
- A reply that cannot be saved is still shown, with the failure reported. Storage unavailable still works for the session.
- Clearing the location clears weather.

### P4 browser checks (Chrome, static server)

These were run against `python -m http.server` with Chrome DevTools Protocol scripts kept outside the repository. Open-Meteo was answered by a deterministic stand-in through the DevTools `Fetch` domain, so no check depended on live weather. The page clock was fixed (Greenwich, 22 December 2026, 6 PM London time), the device zone was `America/Toronto`, and the app's `fetch` calls were counted. The scripts checked:

- **Tonight card:** darkness and twilight times equal the P2 functions, the Moon's illumination, and the button that moves to the sky list.
- **Outlook:** the window label in the observing zone; every tier and boundary through the page (clear, partly cloudy, stay inside for cloud and for one rainy hour, incomplete); the dew warning, its boundary, the Magnus-derived case, and unavailable dew; conditions, freshness, attribution, and Help.
- **Requests:** exactly one request on load with the documented URL, and the cache record written. Location and settings records are untouched. None from 49 slider moves, 5 route changes, timer ticks, or time-zone-only changes (which relabel times only).
- **Refresh:** a pending state with “Updating…”, duplicate taps ignored with feedback, one request, then “Weather updated.”
- **Ageing:** after 75 minutes the data is no longer called current.
- **Failures:** network failure, HTTP 503, API error, unreadable JSON, and invalid data each keep the saved forecast and cache unchanged and say so. A request with no answer is abandoned after about 8 seconds. With no cache, the outlook is unavailable while darkness, the sky list, scrubbing, details, True North pointing, Settings, theme, and Help all still work.
- **Location and zones:** new coordinates make one new request and never show the old weather. The device zone is labelled provisional. With no P1 zone, the provider zone is used with a note and is not written to the location; a fixed-offset provider zone is not used. Without a location there is no weather card and no request. Tromsø midsummer shows no-dusk explanations.
- **Connectivity:** with the browser offline, nothing is requested and the saved forecast is labelled; coming back online retries once.
- **Network and console:** requests go only to the app, the pinned engine, and the forecast URL, with zero app console errors.
- **Layout and themes:** at 390 × 844 and 768 × 1024, the loading, stay-inside, dew-warning, live, cached-error, unavailable, provider-zone, and offline states have no overflow, clipping, overlap, or covered controls, and every target is at least 48 × 48. Every visible colour comes from the active palette in both themes.
- **Offline relaunch** (server stopped, DNS blocked): the app runs from the service worker. In airplane mode (browser offline) no request is made and nothing is logged. With the browser online but the network blocked, the failure is shown with the saved forecast.
- **Upgrade:** P3 (`eots-shell-v4`) to P4 (`eots-shell-v5`) keeps the saved settings and location, caches the five new modules, and deletes the old cache.

The P0–P3 browser regression scripts were re-run with their expected cache name (v5) and shell-file list updated. The forecast URL is allowed in their network audits and answered by the same stand-in. In the P1 offline relaunch check, the “every response from the service worker” rule is applied to the app and engine responses, as in the P3 script, because the forecast is meant to come from the network.

### P4 manual checks on the phone

- The outlook and current conditions for the saved location on a real network, compared with another forecast source.
- Refresh weather on mobile data, and the saved-forecast label in airplane mode.
- Readability of the weather card outdoors and in night mode.

## 11. P5 tests: catalog, Bortle filter, Moon interference, and Alignment Targets

### P5 unit tests (Node)

The files are listed in §8. Key points:

- **Catalog.**
  - `catalog.json` validates and drops nothing.
  - It has at least 15 deep-sky objects, 20 stars, and 8 constellations (M81 and M82 separate; Orion present).
  - Each constellation names a real guide star.
  - No entry is the Sun, the Moon, or a planet.
  - Every `factTarget` is an existing `facts.json` label. The file is only read.
  - `docs/CATALOG_SOURCES.md` has a row for every id.
  - Validation rejects missing and wrongly typed values instead of coercing them, drops every copy of a duplicated id, and never changes its input.
- **Slot rule.**
  - For 20 objects (more than 8), the recorded `DefineStar`, `Equator`, `SearchRiseSet`, and `SearchHourAngle` calls show each object's calculations finishing before the next object is defined.
  - Batch and individual results are identical for all 43 objects, and positions are distinct.
  - A deliberately wrong define-all-first order gives wrong positions for all but the last object. This shows that the equality check can catch the mistake.
- **Stellarium.**
  - 18 catalog positions match Stellarium 26.3: 10 stars, 2 guide-star positions (Alnilam), and 6 deep-sky objects, at Greenwich (2026-12-22 21:00Z) and Sydney (2026-12-05 11:30Z).
  - Azimuth and altitude are each within 0.5°. The largest gap is M45 at 0.28° in azimuth, from a different cluster centre; most are under 0.01°.
  - The P2 fixtures are unchanged.
- **Bortle.**
  - The approved limits; telescope limit = naked-eye limit + 4.5, which is exact at 0.1.
  - Inclusive at the limit and hidden just beyond it.
  - Either-mode rule; off, or on without a class, hides nothing; the Moon and planets are always kept; `mag: null` is unassessed.
  - Deterministic and non-mutating.
  - Persisted through `updateSettings` with other and unknown settings kept.
- **Moon interference.**
  - Separation 0°, 90°, and 180°, across the pole, Vega–Altair ≈ 34.2°, and wraparound at 0h/24h.
  - No NaN near 0° or 180°.
  - Exactly 60% and exactly 30° do not trigger.
  - Altitude exactly 0 does not trigger, for either the Moon or the target.
  - No warning for the Moon.
  - Deprioritising moves only affected deep-sky objects and keeps every other order.
- **Alignment and references.**
  - Only bright Moon, planets, and naked-eye stars that are up; never deep-sky objects, guide stars, or the Sun.
  - Deterministic ranking, with low targets marked.
  - A catalog-star reference stores its id and AZ/ALT at confirmation and stays fixed while the slot is reused.
  - Hopping from a planet to M31 works.
  - Below-horizon and look-alike objects are rejected.

### P5 browser checks (Chrome, static server)

These run in Chrome 158 against a real static server, with the Open-Meteo stand-in:

- **Online (83 checks).**
  - The v6 cache holds `catalog.json` and the new modules.
  - The Moon and planets list is unchanged.
  - The groups are collapsed by default, with “N up now” counts.
  - M45 is moved last with the Moon badge and hint; Aldebaran is warned about but not moved; there is no badge on the Moon.
  - Guide-star labelling, and sorting in the groups.
  - Details for M42, M45, Orion, the Double Cluster, the Moon, and Jupiter.
  - A deep link to `#object/m31` at launch; `#object/sun` and unknown ids go home.
  - Bortle off, on without a class, class 9 (M57 hidden and named; M27 and the Double Cluster kept), class 1, and off again. The setting is saved with other settings kept and survives a reload.
  - The Help table and text.
  - Alignment Targets at the current time while the scrubber is at +2 h.
  - Selecting is not confirming; confirming Capella resets the time to Now; the hop to M31; a fixed reference ten minutes later; rebasing to M31; the hop to M13; a below-horizon star refused.
  - A time-zone change keeps the reference; a location change clears it; a reload clears it.
  - Low targets marked (Sydney).
  - The pointing page says the app can’t detect, track, or calibrate the telescope and doesn’t use the compass or motion sensors.
  - Layouts at 390×844 and 768×1024 with 48 px targets, and both themes, for Settings, Help, pointing, home with the groups open, and object details.
  - Scrub timing.
  - Network audit and zero console errors.
- **Offline (11 checks).** With the server stopped and DNS blocked, the catalog, details, Bortle filter, star alignment and confirmation, and layouts all work, with zero errors.
- **Upgrade (8 checks).**
  - A P4 build (v5) with night mode, wake lock, and an unknown setting saved upgrades to v6; the v5 cache is deleted; every P5 file is cached.
  - Settings and location are kept, night mode is applied, the groups appear, and the filter defaults to off.
  - Zero errors.
- **P0–P4 regressions.** The earlier harnesses run again with service-worker v6 and the P5 files in their shell lists. In the P3 pointing checks:
  - the expected candidates are the P5 Alignment Targets (Uranus and Neptune are no longer offered);
  - candidate rows are addressed by stable id;
  - each load waits for the catalog.

  In the P1–P3 layout scans, controls inside a collapsed sky group are skipped. A closed `<details>` still gives its contents layout boxes, but they are not drawn and cannot be tapped (`checkVisibility()` is false), so they cannot overlap anything. The groups are opened, and their contents measured, in the P5 layout checks.

  The P1 copy also takes viewport screenshots instead of full-page ones, as the later harnesses do. With every Help section open, the longer P5 Help page at 3× density is larger than Chrome can capture in one image, so the capture never returned. The layout checks measure the page itself, not the screenshots.

  Before its accessible-name and Tab-order checks on the home view, the P1 copy opens the sky groups. Contents of a closed group are correctly left out of the accessibility tree and the Tab order, and opening the groups means every catalog link is checked for a name, Tab reachability, and a visible focus ring.

### P5 manual checks on the phone

- The catalog groups, details, and badges are readable outdoors and in night mode.
- Scrubbing stays responsive with every group open.
- The Bortle switch and class picker work by touch.
- Centre a recommended bright star, confirm it, and hop to a deep-sky object.
- Use “I’m on this object” on a deep-sky object and hop again.
- With a bright Moon, check that nearby deep-sky objects show the badge.
- Airplane-mode relaunch shows the catalog.


## 12. P6 tests: facts and “Tell the Kids”

### P6 unit tests (Node)

The files are listed in §8. Randomness comes from a seeded generator (mulberry32), so every sequence is repeatable. Key points:

- **The facts file** (`facts.test.mjs`).
  - It is `{ "version": 1, "facts": [...] }` with exactly 165 records, each with exactly `id`, `target`, `category`, and `text`.
  - Ids are unique and follow the approved scheme (target slug plus a three-digit sequence in file order).
  - Exact counts per target (15 targets) and per category, and no Sun target.
  - Integrity: without the ids and serialised as the P5 file was, the content hashes to the P5 file's SHA-256.
  - Validation keeps every bundled fact, returns frozen copies, and never changes its input.
  - Each kind of malformed record is rejected with its reason and never coerced. Dropped records are warned about by index, id, and reason, never their text.
  - Every copy of a duplicated id is dropped, the same way every time. The old plain-array shape, a wrong version, and a missing list are rejected as a whole.
  - `loadFacts` asks only for `./facts.json`. Network failure, a missing file, HTTP errors, invalid JSON, a wrong schema, and a timeout all resolve with a reason.
  - `sw.js` uses `eots-shell-v7` and precaches `facts.json` and every module in `js/`.
- **Selection** (`fact-selection.test.mjs`).
  - All 8 bodies and 43 catalog objects resolve against an independently written table: 16 exact, 3 constellation (Rigel, Betelgeuse, M42 to Orion), and 32 General.
  - The exact target wins over the constellation. Unknown targets, missing pools, and empty pools fall through the chain. With no pool at all the result is an explicit “no facts”, never an empty fact.
  - The Sun is rejected as an entry, as an exact label, and as a constellation label, in any case or spacing. A Sun fact in the data is dropped. The dashboard skips a Sun entry even when it is highest.
  - Dashboard rule on a real sky (Greenwich, 2026-12-22 21:00Z): the chosen entry equals the independently computed highest object above the horizon (the Perseus guide star). Its fact comes from General, and the same snapshot always gives the same subject.
  - Ties go to list order. The Bortle filter can hide the highest object. Nothing up gives no subject and a General fact.
  - No repeats: for four seeds and every pool, three full rounds each show every fact exactly once, and no fact is ever shown twice in a row. The 25-fact General pool gives 25 consecutive distinct facts.
  - Exhausting Jupiter resets only Jupiter; the Saturn and General histories are unchanged.
  - “Another one” uses the same chain and history; Rigel and Betelgeuse share the Orion history.
  - A one-fact pool repeats only after it is used up.
  - Stale, duplicated, or foreign history ids are ignored. The same seed gives the same sequence.
  - `randomIndex` handles 0, values just below 1, 1, NaN, and negatives.
  - The source and subject lines, including “the Moon”.
- **History** (`fact-history.test.mjs`).
  - Nothing is read or written until the first fact.
  - The record's shape. A reload in the same session keeps the history; a new session ignores and then replaces the old record.
  - Corrupt, wrong-version, and session-less records are ignored without throwing. Invalid pools are skipped individually, and a stored `__proto__` key stays an ordinary key.
  - With storage unavailable or failing, the history lasts for the page. Without `sessionStorage`, each page load is its own session, and a malformed stored session id is replaced.
  - Only `eots.seenfacts.v1` (and the session id in `sessionStorage`) is written.
  - With the real Saturn pool, no repeat across a reload.
- **Harness update.** `weather.test.mjs` lists the modules allowed to call `fetch`. `facts.js` was added with the same checks as `catalog.js`: a relative `./facts.json` URL and no `http(s):` address. The P6 modules were added to the list of files that must not load weather.

### P6 browser checks (Chrome, static server)

These run in Chrome 159 against a real static server. Open-Meteo is answered by the stand-in, and the clock is fixed at Greenwich, 22 December 2026, 9 PM London time.

- **Online (47 checks).**
  - The v7 cache holds `facts.json` and the four new modules. The cached `facts.json` is byte-for-byte the repository file. Facts are requested once, from `./facts.json`.
  - Dashboard:
    - The card shows **Show a fact**. A tap names the subject (“Highest in your sky at 9:00 PM: Perseus.”) and shows an approved General fact with its category and source line.
    - The route, slider, view, and reference are unchanged.
    - 25 taps show all 25 General facts without a repeat. The 26th starts the pool again, not with the fact just shown.
  - Session: the history is stored with the `sessionStorage` session id. A reload keeps it; a new session starts fresh.
  - At a planned time (+3 h), the named subject is one of the objects up then.
  - Keyboard and accessibility:
    - Enter and Space each give another fact. Focus stays on the button, with a visible ring.
    - The button is in the Tab order and named “Another one”. The fact area is a polite live region.
  - Details:
    - Jupiter, the Moon, M42, Vega, Mercury, M81, Orion, M45, M13, and Albireo each show an approved fact from the expected pool, with the expected source line.
    - Jupiter's 10 facts appear without a repeat, then only Jupiter's pool starts again.
    - Scrubbing keeps the fact. Pointing, “use as my reference”, and About it remain. Opening another object clears the fact.
  - The Sun: `#object/sun` shows home, and no subject or source line names the Sun. Approved texts may mention it in comparisons; 18 do.
  - Layout at 390 × 844 and 768 × 1024 with a fact shown, on home (groups open) and on details: no overflow, clipping, overlap, or covered controls, and 48 px targets. Both themes use only palette colours.
  - Without a location, the dashboard explains and gives a General fact.
  - Network audit and zero console errors.
- **Failures (21 checks).** `facts.json` is answered by the test, with the service worker bypassed.
  - HTTP 404, a network failure, invalid JSON, the old plain-array shape, and an empty list each show a visible, recoverable message, with no button and no blank fact. The sky list, groups, details, and pointing keep working, with no exceptions.
  - Malformed and duplicated records are dropped with warnings giving index, id, and reason, never the text; the valid fact is used.
  - With no pool in the chain, the card says there is no fact to show. Corrupt saved history is replaced.
- **Offline (9 checks).** With the server stopped and DNS blocked, `facts.json` comes from the service worker. Dashboard facts, details facts (with the Orion fallback), and “Another one” work, as do layouts and themes, with zero errors.
- **Upgrade (7 checks).** A P5 build (v6) with night mode, a Bortle class, and an unknown setting upgrades to v7. The v6 cache is deleted and every P6 file is cached. Settings and location are kept, and night mode is applied. Tell the Kids works at once, with zero errors.
- **P0–P5 regressions (523 checks, all passing).** The earlier harnesses are re-run as P6 copies with these changes:
  - service-worker cache v7, and the P6 files added to their shell lists;
  - in the P1–P4 harnesses, page text reads Chrome 159's “GMT+0” as “GMT”.

  Chrome 159 formats Europe/London's winter short zone name as “GMT+0”, where Chrome 158 (used for P5) formatted it as “GMT”. Run with Chrome 159, the unchanged P5 harness fails the same P4 time-label checks on the unchanged P5 build. The app's formatting code is unchanged. Only a whole “GMT+0” token is mapped, so offsets such as “GMT+11” are still checked.

  Before facts are first requested, P6 writes nothing to `localStorage` or `sessionStorage`. The P3 check that `sessionStorage` holds only the test clock therefore still passes.

### P6 manual checks on the phone

- After the deployed update, check that the app is on the new version (v7), and that Tell the Kids appears on home and in details.
- Tap through several facts on an object and on the dashboard, and check that none repeats until the pool is used up.
- Read facts aloud in the red theme in the dark.
- Use airplane mode after one online load, and check that facts still appear.

## 13. P7 tests: Wake Lock, updates, offline hardening, and polish

### P7 unit tests (Node)

The files are listed in §8.

- **Keep the screen on** (`wake-lock.test.mjs`, 22 tests). A fake Wake Lock API records every request and release, and a fake document controls visibility.
  - An unsupported API (missing, or without `request`) reports “unsupported” and requests nothing.
  - Off by default: nothing is requested at start-up unless `wakeLockEnabled` is saved as `true`.
  - Turning it on requests exactly one `screen` lock. Repeated taps while a request is pending never start a second request or hold two locks.
  - Turning it off releases the held lock, and a lock that arrives after the switch was turned off is released at once.
  - Hidden releases the lock; visible requests one new lock only when the switch is on. A lock that arrives while hidden is released.
  - A lock released by the system, or one that arrives already released, is reported as released and is not re-requested until the user returns.
  - A refused request and a failing release are reported with a plain status, and no unhandled rejection occurs.
  - The status text for every state. Corrupt or unavailable storage: the switch works for the session, and the status says the choice could not be saved. Turning it on and off keeps every other setting and unknown fields.
- **Updates** (`app-update.test.mjs`, 21 tests).
  - The real `sw.js` runs against recording stand-ins for `caches`, `fetch`, and the worker scope. It checks the v8 cache name and file list (every module in `js/`, both data files, no diagnostic), the install order (shell files with `cache: 'reload'`, then the pinned engine with its integrity hash, then `skipWaiting`), a failed download failing the install without `skipWaiting`, activation deleting only obsolete `eots-` caches before `clients.claim`, no storage access in the worker's code, and the version reply on a `MessageChannel` port (other messages ignored).
  - `APP_VERSION` in `js/app-update.js` equals the worker's cache name.
  - The watcher, with workers that answer through a real `MessageChannel`. Covered: no service worker support; the first install (no controller, then one) shows nothing; the same version shows nothing; a different version shows the prompt once, and again only for a later version; a new worker already in control when the page starts is detected; a worker older than the page is still reported; silent, throwing, and `null` workers show nothing; an answer from a worker that is no longer in control is ignored; and `check()` asks the browser at most once an hour and never while offline.
  - The banner: hidden at first; shown once however often it is asked; **Reload** reloads exactly once and disables both buttons; **Later** hides it and announces when the update applies, and a newer version shows it again.
- **Removal guard** (`astro-diagnostics.test.mjs`, rewritten). P7 removed the P2 development diagnostic, so its gate tests no longer had anything to test. The file now checks that the diagnostic stays removed and that no debug logging remains in `js/`.
- **Harness updates.** `facts.test.mjs` checks for `eots-shell-v8` instead of `v7`. `time-zone.test.mjs` adds the “GMT+0” display mapping and its unchanged cases (“GMT+1”, “GMT+11”, “GMT+05:30”, named zones), and checks London winter (“GMT”), London summer, and Sydney.

### P7 browser checks (Chrome, static server)

These run in Chrome 159 against a real static server, with the Open-Meteo stand-in and a fixed clock. A Chrome start-up script records wake-lock requests and releases and can make the API unavailable, refuse a request, or fail a release. A tab switch hides the page for real.

- **Online (40 checks).**
  - First install: the worker takes control with no update prompt and no reload. The cache is `eots-shell-v8` only and holds every app file, both data files, and the pinned engine; the diagnostic is neither cached nor served, and `?astroDebug=1` shows the normal app. A reload with no new version shows no prompt.
  - London winter times read “GMT”, including the weather age label.
  - Keep the screen on: off by default with nothing requested; an accessible switch; on requests one screen lock and saves through the settings layer, keeping other settings; rapid taps never hold two locks; Space and Enter toggle it with focus kept; hidden releases and visible reacquires, three times, never two at once; a reload with it saved requests it again; off releases it and returning requests nothing.
  - Unsupported API, refused request, and failed release each give the right Settings state and status, with nothing thrown.
  - Help explains Tell the Kids, Keep the screen on, offline use, updates, and zone names.
  - Settings, the unsupported state, and Help with every entry open: no overflow, clipping, overlap, covered or small targets at 390 × 844 and 768 × 1024, and only palette colours in both themes.
  - Network audit (only the app, the pinned engine, and the forecast stand-in) and zero console errors or unhandled rejections.
- **Offline (12 checks).** With the server stopped and DNS blocked: every response comes from the service worker; the sky list, darkness window, and facts work; the saved wake-lock preference holds a lock; night mode applies before use; returning to the app makes no update check and shows no banner; weather is labelled saved or unavailable, never live; Help opens; layouts and palettes pass; zero console errors.
- **Upgrade from the real P6 build (8 checks).** `git archive` of the P6 commit is served first, with a location, settings (night mode, a Bortle class, the wake-lock preference), a weather record, and fact history saved. The P7 build then replaces it: v8 activates, the v7 cache is deleted, and every P7 file is cached. Location, settings, the weather record, and fact history are byte-for-byte unchanged. Night mode and the Bortle class apply; the first P7 page shows no false prompt; the saved wake-lock preference now holds a lock; Tell the Kids works; zero console errors.

  Under P6 code there is no update prompt, so the P6 → P7 change itself applies silently, as P6 did. The first prompt can appear for the release after P7.
- **Update lifecycle (32 checks).** Four later versions of the working tree are made (v9, v10, v11 with a file missing, v12), each with both version constants changed and its own file times, as a deployment would have.
  - Returning within the hour makes no check; returning two hours later makes one.
  - When the prompt appears, the new version's cache is already complete, and activation then deletes the old cache. The prompt (“Update available”, Reload, Later) is a polite live region; nothing reloads by itself; the page still runs the old code until **Reload**.
  - No duplicate prompt after more time and another check. The prompt shows above home, Settings, and details, passes layout at both viewports and both palettes, and sits just before the view's first control in keyboard order, with visible focus.
  - Reload opens the new version with no prompt. Location, settings, weather cache, fact history, and session are byte-for-byte unchanged, and the wake-lock preference applies again.
  - Later hides the prompt without reloading, and the next launch opens the new version.
  - A version with a missing file fails to install: no prompt, no reload, the current version stays in charge with its complete cache, and the app keeps working. The fixed version then prompts, and its activation deletes every older cache, including the empty cache the failed install left.
  - An unreachable server during the check shows no prompt. Offline relaunch after the updates runs the latest version from its cache, with user data intact and zero console errors.

- **P0–P6 regressions (595 checks, all passing).** The earlier harnesses are re-run as P7 copies with these changes, each counted exactly by the script that makes the copies:
  - service-worker cache v8, and in the shell-file lists `js/astro-diagnostics.js` replaced by the four P7 modules;
  - in the P2 harness, the checks that expected the development diagnostic now expect it to be absent: `?astroDebug=1` shows the normal home, and the module is never requested. Checks that only read the panel's text (the saved location not shown, fixture zones used, values to 4 dp) had nothing left to read and were removed. The astronomy checks are unchanged: Chrome and Node give the same results for the three fixed sites, online and offline; the saved location becomes an observer; and the Sun is rejected.

  The P6 upgrade check still starts from P5 (v6), now upgrading to v8. The P2 Stellarium fixtures and the P5 fixed-object reference fixtures run unchanged in the Node suite, with their values and tolerances as committed.
- **Visual audit.** Full-page screenshots of home, Settings, Help, pointing, and details in both themes at 390 and 768 pixels wide, before and after the changes. Fixed in P7: “GMT+0” labels, “AZ” wrapping away from its value and a line starting with “·” in Alignment Target rows, a gap above and a divider below the last row of About it, and Help's “center” spelling (now “centre”, as elsewhere). Reduced motion was already respected: the only transition, the switch's, runs only when the user has no reduced-motion preference.

**Chrome behaviour observed while testing.**

- Chrome switches the page's controller when the new worker starts activating, after its install (and so its cache) is complete, and just before its activate handler deletes the old cache.
- A failed install leaves an empty cache under the new name. It is not deleted from inside the worker, because the worker cannot safely tell it from an install still in progress. The next successful activation deletes it.
- Chrome may skip an update check made soon after its previous one, and also checks on its own when a tab is used again. The tests assert what the app does, not when Chrome checks.
- Python's `http.server` answers conditional requests by Last-Modified to the second, so the test versions are given distinct file times.

### P7 manual checks on the phone

- After the deploy following P7, the **Update available** banner appears; **Reload** opens the new version with location, settings, saved forecast, and preferences kept. (The P6 → P7 change itself applies without a prompt.)
- Turn on **Keep the screen on** and check that the screen stays on; turn it off and check the status line. Switch to another app and back, and check that it applies again.
- Check home, the sky list, details, Bortle controls, the Moon warning, pointing, and facts in both themes.
- In airplane mode after one online load: app shell, sky calculations, catalog, facts, saved location and settings, and Help work; weather shows its saved age or unavailable.
- Check key screens outdoors at the telescope for readability, reachable controls, and no clipping.

## 14. P8 tests: the Sky Map

### P8 unit tests (Node)

The files are listed in §8. The suite runs 525 tests, all passing. 102 of them are new in P8:

| File | Tests |
|---|---|
| `sky-projection.test.mjs` | 8 |
| `sky-map-data.test.mjs` | 17 |
| `sky-map.test.mjs` | 63, including the 37 Stellarium comparisons |
| `sky-map-export.test.mjs` | 14 |

- **Projection oracle.** The oracle shares no formula with `projectHorizontal`. It builds the East-North-Up unit vector, takes the zenith distance from `acos(up)`, and takes the chart direction from the normalised horizontal part, with the chart's +x as West and +y as South.
- **Stellarium reference** (`stellarium-skymap-reference.json`). It was generated from Stellarium 26.3's own output by the script `eots-p8.ssc`, kept beside the P5 script in Stellarium's scripts folder, and converted by a program.
  - **Settings.** The same as P2 and P5: `setObserverLocation`, `setDate(…, "utc")`, time rate 0, refraction on at 1013 mbar and 15 °C.
  - **Identity.** Each star is looked up in Stellarium by name or `HIP n`, and Stellarium's reply confirms the same Hipparcos number.
  - **Coverage.** 13 named and 24 background stars, magnitudes −1.44 to 6.65, all directions, at Greenwich (2026-12-22 21:00Z) and Sydney (2026-12-05 11:30Z).
  - **Tolerance: 0.5° on each axis.** That is the P2/P5 gate, and less than 2.5 of 1000 chart units. Any wrong star, day, hour, or sign error moves a star by degrees. The largest measured difference is 0.017°; proper motion accounts for at most 0.03°.
  - **P2 and P5 references.** Their values and tolerances are unchanged.
- **Harness changes** (documented, each limited to P8 facts):
  - `app-update.test.mjs`: v8 → v9 in the cache-name and file-list checks.
    - The required files gain the two sky data files.
    - The activation test now expects v6, v7, and v8 deleted.
    - The banner test is no longer tied to one version number: it uses `${APP_VERSION}-next`.
  - `facts.test.mjs`: `eots-shell-v9`.
  - `weather.test.mjs`: the fetch allowlist adds `js/sky-map-data.js`.
    - The test also checks that its only addresses are the two relative data files, with no `https`.
    - The five Sky Map modules are added to the modules that must never load weather.

### P8 browser checks (Chrome, static server)

These run in Chrome 159 against a real static server and the real service worker, with the Open-Meteo stand-in and a fixed clock. Downloads are captured with `Browser.setDownloadBehavior` (`allowAndName`), and the names the app chose are read from Chrome's download events. 78 checks pass.

- **Online (48).**
  - **First install.** `eots-shell-v9` holds every listed file, including all seven P8 files, and nothing from `tools/`.
  - **Route.** The home button opens `#skymap`, with its title and focus on its heading, and the one time panel moves into the view.
  - **Correct chart.** The chart matches positions calculated independently in the page: every star dot, the Moon, and every planet.
    - Checked at 21:00Z, at +60 min, and after a burst of 12 slider moves. The burst is drawn once, for the last instant only.
    - Also checked after a time is chosen on Home, after **Now**, and after browser back and forward.
  - **Label and accessibility.** The date and time label is in the observing zone. The chart is an accessible image with a title and description and takes no focus. The text list and figure names are present. N/E/S/W appear, with East on the left. The legend and the Bortle-off note are shown. The credits link to HYG, Stellarium, and CC BY-SA.
  - **Performance.** A scrub frame (slider input → frame → paint), measured over 30 steps in the same run on Home and on the Sky Map.
    - **Gates.** The Sky Map median must be at most 1.5× Home's, at 1× and 4× CPU, and under 100 ms unthrottled.
    - **Final runs.** Sky Map medians of 29–53 ms unthrottled and 161–165 ms at 4×. Ratios to Home were 1.07–1.43.
    - **Per stage at 4×.** The P3/P5 snapshot takes 118 ms. The Sky Map's own work is about 60 ms: stars 27 ms, model and SVG 5 ms, DOM 27 ms.
    - **Why the gate is relative.** An earlier absolute gate (400 ms at 4×) failed once at 421 ms under machine load. Home, as in P7, measured 267 ms at 4× in the same conditions.
  - **PNG.** The status names the file. A real PNG is saved as `…_2026-12-22_2100.png`, with the IHDR chunk, 1600 × 2368, and 638 colours (not blank).
  - **SVG.** DOMParser reads it without error at 1000 × 1480. It holds the title, time and zone, key, note, and the three attribution lines, and has no external content, coordinates, or Sun.
  - **No side effects.** Over two separate windows of Sky Map use, the Sky Map makes no forecast request and writes nothing to storage.
  - **Location change.** A new location typed in Settings gives the chart for the new observer.
  - **Zone-only change.** It gives identical dots, a new label, and a `_2026-12-23_0800` file name.
  - **Keyboard.** A tab order of 6 to 14 stops, none inside the chart, each with a visible ring.
  - **Themes.** In dark and in red night mode (switched with the real toggle), every chart and key colour is a theme colour. The night picture differs from the dark one. Layout and palette pass at 390 × 844 and 768 × 1024.
  - **Bortle 9.** Fainter stars are faded, not removed. The Moon and planets are all drawn, and the key says “an estimate”.
  - **Network audit.** Only the app, the pinned engine, and the forecast stand-in. Zero console errors.
- **Offline (10).**
  - With the server stopped and DNS blocked, every response, including both data files, comes from the service worker.
  - The same chart is drawn, in night colours.
  - PNG and SVG save.
  - Layouts and palettes pass, with zero errors.
- **Failures (14), each simulated on its own:**
  - **Star data missing or damaged:** a plain message, no chart, saving disabled.
  - **Lines missing (404):** stars drawn, no lines, a note.
  - **Catalog missing:** stars and planets drawn, a note.
  - **PNG cannot be made:** an honest message suggesting SVG, nothing downloaded, and SVG still works.
  - **No `download` support:** both buttons disabled, a screenshot suggested.
  - **No zone:** saving disabled with the reason.
  - **No location:** a prompt, with no chart, key, list, saving, or time panel.
  - Layout and palette pass; no unexpected errors.
- **Upgrade from the real P7 build (6).** `git archive` of `53df7e1` (v8) is served with saved data, then replaced by P8.
  - v9 activates, v8 is deleted, and every file is cached.
  - Location, settings, the weather record, and fact history are byte-for-byte unchanged.
  - There is no false prompt.
  - The Sky Map works at once, with night mode and the saved Bortle class.
- **P7 checks (92) and P0–P6 regressions (595), all passing.**
  - The earlier harnesses run as P8 copies. Only the cache name changes (v9), and the P2 copy's exact shell count gains the seven P8 files. Every change is counted exactly by the script that makes the copies; no check was removed or relaxed.
  - The P7 update lifecycle now runs v9 → v10 → v11 → a broken v12 → a fixed v13.

**Chrome behaviour seen while testing.**

- With `Browser.setDownloadBehavior` set to `allow`, a second download with the same name overwrites the first. The harness therefore uses `allowAndName`.
- Chrome's component updater can drop its own `.crx` file into the download folder. That is not a page request.

### P8 manual checks on the phone (Android)

The owner completes these; they are not claimed as passed by the automated runs.

1. After the update deploys, install or open the new version. The P7 update experience works, and the Sky Map action is present.
2. Open the Sky Map at the saved observing location. The N/E/S/W orientation makes sense.
3. The current and selected times are labelled in the observing time zone.
4. Scrub the time slider. Stars, constellations, the Moon, planets, and deep-sky objects move consistently without visible lag.
5. Check constellation lines, object markers, names, the legend, and the Bortle display in both themes.
6. In red night mode outdoors, dim the phone. The chart stays readable, with no bright or white flashes.
7. Save both SVG and PNG. Open or share the files from Android. Both images are valid and legible and include the date and time and the attribution.
8. Load the app once online, then turn on airplane mode and reopen the Sky Map. The chart and all bundled data work offline.
9. Change the observing location: the chart updates to the new sky. Change only the time zone: positions do not change for the same instant.
10. At the telescope, compare a few obvious star, constellation, and planet directions with the real sky. This is a practical orientation check, not a replacement for the independent numerical astronomy fixtures.
