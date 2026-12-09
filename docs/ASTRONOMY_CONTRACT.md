# Astronomy Engine Contract

This document defines the astronomical calculation conventions that implementation and tests must preserve. The official API reference is authoritative if a signature changes; stop and report discrepancies rather than silently adapting code.

## 1. Dependency and browser loading

The current jsDelivr package listing surfaced during project preparation is `astronomy-engine@2.1.19`:

```text
https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js
```

Pin the exact version. Do not use `@latest`.

P0 must verify all of the following in a real browser:

1. The pinned URL returns a successful JavaScript response.
2. The script executes in the intended non-module browser loading mode.
3. The expected `Astronomy` API is available to application code.
4. Required methods and enum values exist (`Observer`, `Equator`, `Horizon`, `Illumination`, `SearchRiseSet`, `SearchAltitude`, `SearchHourAngle`, `DefineStar`, and `Body`).
5. The script can be cached and used offline after the first successful load.

Do not assume that a package file necessarily exposes the expected browser global. If the global or a required API is absent, stop and report the exact result before choosing another file or version.

## 2. Observer

The current JavaScript API exposes an `Observer` class. Use its constructor, not the `MakeObserver` function named in the earlier handoff:

```js
const observer = new Astronomy.Observer(lat, lon, elevationMeters);
```

Latitude is degrees north (negative south), longitude is degrees east of Greenwich (negative west), and elevation is metres above mean sea level. Use 0 metres when elevation is unknown.

## 3. Solar-system body altitude and azimuth

Use the body's equatorial coordinates of date, then convert them to the local horizon coordinates:

```js
const eq = Astronomy.Equator(body, date, observer, true, true);
const hor = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');

// hor.azimuth: degrees clockwise from North
// hor.altitude: degrees above (positive) or below (negative) the horizon
```

- `ofdate` must be `true` so the coordinates are compatible with the subsequent horizon conversion.
- `aberration` must be `true` for the apparent position used by the app.
- The refraction argument is the string `'normal'`, not a boolean.
- Pass the JavaScript `Date` object directly. Do not manually convert a local JavaScript `Date` to UTC before calling Astronomy Engine. A `Date` represents an instant; display formatting is a separate concern.

## 4. Azimuth convention — mandatory

Astronomy Engine's `Horizon` result uses navigational azimuth:

- 0° = North
- 90° = East
- 180° = South
- 270° = West

Angles increase clockwise from North. This is the convention used by all pointing text, alignment targets, and tests. Do not substitute a south-origin or west-positive convention from another astronomy package.

Plain-language rendering:

- For azimuth 0° through 180°: “turn X° East”.
- For azimuth greater than 180° and less than 360°: “turn (360 − X)° West”.
- Always retain the raw azimuth as `AZ 000°` through `AZ 359°` (with suitable rounding).
- Render altitude as degrees above the horizon, rounded to a whole degree in the plain-language instruction.

## 5. Relative pointing from a celestial-object reference

The application supports relative pointing for a level alt-azimuth Dobsonian when the user has physically centered and confirmed a known celestial object as the current reference.

The reference is a **fixed mechanical direction**, not a live ephemeris position. When the user confirms that the telescope is centered on the reference object, the app computes that object's horizontal coordinates for the observer at the exact confirmation instant (the actual current time, never a scrubbed future time) and stores those two numbers as `referenceAz` and `referenceAlt`. That is where the telescope physically points, and it keeps pointing there until the user moves it. The stored numbers are therefore never recalculated as the reference object drifts across the sky; only a new explicit confirmation replaces them.

For each target, compute its horizontal coordinates for the same observer at the **selected instant** with the verified position routines above. Then compute the shortest signed azimuth difference and the altitude difference from the stored reference direction:

```js
const deltaAz = ((targetAz - referenceAz + 540) % 360) - 180;
const deltaAlt = targetAlt - referenceAlt;
```

Interpretation:

- `deltaAz > 0`: rotate the base toward increasing azimuth (East).
- `deltaAz < 0`: rotate the base toward decreasing azimuth (West).
- `deltaAlt > 0`: raise the tube.
- `deltaAlt < 0`: lower the tube.

