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
- Show a concise three-tier recommendation: “Clear skies”, “Partly cloudy”, or “Stay inside”. Exact numerical thresholds are intentionally left for confirmation before P4; see `OPEN_DECISIONS.md`.
- Show a dew warning when the temperature is sufficiently close to the dew point for optics to be at risk. Prefer a returned dew-point value when available; otherwise derive it consistently from temperature and relative humidity.

### 4.10 Bortle light-pollution filter

The filter is optional and persisted. When enabled, the user selects Bortle class 1–9. Use the following baseline naked-eye limiting magnitudes from the project handoff:

| Bortle class | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Naked-eye limit | 7.8 | 7.3 | 6.8 | 6.3 | 5.8 | 5.3 | 4.8 | 4.3 | 4.0 |

For this V1 heuristic, estimated telescope limit is approximately the naked-eye limit + 4.5 magnitudes. `nakedEye` and `telescope` flags are independent. Keep an object when it passes either applicable visibility mode. Planets and the Moon are never filtered out. When the filter is off, do not hide objects based on Bortle class.

These magnitude limits are practical estimates, not guarantees of visibility. Explain that in Help.

### 4.11 Moon interference

When the Moon is more than 60% illuminated (`phase_fraction > 0.6`) and above the horizon:

- Calculate angular separation between the Moon and each target.
- If separation is below 30°, show a “Moon may wash this out” warning.
- Deprioritize affected faint deep-sky objects in the recommended ordering.
- Show Moon illumination as a simple percentage.

Use the direct spherical angular-separation formula documented in `ASTRONOMY_CONTRACT.md` rather than relying on an uncertain library helper.

### 4.12 Facts and “Tell the Kids”

- Use the larger, user-generated facts database as the authoritative V1 content. Do not revert to the handoff's original seven-target/approximately-50-fact assumption.
- The final facts file uses the versioned schema in `DATA_SCHEMAS.md`.
- Preserve every approved fact's wording. Do not silently rewrite, shorten, replace, or invent facts.
- On an object detail, select a fact for that object's mapped target. If none exists, fall back to its constellation target and then `General`.
- With no selected object, default to a fact for the highest-altitude eligible object.
- Track seen fact IDs per target for the current session; do not repeat until that target's pool is exhausted, then reset that target's pool.
- Malformed fact entries are dropped with a `console.warn`; malformed data must not crash the app.
- The fact display should use large, comfortable type and a clear “Another one” action.

### 4.13 Wake lock

- Optional user-controlled `navigator.wakeLock.request('screen')` enhancement.
- Feature-detect and wrap in `try/catch`; unsupported browsers must retain full core functionality.
- Reacquire after `visibilitychange` when the document becomes visible, if the user setting remains enabled.
- Show a simple active/inactive state.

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
- Network-first with cached fallback for weather.
- Version caches; on an app update use `skipWaiting()`, `clients.claim()`, and delete obsolete caches.
- Present an in-app “Update available — reload” prompt. Do not treat pull-to-refresh as the update mechanism.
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
- A detailed interactive planetarium/star-chart canvas; the app is a practical observing companion, not a full planetarium.
