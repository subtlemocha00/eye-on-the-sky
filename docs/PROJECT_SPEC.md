# Eye on the Sky — Product and Functional Specification

**Status:** V1 requirements baseline  
**Platform:** Mobile-first Progressive Web App  
**Primary equipment:** 6-inch / 150 mm Dobsonian telescope  
**Primary audience:** A family observing together, including children

## 1. Product purpose

Eye on the Sky is a simple, family-friendly companion for planning and carrying out backyard stargazing. It should help answer:

1. Is tonight a reasonable night to observe, and when will it be dark enough?
2. What worthwhile objects can we see from this location at this time?
3. Where should we point the telescope to find a selected object?
4. What is interesting about the object, in language suitable for children and adults?

The product is a guide and learning aid. It is not telescope-control software, a live compass, an AR sky map, or a replacement for safe observing practices.

## 2. Product principles

- **Clarity over density:** the default screen should make the next useful action obvious. Avoid displaying every available measurement at once.
- **Progressive disclosure:** show a small set of useful summary values first; put magnitudes, rise/set times, coordinates, and other detailed values in object details.
- **Family usability:** use clear labels and brief explanations. Provide an in-app glossary/help section under Settings.
- **Outdoor usability:** near-black default theme, optional deep-red night mode, high contrast, large values where they matter, and minimum 48 × 48 CSS-pixel touch targets.
- **Scientific correctness:** calculation conventions, source coordinates, time zones, and null cases must be explicit and tested.
- **Offline resilience:** astronomy and bundled content continue working when disconnected; weather visibly degrades to cached data or an unavailable state.

## 3. Non-negotiable architecture

- Vanilla HTML5, CSS3, and JavaScript.
- No framework, component library, CSS framework, bundler, transpiler, or build step.
- No runtime AI, LLM, inference, or generative service.
- No backend, serverless function, local server dependency, home-computer dependency, or account.
- Static deployment from the GitHub repository to Vercel, production branch `main`.
- Astronomy calculations run on the device using a pinned browser build of Astronomy Engine.
- Weather is fetched from Open-Meteo. No API key is expected for the planned personal V1 use.
- Use `localStorage` for versioned user settings, saved location, cached weather, and seen-fact IDs. Guard every storage read/write.

## 4. Primary user experience

### 4.1 Home / Tonight dashboard

The dashboard is the starting point and should remain visually quiet. It should prioritize:

1. **Darkness window:** astronomical dusk to astronomical dawn, presented as a clear local-time range.
2. **Observing outlook:** a short weather-based recommendation for the evening window, with an obvious stale/unavailable label when needed.
3. **Moon context:** current/selected-time illumination and a concise indication when moonlight may interfere with faint targets.
4. **A short list of worthwhile targets:** selected or ranked objects that are above the horizon or becoming available during the observing window.
5. **A direct path to “Tell the Kids.”**

Do not place every technical statistic on the dashboard. A user should not need to understand magnitude, right ascension, declination, or culmination to begin using the app.

As built in P6, a **Tell the Kids** card follows the sky list (§4.12). It is shown with or without a saved location.

As built in P8, the sky card ends with one secondary button, **See it as a sky map**, which opens the Sky Map view (§9). The chart itself is never on the dashboard.

### 4.2 Location and Settings

- The saved observing location is the default. Do not ask for GPS permission or reacquire location on every load.
- Provide a visible, user-initiated, one-shot GPS refresh using `navigator.geolocation.getCurrentPosition`. Never use `watchPosition`.
- Provide manual latitude and longitude entry so the app remains fully usable when location permission is denied.
- Provide optional elevation in metres, defaulting to 0 when unknown.
- Show the active coordinates and whether they came from saved, GPS, or manual entry. The stored record keeps the acquisition source (`gps` or `manual`); “saved” is shown when a stored location is restored at startup.
- Persist the location under `eots.location.v1`.
- Observing time zone: a newly saved location uses the device's IANA time zone as a provisional fallback, visibly labelled “Device time zone — provisional” with a note that it may differ from the observing location's zone. The user can enter the observing location's IANA Region/City zone (for example `America/Toronto`); a valid entry is labelled “Observing time zone — set manually” and takes precedence. Fixed UTC offsets are not accepted. If the browser cannot provide a valid zone, show it as not set and ask for one; never assume UTC. New coordinates reset a manual zone to the device fallback; an elevation-only edit does not. The zone is never inferred from coordinates or fetched from a network service. Observing times are always formatted with this explicit zone, never silently mixed with the device's implicit zone. See `DATA_SCHEMAS.md` §5.1.
- Settings include night mode, Bortle filter, and optional wake lock.
- Include an accessible Help / “What does this mean?” section with short definitions and practical explanations for at least: altitude, azimuth, apparent magnitude, Bortle scale, civil/nautical/astronomical twilight, astronomical darkness, culmination, Moon illumination, Moon interference, alignment reference, delta-AZ, and delta-ALT.
- As built (P7): Help also explains time zone abbreviations, and a **Using the app** section covers Tell the Kids, Keep the screen on, using the app offline, and updates.
- As built (P7): some browsers name a zero-offset zone “GMT+0” (for example Europe/London in winter). Displayed times show it as “GMT”. This changes only the label text after formatting; the zone used for every calculation and for formatting is unchanged, and other offsets such as GMT+1 or GMT+11 are shown as the browser writes them.