`deltaAz` is a wrapped coordinate difference in the mount's azimuth axis, not a great-circle separation or a bearing measured from the reference object's position. `deltaAlt` is the separate altitude-axis movement. Do not use the Moon-interference angular-separation function as a substitute for these mount-axis differences.

The user must explicitly confirm that the telescope is centered on the reference object. The app cannot detect this. The reference object must be above the horizon at the confirmation instant; an object below the horizon then cannot be confirmed. If the time scrubber changes, only the target is recalculated at the new selected instant; the stored reference direction stays exactly as captured. Future-time results are labelled as planned movements from that captured direction. A location change invalidates the reference. A full application reload clears the transient active reference.

Tie convention: an exact half turn (a 180° difference) evaluates to `−180`, so it is reported as toward West; the plain-language instruction says a half turn works either way round. Any difference short of 180° keeps its sign.

Add tests for azimuth wraparound (for example, 358° to 4° gives +6°, not −354°; 350° to 10° gives +20°; 10° to 350° gives −20°), negative movement, exact/no movement, the 180° tie, altitude up/down, a below-horizon object at confirmation, and scrubbing that changes the target while leaving the stored reference unchanged.

## 5. Magnitude and Moon illumination

Use:

```js
const info = Astronomy.Illumination(body, date);
// info.mag             apparent visual magnitude; lower is brighter
// info.phase_fraction  illuminated fraction from 0 to 1
```

`Illumination` is documented for bodies other than Earth. The documentation says the Sun's phase value is set to zero, with no physical meaning; it does **not** support the earlier handoff claim that the function necessarily throws for the Sun. The app does not need to call it for the Sun. The Sun is excluded by application logic from all target, detail, pointing, and fact flows.

Use `phase_fraction` for the Moon illumination percentage. Treat the API value as a fraction (multiply by 100 for display).

## 6. Rise and set

Use:

```js
const rise = Astronomy.SearchRiseSet(body, observer, +1, startDate, 1);
const set  = Astronomy.SearchRiseSet(body, observer, -1, startDate, 1);
```

The function can return `null` when no event is found within the search interval. Null-guard every call and never format a null result as a date.

Use explanatory output that matches what was actually searched. Prefer “No rise found in this 24-hour search” or a similarly truthful phrase when a search-window result alone cannot distinguish a circumpolar object from one that will not rise in that interval. The UI may use “always above the horizon” only when that state has been explicitly established.

## 7. Twilight and darkness

Use the Sun only for twilight/darkness calculations:

```js
// Astronomical dusk: descending through -18 degrees.
const astronomicalDusk = Astronomy.SearchAltitude(
  Astronomy.Body.Sun, observer, -1, startDate, 1, -18
);

// Astronomical dawn: ascending through -18 degrees.
const astronomicalDawn = Astronomy.SearchAltitude(
  Astronomy.Body.Sun, observer, +1, startDate, 1, -18
);
```

Also calculate civil twilight at −6° and nautical twilight at −12° using the same function and appropriate directions. Null-guard all twilight searches for high-latitude cases where a requested crossing does not occur in the search interval.

Astronomy Engine documents twilight altitude searches as uncorrected for refraction by convention. Do not apply a separate refraction adjustment to the −6°, −12°, or −18° crossing values.

The headline darkness interval is astronomical dusk to astronomical dawn (Sun below −18°). Civil and nautical twilight are secondary explanatory information.

## 8. Culmination / best time tonight

Preferred calculation:

```js
const event = Astronomy.SearchHourAngle(body, observer, 0, startDate, +1);
```

Hour angle 0 corresponds to culmination. Verify the returned event shape against the pinned version before relying on particular properties.

If the signature or return shape differs from the verified version, use the robust fallback: sample object altitude at 10-minute intervals across the relevant observing window and choose the maximum. Never fabricate a culmination time when the object is below the horizon throughout the interval.

## 9. Stars and fixed deep-sky objects — eight-slot constraint

`Astronomy.DefineStar` provides only eight reusable user-defined slots: `Star1` through `Star8`.

**Critical rule:** define one fixed object, immediately calculate its coordinates, then reuse the slot for the next object. Do not define all stars/DSOs first and calculate them afterward; redefinition overwrites the previous slot and can produce plausible-looking but incorrect coordinates.

Correct pattern:

