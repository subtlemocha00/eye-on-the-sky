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
- Verify reference and target are evaluated at the same observer and selected instant.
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

The exact weather-verdict thresholds must be approved and recorded before P4. Avoid tests that rely on live weather being a particular value.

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