### 4.3 Sky list

- Show relevant objects above the horizon at the selected time; optionally include objects that rise during the upcoming darkness window with a clear “rising later” status.
- Default sorting should favor practical observing value rather than presenting a raw astronomical catalog.
- Keep list cards concise: object name, type, a short visibility/status cue, and a clear way to open details.
- Offer sort options for altitude, apparent magnitude, and best observing time tonight when meaningful.
- The Moon and visible planets should not be removed by the Bortle filter.
- Never include the Sun.

As built in P3 (Moon and planets; P5 adds catalog objects):

- The home screen's **In the sky** card lists the bodies above the horizon at the selected time. Each card shows the name, type, a direction cue such as “30° up, toward the south-west” (marked “Low” below 10°), and when it sets or that it stays up past the end of the 12-hour range. Tapping a card opens its details.
- **Rising later** lists bodies below the horizon now that rise before the range ends, in rising order, with the rise time. Bodies that stay down for the rest of the range are named in one short line.
- Sort options: **Highest** (altitude; the default), **Brightest** (apparent magnitude), and **Best time** (earliest highest point within the 12-hour range). Missing values sort last. The options appear when at least two bodies are up.
- The list recalculates and re-sorts whenever the selected time changes.

As built in P5 (catalog objects):

- Below the Moon and planets, the card has a **Stars and deep-sky objects** section with three collapsible groups: **Deep-sky objects** (galaxies, nebulae, star clusters), **Bright stars**, and **Constellations**.
  - The groups are collapsed by default, so the dashboard stays short. Each summary says how many are up, for example “11 up now”.
  - Each group uses the same cards, sort order, “Rising later” list, and “below the horizon” line as the Moon and planets.
  - Constellation cards are typed **Constellation guide star**, so they can't be mistaken for a deep-sky object.
- A card for an object that the Moon may wash out shows the **“Moon may wash this out”** badge (§4.11).
- When the Bortle filter hides objects, each group names them in one line, for example “Hidden as probably too faint for a Bortle 9 sky: Ring Nebula (M57).” When the filter is on but no class is chosen, a notice asks for a class and nothing is hidden.
- The catalog loads in the background, so the Moon and planets never wait for it. If it can't be loaded, the card says so and the Moon and planets keep working.

### 4.4 Object details

The details view may display:

- Name, object type, constellation, and short observing note.
- Current or selected-time altitude and azimuth.
- Pointing instructions appropriate to the active alignment reference, plus raw `AZ` and `ALT` values.
- Rise, set, and culmination times when calculable.
- A clear state when a rise/set event is not found in the search interval; never render `Invalid Date`.
- Moon interference warning when the defined threshold is met.
- A “Tell the Kids” action using the facts selection/fallback rules.
- Copy-to-clipboard for the complete pointing instruction.
- When a celestial-object reference is active, an action to make the selected object the new current reference after the user has physically centered it.

As built in P3, the details view (`#object/<id>`) shows the type, a one-line position summary, the time scrubber, altitude and azimuth with units and compass direction, magnitude with “lower is brighter”, the next rise and set after the selected time, and the highest point in the next 12 hours, all in the observing time zone. When an event is not found it says so (for example “None in the 24 hours after the selected time”), never `Invalid Date`. The pointing card shows the directions for the active reference with signed values and raw AZ/ALT, **Copy directions** with visible success or failure feedback, and a short hand-scale hint. **I’m on this object — use as my reference** is offered in every mode while the object is above the horizon at the actual current time. Facts, “Tell the Kids”, and Moon interference arrive in later phases.

As built in P5:

- Catalog objects open at `#object/<catalog id>`, for example `#object/m42`, with the same position, events, pointing, copy, and “I’m on this object” sections as the Moon and planets. A link opened at launch shows its object once the catalog has loaded.
- A new **About it** card shows:
  - the observing note, the constellation, and, for a constellation, its guide star;
  - **Light pollution**: what the Bortle filter says. This is one of: off; choose a class; should be visible by eye or in a 6-inch telescope, as an estimate; probably too faint, with both limits; or **visibility unassessed** when there is no single reliable magnitude.
  - **Moonlight**: the Moon's illumination as a percentage, and whether it may wash this object out, with the separation. For the Moon itself the label is **Moon phase** and it shows only the percentage.
- An object with no reliable magnitude shows “No single reliable magnitude, so its visibility isn’t assessed” for its brightness.

As built in P6, a **Tell the Kids** card follows **About it** for every object the details view can show (§4.12).

### 4.5 Pointing references and instructions