```js
const results = [];
for (const item of fixedObjectCatalog) {
  Astronomy.DefineStar(
    Astronomy.Body.Star1,
    item.raHours,
    item.decDeg,
    item.distanceLightYears ?? 1000
  );

  const eq = Astronomy.Equator(
    Astronomy.Body.Star1,
    date,
    observer,
    true,
    true
  );
  const hor = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');

  results.push({ ...item, azimuth: hor.azimuth, altitude: hor.altitude });
}
```

- Fixed-object coordinates in `catalog.json` are J2000 right ascension in hours and declination in degrees.
- `DefineStar` distance is expressed in light-years. If a reliable distance is unavailable for a distant object, a large value such as 1000 light-years is an acceptable approximation for the tiny parallax term.
- The eight slots are reusable scratch slots, not a catalog capacity limit. The catalog may contain more than eight objects as long as define-and-compute happens sequentially.
- Add a regression test that would fail if more than one object's definition were overwritten before its coordinates were computed.
- As built (P5), see §16:
  - Everything dependent on the slot for one object is calculated before the next object is defined: the position (`Equator(..., true, true)` and `Horizon(..., 'normal')`), the rise and set (`SearchRiseSet`), and the culmination (`SearchHourAngle` plus altitude samples).
  - Only `Star1` is used.
  - The work is synchronous, so it cannot interleave with anything else.
  - Results are labelled with the catalog `id`, never the slot.

## 10. Angular separation for Moon interference

Compute angular separation directly from equatorial coordinates of date:

\[
\cos\theta = \sin\delta_1\sin\delta_2 + \cos\delta_1\cos\delta_2\cos(\alpha_1-\alpha_2)
\]

Convert right ascension from sidereal hours to degrees by multiplying by 15. Convert all angles to radians before evaluating the formula. Clamp the computed cosine to `[-1, 1]` to protect against floating-point rounding, then convert `acos` back to degrees.

For a fixed catalog target, calculate its current equatorial coordinates using the verified sequential star-slot pattern. Compare against the Moon's equatorial coordinates at the same selected instant.

As built (P5), `angularSeparation` in `js/moon-interference.js` implements this formula. Both positions are the topocentric equator-of-date values from §3 or §9 (`Equator(..., true, true)`) at the same selected instant for the same observer. The result is in [0°, 180°] and is rounded to 10⁻⁹ degrees (about 4 micro-arcseconds), so that an exact geometric 30° compares as 30 and not as 29.99999999999999. The trigger is strict and must meet all of these:

- illuminated fraction > 0.6;
- Moon altitude > 0°;
- target altitude > 0°;
- separation < 30°.

The Moon itself is never warned about.

## 11. Time handling

- Astronomy Engine accepts JavaScript `Date` values as flexible date/time inputs.
- Construct dates representing the intended instant. Do not manually shift a `Date` by a UTC offset before passing it to the library.
- Format all user-facing event times consistently in the observing location's time zone. Keep calculation and formatting separate.
- Test local-time display across both daylight-saving transitions and around midnight.
- A selected “Tonight at 10 PM” must be constructed as a local observing-time value, then passed as a normal `Date` instant.

## 12. Validation requirements

- Compare Moon, Jupiter, and Saturn altitude/azimuth against Stellarium for fixed test instants and locations; target tolerance is 0.5°.
- Assert the azimuth convention with simple cardinal reference cases and at least one known astronomical target.
- Test a Southern Hemisphere observer.
- Test a DST spring-forward and fall-back date.
- Test null rise/set and twilight returns.
- Test star and DSO positions using more than eight fixed catalog objects to prove slots are reused correctly.
- Test that the Sun is used for twilight only and never appears in any observable-object result.

## 13. Official references

