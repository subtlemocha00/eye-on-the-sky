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

For the same observer and same JavaScript `Date` instant, compute the reference and target horizontal coordinates with the verified position routines above. Then compute the shortest signed azimuth difference and the altitude difference:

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

The user must explicitly confirm that the telescope is centered on the reference object. The app cannot detect this. The reference object must be above the horizon at the selected instant. If the time scrubber changes, recompute both the reference and target at that same instant; label future-time results as planning values. A location change invalidates the reference. A full application reload clears the transient active reference.

Add tests for azimuth wraparound (for example, 358° to 4° gives +6°, not −354°), negative movement, exact/no movement, altitude up/down, an unavailable/below-horizon reference, and recalculation when the selected instant changes.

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

## 10. Angular separation for Moon interference

Compute angular separation directly from equatorial coordinates of date:

\[
\cos\theta = \sin\delta_1\sin\delta_2 + \cos\delta_1\cos\delta_2\cos(\alpha_1-\alpha_2)
\]

Convert right ascension from sidereal hours to degrees by multiplying by 15. Convert all angles to radians before evaluating the formula. Clamp the computed cosine to `[-1, 1]` to protect against floating-point rounding, then convert `acos` back to degrees.

For a fixed catalog target, calculate its current equatorial coordinates using the verified sequential star-slot pattern. Compare against the Moon's equatorial coordinates at the same selected instant.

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