The user chooses how to establish the telescope's pointing reference when starting an observing session. Provide two modes:

1. **True North:** the user has independently established a physical True North direction at the observing location. The app uses standard navigational azimuth measured clockwise from True North and gives absolute azimuth/altitude instructions.
2. **Celestial object:** the user selects an easily recognized object recommended by the app, physically centers the telescope on it, and confirms that it is the current reference. At that moment the app captures the object's local azimuth/altitude as a fixed mechanical reference direction: where the telescope is pointing. Target movement is the difference between the target's local azimuth/altitude at the selected instant and that stored direction. This mode does not require the user to establish True North.

Standard navigational azimuth is:

- 0° = North
- 90° = East
- 180° = South
- 270° = West

For **True North mode**, show the target's absolute azimuth and altitude. Example: **“From North, rotate the base 78° toward East. Set the tube 42° up.”** Also show raw `AZ` and `ALT` values.

For **celestial-object mode**, calculate the shortest signed azimuth difference:

`deltaAz = ((targetAz - referenceAz + 540) % 360) - 180`

and the altitude difference:

`deltaAlt = targetAlt - referenceAlt`

The stored reference is the object's actual calculated AZ/ALT at the confirmation instant; it is not reset to AZ 0° or ALT 0°, and it is not recalculated afterwards as the object drifts across the sky. Positive `deltaAz` means rotate the base toward increasing azimuth (East); negative means rotate toward decreasing azimuth (West). Positive `deltaAlt` means raise the tube; negative means lower it. Example: **“From Vega, rotate the base 24° toward East. Raise the tube 8°.”** Display the signed deltas clearly; absolute target AZ/ALT may appear as secondary detail.

These are the independent coordinate movements of a level alt-azimuth Dobsonian mount. They are not a great-circle separation or a phone heading. Do not substitute angular separation or a generic bearing for the two axis differences. The telescope base must be reasonably level for these movements to correspond to local azimuth and altitude.

When the user reaches a target, they can physically center it and choose **“I'm on this object — use as my reference”** to make it the next reference. This supports object-to-object star hopping without requiring the user to return to the original reference each time.

The app must never claim to know where the telescope is pointing. It has no encoders, motors, compass, gyroscope, device-orientation access, camera alignment, or AR. The user must physically center the selected reference and explicitly confirm it. The active reference is transient in-memory observing-session state and is cleared on a full app reload; it is not saved as a permanent calibration.

Include a simple hand-scale hint where helpful: a fist at arm's length is approximately 10°; a hand span is approximately 20°. Explain in the Help section that this is a rough aiming aid, not a precision measurement tool.

### 4.6 Alignment Targets and reference selection

Add a small, practical Alignment Targets chooser for celestial-object reference mode. It should:

- Recommend recognizable, bright objects currently above the horizon, based on validated visibility flags and calculated positions.
- Prefer objects flagged as naked-eye visible, with useful altitude and brightness. Planets, the Moon, and bright catalog stars may qualify. Never recommend the Sun.
- Make it clear that the user must identify and physically center the chosen object in the telescope before confirming it as the reference.
- Show the candidate's name and current/selected-time azimuth and altitude. These values help the user identify the object; they do not prove the telescope is centered on it.
- Recalculate candidate suitability and coordinates for the selected time.
- If no suitable candidate is available, explain that and allow True North mode instead.
- Provide a simple way to replace the active reference with the object currently selected in the sky list after the user centers it.

Rank recommendations so the easiest candidates appear first; do not present a dense technical catalog. A low-altitude or otherwise marginal candidate should be marked clearly rather than presented as an ideal reference.

As built (P5; P3 offered only the Moon and planets):

- **Candidates.** The pointing view's **Option 2** lists:
  - the Moon and the planets of magnitude 4.0 or brighter;
  - catalog stars with `nakedEye: true` and a magnitude of 4.0 or brighter.

  Each must be above the horizon. At most 8 are shown. Deep-sky objects and constellation guide stars are never offered, and neither are Uranus, Neptune, or the Sun.
- **Each row** shows the name, the kind (Moon, Planet, or Star), a direction cue, and the raw AZ/ALT. A target below 15° is listed after the others and marked “Low in the sky: haze, trees, or buildings may hide it”. The ranking is: targets 15° or higher, brightest first, then higher; then low targets, highest first; ties broken by id. The same sky always gives the same list.
- **Positions are for the actual current time, not the scrubbed time.** A reference can only be confirmed at the telescope now, and the view says so: “Positions are for right now… Picking one only selects it.” This interprets the bullet above that asks for the selected time, because an object can only be centred and confirmed at the current moment. Confirming returns the selected time to Now (§4.6.1).
- **Confirming.** Selecting a row only shows the centre-then-confirm steps. Nothing becomes the reference until **It’s centred — use … as my reference** is tapped. The reference stores the object's stable id (for example `capella`) and its AZ/ALT at that instant (`DATA_SCHEMAS.md` §4). Hopping and “I’m on this object” work for catalog objects in the same way as for planets.