- [Astronomy Engine JavaScript API reference](https://github.com/cosinekitty/astronomy/blob/master/source/js/README.md)
- [Astronomy Engine TypeScript declarations](https://github.com/cosinekitty/astronomy/blob/master/source/js/astronomy.d.ts)
- [Pinned browser file directory](https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/)

## 14. Implementation (P2): modules and result shapes

The calculation core is plain ES modules with no DOM, storage, geolocation, or time-zone access. Callers pass the observer and an exact `Date` instant. The engine is the pinned global `Astronomy` loaded by `index.html`; Node tests load the same file (same URL and integrity hash) through `tests/astronomy-engine.mjs`.

| Module | Responsibility |
|---|---|
| `js/astro-core.js` | Engine access, observer construction and validation, the observable-body list, positions, illumination, azimuth normalization. |
| `js/astro-events.js` | Rise/set searches, culmination with the 10-minute sampling fallback, and the shared event-result shape. |
| `js/twilight.js` | Civil, nautical, and astronomical dusk/dawn and the darkness window. The only module that uses the Sun. |

### Errors

- Invalid inputs are caller errors and throw: `TypeError` for a body that is not observable (including `Sun`), an invalid `Date`, or an observer not made by `createObserver`; `RangeError` for an invalid location or observing window.
- `AstronomyError` is thrown when the engine is not loaded, when it rejects a call (it throws plain strings, which are wrapped), or when it returns a non-finite or out-of-range value.
- A search that finds nothing is not an error: it returns an explicit not-found result.

### Public functions

| Function | Input | Output |
|---|---|---|
| `OBSERVABLE_BODIES` | — | Frozen list: `Moon`, `Mercury`, `Venus`, `Mars`, `Jupiter`, `Saturn`, `Uranus`, `Neptune`. Never `Sun` or `Earth`. |
| `createObserver(location)` | `{ latitude, longitude, elevationMeters? }`, for example a loaded `eots.location.v1` record. Ranges as in `DATA_SCHEMAS.md` §5.1; a missing elevation means unknown and uses 0 m. | `new Astronomy.Observer(latitude, longitude, elevationMeters)` |
| `observerInputError(location)` | as above | Message string, or `null` when valid. |
| `normalizeAzimuth(degrees)` | finite number | Degrees in `[0, 360)`; values already in range are returned unchanged. |
| `bodyPosition(body, date, observer)` | observable body, instant, observer | `{ body, date, raHours, decDeg, azimuth, altitude }`. RA/Dec are of date (`Equator(body, date, observer, true, true)`); azimuth is navigational (§4) in `[0, 360)`; altitude is from `Horizon(..., 'normal')` and includes refraction. |
| `observableBodyPositions(date, observer)` | instant, observer | `bodyPosition` for every entry of `OBSERVABLE_BODIES`, in order. |
| `bodyIllumination(body, date)` | observable body, instant | `{ body, date, magnitude, phaseFraction }`: `Illumination(body, date).mag` (lower is brighter) and `.phase_fraction` kept as a fraction from 0 to 1. Never called for the Sun. |
| `searchRiseSet(body, observer, start)` | observable body, observer, instant | `{ body, rise, set }`, each an event result from `SearchRiseSet(body, observer, ±1, start, 1)`. |
| `findCulmination(body, observer, windowStart, windowEnd)` | observable body, observer, window of at most 48 hours | `{ body, windowStart, windowEnd, status, method, date, azimuth, altitude }`, explained below. |
| `sampleHighestPosition(body, observer, windowStart, windowEnd)` | as above | `{ date, azimuth, altitude }`: the highest of the samples at the start, every 10 minutes, and the end. On a tie the earliest sample wins. |
| `searchTwilight(observer, start)` | observer, instant | `{ civil, nautical, astronomical, darkness }`, explained below. |
| `TWILIGHT_ALTITUDES` | — | Frozen `{ civil: -6, nautical: -12, astronomical: -18 }`. |

Every `Date` in a result is a new copy; no input `Date` is returned or shifted.

**Event result.** Each search returns `{ found, date, searchStart, searchEnd }`. When nothing is found, `found` is `false` and `date` is `null`. The search window is always given, so the display can say truthfully what was searched, for example “No rise found in this 24-hour search”. A missing rise or set does not by itself establish that a body is circumpolar or never rises.

**Culmination.** `findCulmination` first calls `SearchHourAngle(body, observer, 0, windowStart, +1)`.

- If that event is inside the window and the body is above the horizon, the result is `status: 'found'` with `method: 'hour-angle'`.
- Otherwise the 10-minute samples are used: the function is unavailable, it throws, it returns an unusable event, or the event is outside the window.
- If the highest sample is above the horizon, the result is `status: 'found'` with `method: 'sampled'`. If not, it is `status: 'below-horizon'`, and `date`, `azimuth` and `altitude` are all `null`, so no culmination time is made up.

**Twilight.** For each level:

- Dusk is the first time within 24 hours after `start` that the Sun sinks through the level: `SearchAltitude(Sun, observer, -1, start, 1, level)`.
- Dawn is the first time it rises back through the level within 24 hours after that dusk: direction `+1`. When no dusk was found, the dawn search starts from `start` instead.
- `darkness` is `{ found, start, end }`, running from astronomical dusk to astronomical dawn. It is found only when both events are.
- No refraction correction is applied to the twilight altitudes.

### Development diagnostic (removed in P7)

P2 shipped `js/astro-diagnostics.js`, a local-only page (`?astroDebug=1` on `localhost`) that showed raw values for three fixed public sites: Greenwich 2026-12-22T21:00Z, Sydney Observatory 2026-12-30T18:00Z, and Tromsø 2026-06-21T12:00Z. P7 removed the file, its import, and its precache entry; no calculation used it. The browser regression still checks that Chrome and Node give the same results for those three sites, and `tests/astro-diagnostics.test.mjs` now checks that the diagnostic stays removed.

## 15. Implementation (P3): sky list, selected instant, and pointing

P3 adds pure modules on top of the P2 core. None of them calculates positions itself; every position, magnitude, and event comes from §14.

| Module | Responsibility |
|---|---|
| `js/time-selection.js` | The selected instant: a captured current instant plus an offset of 0 to 12 hours, and “Tonight at 10 PM”. |
| `js/sky.js` | The sky-list snapshot for one observer, selected instant, and 12-hour range; sorting and grouping. |
| `js/pointing.js` | `deltaAz`/`deltaAlt`, True North and object-reference wording, display rounding, and the copied text. |
| `js/pointing-reference.js` | The transient in-memory reference store and confirmation-time capture. |

### Selected instant

- A selection is `{ baseMs, offsetMs }`: `baseMs` is the captured current instant (an epoch-millisecond count from a `Date`, never parsed from a local-time string) and `offsetMs` is from 0 to 12 hours. The range is `[baseMs, baseMs + 12 h]`; the slider moves in 5-minute steps.
- “Now” has `offsetMs = 0` and follows the clock. A planned selection keeps its exact instant as the clock moves; when that instant arrives it becomes “Now”.
- “Tonight at 10 PM” is 22:00 on the observing zone's current calendar date, built with `instantAtZonedTime` from the zone's own offsets (`js/time-zone.js`). It is selected only when it lies inside the current range. Otherwise the selection is unchanged and a visible message explains why: before 10 AM local time it is more than 12 hours away; from 10 PM to midnight it has passed; without an observing time zone, or on a day whose clocks skip 22:00, there is no such time. The range is never moved and a past instant is never selected.
- `instantAtZonedTime` returns `null` for a wall time that a daylight-saving change skips, and the earlier instant for a repeated one.

### Sky snapshot

`skySnapshot({ observer, selected, rangeStart, rangeEnd })` returns one entry per `OBSERVABLE_BODIES` body, never the Sun:

`{ id, body, name, type, azimuth, altitude, magnitude, state, rise, set, best }`

- `azimuth`/`altitude`: `bodyPosition` at the selected instant. `magnitude`: `bodyIllumination(...).magnitude`, or `null` if it cannot be calculated.
- `rise`/`set`: `searchRiseSet` from the selected instant (24-hour search), or `null` if the search fails.
- `best`: `findCulmination` over the 12-hour range. The window is the range, not the selected instant, so it does not move while scrubbing.
- `state`: `'up'` when the altitude is above 0°; `'rising'` when below it and the next rise falls inside the range; otherwise `'down'`.

Sorting (`sortSkyEntries`) applies to the objects that are up. `altitude` (Highest, the default) puts the highest first; `magnitude` (Brightest) the lowest magnitude first; `best` (Best time) the earliest highest point first. Missing values sort last and ties keep the `OBSERVABLE_BODIES` order. Objects rising later are listed in rising order.

### Pointing

- `azimuthDelta(referenceAz, targetAz)` and `altitudeDelta(referenceAlt, targetAlt)` implement §5 exactly and reject out-of-range input.
- `pointingGuidance({ reference, target })` returns `no-reference`, `below-horizon` (target at or below 0°), or the directions. True North mode gives `azimuthTurn = azimuthDelta(0, targetAz)` (positive East, negative West) and the target altitude. Object mode gives `deltaAz` and `deltaAlt` from the stored reference numbers, used unchanged.
- Rounding is display-only. Sentences use whole degrees; values use one decimal place, a true minus sign, and never `−0.0` or `360.0`. The underlying numbers keep full precision.

### Reference state

See `DATA_SCHEMAS.md` §4. `captureObjectReference(body, observer, now)` calls `bodyPosition(body, now, observer)` at the actual confirmation instant and rejects an object at or below the horizon.

## 16. Implementation (P5): fixed objects, Moon interference, and Alignment Targets

| Module | Responsibility |
|---|---|
| `js/catalog.js` | Validates and loads `catalog.json` (`DATA_SCHEMAS.md` §3). Only its frozen copies are accepted as catalog objects. |
| `js/fixed-objects.js` | Positions, rise and set, and culmination for catalog objects through the single slot `Star1` (§9). |
| `js/moon-interference.js` | `angularSeparation`, the strict trigger (§10), and the stable reordering of washed-out deep-sky objects. |
| `js/bortle.js` | The Bortle limits and the pure filter (`PROJECT_SPEC.md` §4.10). |

### Fixed objects

- `fixedObjectPosition(object, date, observer)` returns `{ id, date, raHours, decDeg, azimuth, altitude }`. It uses the same calculation and conventions as `bodyPosition`: the J2000 catalog coordinates are given to `DefineStar`, then `Equator(Star1, date, observer, true, true)` and `Horizon(..., 'normal')`. The distance is the catalog's `distanceLightYears`, or 1000 ly when it is null; the 1000 ly figure is a calculation input only.
- `fixedObjectSky(object, { observer, selected, rangeStart, rangeEnd })` returns `{ id, position, rise, set, best }`. All of it is calculated while the slot holds this object:
  - `rise` and `set` use the same 24-hour `EventResult` shape as `searchRiseSet`.
  - `best` uses the same rule as `findCulmination` (`culminationWithin` in `js/astro-events.js`), with the same result shape plus `id`.
  - A value the engine cannot calculate is `null`; it is never invented.
  - `best` depends only on the object, the observer, and the range. The last result for each object is therefore kept, keyed by observer and range, and reused while only the selected time moves. A changed observer or range recalculates it, and callers receive copies.
- `fixedObjectsSky(objects, context)` is a plain sequential loop over `fixedObjectSky`.
- The P5 tests check these points:
  - The recorded engine calls for 20 objects show every `Equator`, `SearchRiseSet`, and `SearchHourAngle` call happening while its own object is in the slot.
  - Batch results equal per-object results for all 43 objects.
  - A deliberately wrong define-all-then-calculate order is detected.
  - 18 positions match Stellarium 26.3 within 0.5° on each axis (`tests/stellarium-fixed-reference.json`): 10 stars, 2 guide-star positions, and 6 deep-sky objects, at Greenwich and Sydney. The P2 file `tests/stellarium-reference.json` is unchanged.

### Sky snapshot (extends §15)

`skySnapshot({ observer, selected, rangeStart, rangeEnd, catalog = [] })` returns the `OBSERVABLE_BODIES` entries and then one entry per catalog object, in catalog order. Every entry now also has:

- `kind`: `'body'` or `'fixed'`;
- `raHours` and `decDeg`: equator of date at the selected instant;
- `order`: the tie-break for sorting;
- `moon`: `{ applies, separation, reason }`, from `moonInterference` against the Moon's entry at the same instant.

Body entries add `phaseFraction`. Fixed entries add:

- `body: null` and `object` (the validated catalog object);
- `catalogType` and a plain-language `type`;
- `magnitude` (the catalog `mag`), `constellation`, `note`, `anchorStar`, `nakedEye`, and `telescope`.

Without a catalog the snapshot is exactly the P3 one.

### Alignment Targets and references

- `referenceCandidates(observer, now, catalog)` (`js/pointing-view.js`) is evaluated at the **actual current instant**, never a planned time, because a reference can only be confirmed now. The eligibility, the low marker, the ranking, and the limit of 8 are given in `DATA_SCHEMAS.md` §4.
- `captureObjectReference(target, observer, now)` accepts an observable-body name or a validated catalog object. Anything else throws `TypeError`; this includes the Sun, a plain object that only looks like a catalog entry, and a star's name given as a string. The function returns `{ mode: 'object', id, kind, body, azimuth, altitude, capturedAtMs }`, captured at `now` with `bodyPosition` or `fixedObjectPosition`. It rejects a target at or below the horizon.

## 17. Implementation (P8): the Sky Map

| Module | Responsibility |
|---|---|
| `js/sky-projection.js` | The projection, the direction-letter positions, and dot sizes. Pure. |
| `js/sky-map-data.js` | Validates and loads `sky-stars.json` and `sky-constellations.json` (`DATA_SCHEMAS.md` §7). |
| `js/fixed-objects.js` | `skyMapStarPositions(stars, date, observer)`, added in P8. |
| `js/sky-map.js` | The chart model, label placement, and SVG. Pure: no DOM, storage, network, or astronomy. |
| `js/sky-map-export.js` | Saving SVG and PNG, with the browser parts passed in. |
| `js/sky-map-ui.js` | The view. It has no time of its own. |

### Positions

Every position comes from the existing exact-instant interfaces, for the saved observer and the one selected instant (§15):

- **Moon, planets, named stars, and deep-sky objects** are the entries of the P3/P5 sky snapshot (`skySnapshot`), already computed for the sky list. They come from `bodyPosition` and `fixedObjectSky`.
- **Background stars.** `skyMapStarPositions(stars, date, observer)` uses the single slot `Star1` with the same sequential rule as §9 and §16:
  1. For each validated star in turn, `DefineStar('Star1', raHours, decDeg, distanceLightYears ?? 1000)`.
  2. Then `Equator('Star1', date, observer, true, true)` and `Horizon(date, observer, ra, dec, 'normal')`.
  3. Then the next star is defined.

  It returns `{ hip, azimuth, altitude }` per star, never the slot name. It accepts only records validated by `sky-map-data.js`.
- **Positions are J2000, and proper motion is not applied.** The largest effect among the 555 stars is 0.027° by 2026 (α Centauri).
- **Named stars are drawn once.** A background star linked to a P5 named star (`catalogId`) is drawn once, at the snapshot's position for that catalog entry.
- **Caching.** The view caches the background-star positions for one observer and instant only. Any change recalculates them.

### Projection

The chart is zenith-centred azimuthal equidistant, with geometry `{ cx: 500, cy: 500, R: 440 }` in a 1000-unit square.

For navigational azimuth `az` (§4, clockwise from true North) and altitude `alt` in [0°, 90°]:

```
r = R · (90° − alt) / 90°
x = cx − r · sin(az)
y = cy − r · cos(az)        (SVG y grows downward)
```

- **Orientation.** North is at the top, South at the bottom, **East on the left**, and West on the right. The chart is the sky as seen looking up; this is the owner's decision for P8.
- **Altitudes.** The zenith is the centre and the horizon is the circle of radius R. The rule is applied in the model:
  - An object at altitude ≤ 0° is not drawn.
  - A non-finite value is never drawn.
  - `projectHorizontal` returns `null` for altitude < 0 or > 90.
- **Constellation segments.** A segment is drawn only when both of its stars have altitude > 0°.
- **Distortion.** Distances from the zenith are true; east–west distances stretch towards the horizon. The view and pictures say so.

### Sun

`OBSERVABLE_BODIES` excludes the Sun, so it never reaches the chart. Neither data file contains it: HYG's “Sol” has no Hipparcos number and is skipped.

### Tests

- **Projection.** The projection matches an independent vector oracle on a 5° grid.
- **Slot rule.** Recorded engine calls for 30 stars show the strict define → `Equator` → `Horizon` sequence.
- **Stellarium.** 37 star positions match Stellarium 26.3 within 0.5° on each axis (`tests/stellarium-skymap-reference.json`):
  - 13 named and 24 background stars;
  - at Greenwich and Sydney;
  - the largest difference is 0.017°.
- **Unchanged.** The P2 and P5 reference files are unchanged.
