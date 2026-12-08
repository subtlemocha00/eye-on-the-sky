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
| `storage.test.mjs`, `settings.test.mjs`, `location.test.mjs`, `time-zone.test.mjs`, `theme-boot.test.mjs` | P1: guarded storage, settings and location records, validation, time-zone rules, and DST display formatting. |
| `astro-core.test.mjs` | Observer construction and rejection, the documented `Equator`/`Horizon` arguments, the azimuth convention, normalization, illumination, and Sun exclusion. |
| `astro-events.test.mjs` | Rise/set found and not-found cases, culmination by hour angle, the 10-minute sampling fallback, and no culmination time when a body stays below the horizon. |
| `twilight.test.mjs` | The −6°, −12° and −18° thresholds, dusk/dawn direction and order, high-latitude missing crossings, the Southern Hemisphere, and the Sun used only in `js/twilight.js`. |
| `astro-time.test.mjs` | Exact-instant invariance, including across machine time zones, and display in the observing zone across the Toronto, London and Sydney DST changes and a local/UTC date boundary. |
| `astro-diagnostics.test.mjs` | The diagnostic shows only with `?astroDebug=1` on a localhost origin. |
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