### 4.6.1 Active reference behavior

- In celestial-object mode, the reference AZ/ALT are captured once, for the same observer, at the actual instant the user confirms that the object is centered. They are a fixed mechanical direction and are never recalculated as the reference object moves in the sky. Only a new confirmation replaces them.
- Only objects above the horizon at the actual current time can be confirmed. A future-scrubbed position is never captured.
- Changing the time scrubber recalculates the target only; the stored reference stays unchanged. Label future-time instructions as a plan for that selected time, not a live direction at the current instant.
- The app cannot detect whether the telescope has moved since the confirmation. If the user moves the telescope, including to re-center or follow the reference object, they should confirm a reference again before relying on the relative instruction.
- Confirming a new reference from an object's details captures it at the actual current time and returns the selected time to Now.
- Changing observing location invalidates the active reference and requires the user to establish it again.
- A full page reload clears the active reference. Browsing the dashboard does not require an alignment reference; the user chooses one when starting an observing session.

### 4.7 Time scrubber

- Range: current time through the next 12 hours.
- Include a “Tonight at 10 PM” preset.
- Recalculate positions, altitude, azimuth, visibility, and object ordering when the selected time changes.
- Clearly label whether the display is showing now or a future selected time.
- Display local civil time for the observing location, using the observing time zone defined in §4.2 and `DATA_SCHEMAS.md` §5.1, and show which kind of zone is in use when it is only the provisional device zone.

As built in P3: the slider runs from the captured current instant to exactly 12 hours later in 5-minute steps and works with touch and the keyboard. **Now** returns to the current instant, which then follows the clock. A planned time keeps its exact instant as the clock moves and becomes Now when it arrives. **Tonight at 10 PM** selects 22:00 on the observing zone's current date when that is within the range. Before 10 AM it is more than 12 hours away, and from 10 PM to midnight it has passed. In those cases, or without a time zone, a message explains why and the selection does not change. The readout shows “Now” or “Planned time”, the time in the observing zone, and for a plan how far ahead it is and that it is not for right now. See `ASTRONOMY_CONTRACT.md` §15.

### 4.8 Darkness and twilight

- Headline observing window: astronomical dusk through astronomical dawn, when the Sun is below −18° altitude.
- Also surface civil twilight (−6°) and nautical twilight (−12°) in a secondary, explanatory way.
- Null-guard twilight searches for high latitudes where a requested crossing may not occur.
- Darkness is calculated locally and must work offline.

### 4.9 Weather and observing recommendation

Use Open-Meteo to retrieve current conditions and hourly forecasts. The recommendation must evaluate the **evening observing window**, not only the weather at the moment the app is opened.

Request at minimum:

- Current: cloud cover, precipitation, temperature, relative humidity, and 10 m wind speed.
- Hourly: cloud cover and precipitation probability for the evening and overnight period.
- `timezone=auto` and a sufficient forecast range to cover the evening window.

Requirements:

- Abort weather requests after 8 seconds.
- Cache the last successful response with its fetch timestamp.
- On failure, show the cached response with its age; never label stale weather as current/live.
- Weather failure must not block any astronomy feature.
- Show a concise three-tier recommendation: “Clear skies”, “Partly cloudy”, or “Stay inside”, using the confirmed thresholds below (see `OPEN_DECISIONS.md`).
- Show a dew warning when the temperature is sufficiently close to the dew point for optics to be at risk. Prefer a returned dew-point value when available; otherwise derive it consistently from temperature and relative humidity.

#### As built (P4)

**Request.** One `GET https://api.open-meteo.com/v1/forecast`, built with `URL` and `URLSearchParams` in `js/weather.js` (the only module that talks to the weather service):

- `latitude`, `longitude` from the saved P1 observing location (decimal, at most 6 places, no exponent notation); `elevation` only when the location marks it as known (`elevationKnown: true`), otherwise omitted so the service uses its own terrain model.
- `current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m`
- `hourly=cloud_cover,precipitation_probability,precipitation,temperature_2m,relative_humidity_2m,dew_point_2m`
- `timezone=auto`, `timeformat=unixtime`, `temperature_unit=celsius`, `wind_speed_unit=kmh`, `precipitation_unit=mm`, `forecast_days=3`.
- Sent with `credentials: 'omit'` and `cache: 'no-store'`. No GPS is requested, no geocoding is done, and no API key is used.

**When it is sent.** When the app starts with a saved location, when the location's coordinates or known elevation change, when the user taps **Refresh weather**, and once when the browser comes back online after a failed attempt. Never from the time scrubber, view changes, time-zone edits, theme changes, or a timer. While the browser reports that it is offline nothing is sent. Only one request runs at a time: a tap during a request is refused with a visible message, and a location change cancels the earlier request so its reply can never appear for the new place.

