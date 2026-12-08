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