**Timeout.** An `AbortController` aborts the request when no complete, readable reply has arrived 8 seconds after it was sent (`WEATHER_TIMEOUT_MS = 8000`); the timer is cleared as soon as the request settles.

**Validation.** A reply is used only when every part is valid: coordinates; elevation (`−1000`–`9000` m or absent); a time-zone string; unit strings exactly `unixtime`, `°C`, `%`, `mm` and `km/h`; `current.time` and every hourly time an integer Unix time between 2000 and 2100; `current.interval` 60–3600 s; hourly times exactly one hour apart with every hourly array the same length; and each reading either `null` or a finite number within plausible limits (temperature −90 to 60 °C, dew point −100 to 60 °C, percentages 0–100, precipitation 0–1000 mm, wind 0–500 km/h). `null` stays “not available”; it is never turned into 0. An Open-Meteo error object (`{"error": true, "reason": …}`) is shown with its reason. Any other invalid reply, an HTTP error, unreadable JSON, a network failure, or the timeout leaves the previous forecast and the cache untouched.

**Evening window.** From astronomical dusk to the following local midnight, `[dusk, midnight)`, for the observing date in the P1 observing time zone. The dusk search is P2's `searchTwilight`, started at local noon of the observing date (the calendar date at the current time in that zone). Midnight is the start of the next calendar day in that zone, found as a calendar boundary rather than by adding 24 hours, so 23- and 25-hour days are handled; where a daylight-saving change skips midnight, the day starts at the first instant that exists. When there is no astronomical dusk (high-latitude summer) or dusk falls after midnight, the outlook is unavailable and says why; the darkness window shows its own explanation.

**Coverage.** The window's expected hourly samples are the forecast-grid instants in `[dusk, midnight)`. A verdict is given only when at least 75% of them (`MIN_FORECAST_COVERAGE = 0.75`) have both a cloud-cover and a precipitation-probability value. Otherwise the outlook is “unavailable” with the reason: window too short (no forecast hour inside it), outside the forecast, or incomplete (with the usable count).

**Verdict.** Over the window: mean cloud cover (mean of the valid hourly values) and the **maximum** hourly precipitation probability, not an average, so a short wet spell is not hidden by a dry rest of the evening.

| Verdict | Mean cloud cover | Max precipitation probability |
|---|---|---|
| Clear skies | ≤ 25% | ≤ 20% |
| Partly cloudy | ≤ 60% | ≤ 40% |
| Stay inside | otherwise | otherwise |

Limits are inclusive (a value exactly at a limit belongs to the better tier), and both conditions of a tier must hold. The constants are `OUTLOOK_THRESHOLDS` in `js/outlook.js`. The verdict is guidance, not a guarantee of sky quality.

**Dew.** For each hour in the window the spread is temperature minus dew point, rounded to 0.1 °C. The forecast's `dew_point_2m` is used when present; when it is `null`, the dew point is derived from that hour's temperature and relative humidity with the Magnus formula (`a = 17.62`, `b = 243.12 °C`, valid −45 to 60 °C, humidity above 0% and at most 100%; outside that domain no value is derived). A warning is shown when the smallest spread is **3.0 °C or less** (`DEW_RISK_MAX_SPREAD_C`), with the hour it occurs. When fewer than 75% of the expected hours have a usable spread, dew risk is shown as unavailable, never as “low risk”.

**Freshness.** “Current conditions” is used only for a reply downloaded during this session less than 60 minutes ago. Older or saved data is titled with its time, such as “Conditions at 6:00 PM (saved)” or “… (not current)”, and the freshness line gives the download time and age (“Saved forecast, downloaded 3 h ago … It isn’t live.”). The age is never negative, even if the device clock moves backwards. Stale data is never labelled current or live.

**Cache.** The last good reply is stored in `eots.weather.v1` (`DATA_SCHEMAS.md` §5.3) and shown immediately at start-up for the same coordinates and elevation while a fresh request runs. A record for other coordinates is never shown. The service worker does not cache weather replies; it passes them to the network.

**Time zone.** Weather times use the P1 observing time zone. When no observing zone is set, the zone that Open-Meteo resolved for the coordinates (`timezone=auto`) is used for weather times only, with a visible note naming it; it is never written to `eots.location.v1`. A fixed-offset zone from the service (for example `Etc/GMT+2` over the ocean) is not used. With neither, weather times are not shown and the user is asked to set a zone in Settings.

**Dashboard.** The Tonight card shows the darkness window (astronomical dusk to dawn) with civil and nautical twilight in a collapsible detail, the Moon's current illumination, and a button that moves to the sky list. The Weather card shows the evening window, the verdict with its plain-language reason, the dew line, current conditions (cloud, temperature, precipitation, humidity, wind), the freshness line, a status line that announces changes, the **Refresh weather** button (labelled “Updating…” and refusing repeat taps while a request runs), a short explanation of how the outlook works, and the “Weather by Open-Meteo” attribution, linking to open-meteo.com. Weather failures never affect the sky list, darkness, object details, or pointing.

### 4.10 Bortle light-pollution filter

The filter is optional and persisted. When enabled, the user selects Bortle class 1–9. Use the following baseline naked-eye limiting magnitudes from the project handoff:

| Bortle class | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Naked-eye limit | 7.8 | 7.3 | 6.8 | 6.3 | 5.8 | 5.3 | 4.8 | 4.3 | 4.0 |

For this V1 heuristic, estimated telescope limit is approximately the naked-eye limit + 4.5 magnitudes. `nakedEye` and `telescope` flags are independent. Keep an object when it passes either applicable visibility mode. Planets and the Moon are never filtered out. When the filter is off, do not hide objects based on Bortle class.

These magnitude limits are practical estimates, not guarantees of visibility. Explain that in Help.

As built (P5):

- **Settings.** Settings → **Light pollution** has the switch **Hide objects too faint for my sky** (off by default) and a **Bortle class** picker (1–9, each with a short description). Both are saved in `eots.settings.v1` (`bortleEnabled`, `bortleClass`) through the settings layer, which keeps every other setting, including unknown ones. A status line confirms each change, for example: “On for Bortle 9: hiding objects fainter than magnitude 4.0 by eye or 8.5 in a 6-inch telescope.”
- **When it hides anything.** The filter is active only when it is on **and** a class is chosen. When it is on without a class, it asks for one and hides nothing.
- **Limits.** The telescope limit is the naked-eye limit + 4.5, rounded to 0.1 so that comparisons with catalog values are exact. Both comparisons are inclusive (≤).
- **Which objects stay.** An object stays when either:
  - it is `nakedEye` and its magnitude is at or below the naked-eye limit; or
  - it is `telescope` and its magnitude is at or below the telescope limit.
- **Exceptions.** The Moon and planets are never filtered. An object with `mag: null` is kept as “visibility unassessed”.
- **Purity.** The filter never changes the catalog or the snapshot. It only splits a list into shown and hidden.
- **Help** gives the full table with both limits, the 6-inch heuristic, and why visibility isn't guaranteed.

### 4.11 Moon interference

When the Moon is more than 60% illuminated (`phase_fraction > 0.6`) and above the horizon:

- Calculate angular separation between the Moon and each target.
- If separation is below 30°, show a “Moon may wash this out” warning.
- Deprioritize affected faint deep-sky objects in the recommended ordering.
- Show Moon illumination as a simple percentage.

Use the direct spherical angular-separation formula documented in `ASTRONOMY_CONTRACT.md` rather than relying on an uncertain library helper.

As built (P5):

- **Calculation.** The separation uses the formula and coordinates in `ASTRONOMY_CONTRACT.md` §10: equator of date for both bodies, at the same selected instant and for the same observer.
- **Trigger.** The warning needs all of the following, every one strict:
  - illumination > 60%;
  - the Moon above 0°;
  - the target above 0°;
  - a separation under 30°.

  Exactly 60% or exactly 30° does not trigger.
- **Who gets the badge.** Every target except the Moon itself can get the badge **“Moon may wash this out”**. The details card gives the illumination percentage and the separation.
- **Deprioritising.** Only deep-sky objects (nebulae, clusters, galaxies) are deprioritised. In every sort order, affected ones move to the end of their group's “up” list, with a line explaining why. The order of everything else is untouched, and nothing is hidden.
- **Bright objects.** Bright stars and planets near the Moon keep their place. Help explains that they usually still show well.

### 4.12 Facts and “Tell the Kids”

- Use the larger, user-generated facts database as the authoritative V1 content. Do not revert to the handoff's original seven-target/approximately-50-fact assumption.
- The final facts file uses the versioned schema in `DATA_SCHEMAS.md`.
- Preserve every approved fact's wording. Do not silently rewrite, shorten, replace, or invent facts.
- On an object detail, select a fact for that object's mapped target. If none exists, fall back to its constellation target and then `General`.
- With no selected object, default to a fact for the highest-altitude eligible object.
- Track seen fact IDs per target for the current session; do not repeat until that target's pool is exhausted, then reset that target's pool.
- Malformed fact entries are dropped with a `console.warn`; malformed data must not crash the app.
- The fact display should use large, comfortable type and a clear “Another one” action.

As built (P6; data rules in `DATA_SCHEMAS.md` §2 and §5.4):

- **Object details.** The **Tell the Kids** card says “A short fact about ‹name› to read aloud.” and offers **Show a fact**. A tap shows:
  - the fact's category, in plain words: Science, Myths and legends, Size and distance, or Just for kids;
  - the approved fact text, exactly as written, in large type;
  - a line saying where it came from: “A fact about Jupiter.”, “There’s no fact about Rigel yet, so here’s one about Orion, the constellation it’s in.”, or “There’s no fact about Vega yet, so here’s a general space fact.”

  The button then reads **Another one** and gives the next fact from the same chain. A fact stays shown while the time is scrubbed or the view refreshes, and is cleared when another object is opened. Fact ids are never shown.
- **Dashboard.** The home **Tell the Kids** card works the same way. Each tap picks its subject at that moment: the highest object above the horizon at the selected time, excluding the Sun and anything the light-pollution filter hides. It names the subject first, for example “Highest in your sky at 9:00 PM: Perseus.”, or “…at 12:00 AM, the planned time: Jupiter.” With nothing up it says so, and without a location it asks for one; either way the fact is a General one, labelled “A general space fact.” Showing a fact never changes the route, the selected time, the sky list, or the pointing reference. A new location clears the dashboard fact.
- **States.** While the facts load, the card says “Loading facts…” and has no button. If they cannot be loaded, the card explains why and to reload with a connection; the rest of the app keeps working. An empty fact set says there are no facts. If no pool in the chain has a fact, the card says there is no fact to show; it is never blank.
- **Accessibility.** The fact area is a polite live region, so each new fact is read out. The button keeps keyboard focus, shows the focus ring, and is at least 48 × 48. Both themes use only palette colours.
- The Sun has no details route, never becomes the dashboard subject, and is rejected by every selection path.

### 4.13 Wake lock

- Optional user-controlled `navigator.wakeLock.request('screen')` enhancement.
- Feature-detect and wrap in `try/catch`; unsupported browsers must retain full core functionality.
- Reacquire after `visibilitychange` when the document becomes visible, if the user setting remains enabled.
- Show a simple active/inactive state.

#### As built (P7)

- Settings → **Screen** has a **Keep the screen on** switch. It is off by default and saved as `wakeLockEnabled` through the settings layer, which keeps every other setting (`DATA_SCHEMAS.md` §5.2). Nothing is requested until the user turns it on.
- Only a `screen` lock is requested and at most one lock is held or requested at a time. It is released when the switch is turned off or the page is hidden, and requested again when the page becomes visible while the switch is on.
- A status line reports what the browser actually did: off, on, asking, released by the phone (for example battery saver), or not allowed. A refused request or a failed release is reported in plain words and never becomes an unhandled rejection. A lock the phone releases while the app is showing is not re-requested until the user returns to the app.
- Without browser support the switch is not shown; the setting title remains with a plain explanation that the phone's usual timeout applies, and the rest of the app works normally.
- If the preference cannot be saved, the switch still works for the session and the status line says the choice will reset next time.

## 5. Visual and interaction requirements

- Modern, polished, uncluttered visual language.
- Near-black default theme with a high-contrast light-on-dark palette.
- Optional deep-red night mode applied consistently to every component, modal, badge, border, icon, and scrollbar.
- Use a system sans-serif stack unless there is a clear reason not to.
- At least 48 × 48 CSS-pixel touch targets.
- Numbers that are central to the current task (for example, azimuth and altitude in a detail view) should be easy to scan.
- Avoid decorative animation that competes with legibility or uses battery unnecessarily.
- Test both 390 × 844 phone and 768 × 1024 tablet viewports, plus the actual target phone.

## 6. PWA and offline behavior

- Root-level `sw.js` controls the full app scope.
- Cache-first for app shell, pinned Astronomy Engine browser script, `catalog.json`, and `facts.json`.
- Network-first with cached fallback for weather. As built in P4, this is done by the app (`eots.weather.v1`, §4.9); the service worker leaves forecast requests to the network.
- Version caches; on an app update use `skipWaiting()`, `clients.claim()`, and delete obsolete caches.
- Present an in-app “Update available — reload” prompt. Do not treat pull-to-refresh as the update mechanism.

**As built (P7; cache name updated in P8).** The cache is `eots-shell-v9` (it was `eots-shell-v8` in P7). P8 added the two Sky Map data files and five Sky Map modules to the precached files; the lifecycle below is unchanged. The worker installs by caching every shell file and the pinned engine (a failed download fails the install, so the current version keeps running), then calls `skipWaiting()`; on activation it deletes every other `eots-` cache and calls `clients.claim()`. It touches only Cache Storage, never local storage. The page's `APP_VERSION` (`js/app-update.js`) must equal the worker's cache name; a test enforces it. The page asks the controlling worker for its version at start-up and whenever the controller changes, and shows the **Update available** banner (with **Reload** and **Later**) only when a worker that is already controlling the page reports a different version, which means the new version is installed and cached. The first install, a page with no worker, and an unchanged version never show it. The banner appears once per new version; **Later** hides it until a newer version arrives, and the new version is used the next time the app opens. The app reloads only when **Reload** is pressed, once. When the user returns to the app it asks the browser to check for a new worker at most once an hour, and not while offline; there is no polling, version endpoint, or server.
- After the first successful load, airplane-mode use must support accurate sky positions, pointing instructions, darkness/twilight, facts, catalog details, and saved settings. Weather alone may be stale or unavailable, with visible status.

## 7. Data and persistence

See `DATA_SCHEMAS.md` for the JSON and storage contracts. All storage reads and writes must be guarded. Invalid/missing local storage values must fall back to safe defaults without a white screen.

## 8. Out of scope for V1

- Telescope motor control or GoTo integration.
- Phone compass, gyroscope, device orientation, camera overlays, or AR.
- Solar observing or Sun-directed telescope instructions.
- Runtime AI, chat, generative summaries, or inference APIs.
- User accounts, sync service, backend, or home-network service.
- Paid astronomy/weather APIs or features requiring an API key.
- A full planetarium engine or a detailed interactive planetarium; the app is a practical observing companion. The lightweight generated **Sky Map** chart described in §9 was added in P8 as a chart, not as an interactive planetarium.

## 9. Sky Map (P8 Night Sky Chart)

The **Sky Map** view (`#skymap`) generates a chart of the sky above the observing location for the selected instant. It is a mathematical projection of the calculated sky: not a photograph, not a photorealistic eyepiece view, and not an AI-generated or artistically approximated image.

### What it shows

- **Directions and guides.**
  - The horizon circle.
  - The zenith.
  - Dashed 30° and 60° altitude circles.
  - N, E, S, and W.
- **Stars.**
  - The 555 background stars of `sky-stars.json`.
  - The P5 named stars. Each is drawn once, at its catalog position.
- **Constellations.** The 53 constellation stick figures of `sky-constellations.json`, with their Latin names.
- **Solar system.** The Moon and every planet above the horizon.
- **Deep-sky objects.** The P5 deep-sky objects, as dashed circles labelled “M42”, “NGC 869”, and so on.
- **The Sun.** Never drawn, labelled, or listed.
- **Outside the chart.** Below the chart are:
  - a date and time label in the observing zone;
  - a key;
  - a Bortle note;
  - a text list of the Moon, planets, named stars, and deep-sky objects, with plain directions (for example “Jupiter: 30° up, toward the south-west”) and Moon wash-out notes;
  - the names of the figures drawn;
  - saving;
  - credits.

### Projection

The chart is zenith-centred azimuthal equidistant. Distance from the centre is proportional to zenith distance: `r = R·(90° − alt)/90°`.

North is at the top. **East is on the left** and West on the right. This is the owner's choice: the chart reads as when you look up, like a planisphere held overhead.

The mapping is `x = cx − r·sin(az)`, `y = cy − r·cos(az)`, with the navigational azimuth (`ASTRONOMY_CONTRACT.md` §17). The view and every picture say that shapes stretch towards the edge.

### Time and observer

The chart uses the app's one time selection (the P3 time panel moves into the view) and the saved observer.

- Moon, planet, and catalog positions come from the same sky snapshot as the sky list.
- Background stars are calculated for the exact same instant.
- Moving the slider redraws the chart at most once per frame.
- A location change recalculates the chart. A zone-only change alters only the labels and file names.
- No Alignment Target or stored pointing reference is shown.

### Symbols and Bortle

- **Dot sizes.** A dot's size follows magnitude: 7 units at magnitude −1.5 down to 1.2 units at 5.5, clamped outside that range. The sizes are illustrative.
- **Labels.** Labels never overlap. They are placed in this order: directions, Moon and planets, named stars (brightest first), deep-sky objects, then constellation names. A label that would collide is left out of the chart but stays in the text list.
- **Bortle filter.** With the filter on, the P5 helpers decide (`bortleVisibility`):
  - Background stars fainter than the naked-eye limit are drawn faded at 30% opacity. They are never removed.
  - Named stars and deep-sky objects that the sky list hides are not drawn either, and the note says how many.
  - The Moon and planets are never hidden.
  - The key and note call it an estimate.

### Saving a picture

**Save as SVG** saves the chart's own self-contained SVG, 1000 × 1480. **Save as PNG** draws that SVG onto a canvas on the device, giving 1600 × 2368, and checks that the result really is a PNG before offering it.

- **Contents.** Each picture contains:
  - the title;
  - the date, time, and zone;
  - the chart;
  - the key;
  - the note;
  - the three attribution lines.

  It never contains the coordinates.
- **File name.** `eye-on-the-sky-sky-map_YYYY-MM-DD_HHmm`, in the observing zone.
- **Without a zone.** Saving is disabled until a zone is set.
- **Messages.** Success and every failure get an honest status message:
  - the browser can't save files;
  - the PNG can't be made;
  - the SVG can't be saved.

### Data, offline, and errors

Both data files are precached and validated strictly (`DATA_SCHEMAS.md` §7). Their provenance and licences are in `docs/SKY_MAP_DATA_SOURCES.md`.

- **Missing star data.** There is no chart, and a plain message is shown.
- **Missing figures.** The stars are drawn without lines, and a note says so.
- **Missing catalog.** The chart is drawn without named objects, and a note says so.

The view makes no forecast request and writes nothing to storage.

### Not included

- No compass, gyroscope, device orientation, camera, or AR.
- No claim to know trees, buildings, or other obstructions.
- No new dependency.
- No network use beyond the app's own files.
