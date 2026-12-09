# Phased Build Plan and Acceptance Gates

Each phase must leave the application runnable. Implement one phase at a time. Do not proceed to the next phase until the user has tested the current phase on the phone and confirmed the gate passed.

## P0 — Shell, visual foundation, and PWA skeleton

**Scope**

- Inspect the existing repository and preserve its established structure where sensible.
- Create the static HTML/CSS/JS shell, responsive design tokens, accessible navigation, and initial near-black visual system.
- Add `manifest.webmanifest`, root-scope `sw.js`, and required app icons.
- Implement the persistent deep-red night-mode toggle.
- Pin and verify the exact Astronomy Engine browser script; report the version and exact URL.
- No weather or location integration yet.

**Acceptance gate**

- [ ] App runs from a local static HTTP server without a build step.
- [ ] Vercel-compatible relative paths are used.
- [ ] Astronomy Engine pinned script loads and exposes every API needed by later phases; exact version and URL are reported.
- [ ] Service worker controls the root scope after first successful registration.
- [ ] App shell opens offline after first successful load.
- [ ] Night mode toggles and persists across reloads; every rendered element respects the palette.
- [ ] Layout has no overflow/clipping at 390 × 844 and 768 × 1024.
- [ ] Touch targets are at least 48 × 48 CSS pixels.
- [ ] Zero console errors; no placeholder content or inert controls.

## P1 — Location, settings, and explanatory help

**Scope**

- Saved location as the default.
- Explicit one-shot GPS refresh control.
- Manual latitude/longitude entry and optional elevation.
- Location source display.
- Observing time zone: provisional device-zone fallback, clearly labelled, with a manual IANA override.
- Versioned local-storage layer with validation and safe defaults.
- Settings screen and the plain-language astronomy glossary/help section.

**Acceptance gate**

- [ ] Saved location loads without requesting GPS on every app load.
- [ ] GPS refresh occurs only after a user action and uses `getCurrentPosition`, not `watchPosition`.
- [ ] Denied/unavailable GPS still allows full manual location entry and use.
- [ ] Latitude, longitude, and elevation validation works.
- [ ] Reload restores valid settings and location.
- [ ] Manually corrupting each stored JSON value does not white-screen the app; the app reports/falls back safely.
- [ ] Help entries explain key concepts in accessible language.
- [ ] The device-time-zone fallback is visibly identified as provisional; a manual IANA override works and persists.
- [ ] The service worker caches and serves all new P1 assets offline.
- [ ] Zero console errors.

## P2 — Astronomy core (pure calculations and reference tests)

**Scope**

- Create pure calculation modules separated from DOM rendering.
- Implement observer construction, positions, azimuth/altitude, rise/set, twilight, illumination, and culmination/fallback.
- Implement test fixtures for fixed observer/date combinations.
- Add an internal development-only diagnostic output that can be removed or disabled in production.

**Acceptance gate**

- [x] Correct verified Astronomy Engine API contract is used, including `new Astronomy.Observer(...)`.
- [x] Azimuth convention is asserted: 0° North, 90° East, 180° South, 270° West.
- [x] Moon, Jupiter, and Saturn values match the chosen Stellarium reference results within 0.5° for the fixed test fixture(s).
- [x] At least one Southern Hemisphere fixture passes.
- [x] DST transition test fixtures demonstrate correct instant calculations and local display formatting.
- [x] All rise/set/twilight return values are null-guarded.
- [x] No Sun observable-target object is returned by the target-selection layer.
- [x] Zero console errors and automated tests pass.

## P3 — Sky list, object details, and time scrubber

**Scope**

- Display planets and Moon dynamically, with fixed objects added as the catalog phase lands.
- Build concise sky-list cards and object-detail view.
- Implement both pointing-reference modes: True North (absolute AZ/ALT) and confirmed celestial object (relative delta-AZ/delta-ALT). Initially, object mode can use the Moon and visible planets already calculated in P2; P5 adds the fixed-star alignment candidates.
- Implement “use this object as my new reference” for object-to-object hopping, transient in-memory reference state, copy-to-clipboard, and hand-scale hint.
- Add now-to-12-hours time scrubber and “Tonight at 10 PM” preset.
- Ensure all displayed positions and visibility states recompute for selected time.

**Acceptance gate**

- [x] Current sky list includes eligible objects above the horizon.
- [x] Objects below the horizon are hidden or clearly labelled as rising later.
- [x] Scrubbing across several hours shows expected rise/set and direction changes.
- [x] True North mode displays correct absolute AZ/ALT instructions.
- [x] Object-reference mode requires explicit user confirmation, captures the object's AZ/ALT at the confirmation instant as a fixed mechanical reference, and computes correct signed delta-AZ and delta-ALT from it to the target at the selected instant (same observer).
- [x] Azimuth wraparound, positive/negative movement, and altitude up/down are covered by tests.
- [x] Changing the selected time recalculates the target while the stored mechanical reference stays fixed; an object below the horizon at the confirmation time cannot become the reference, and no reference disables relative instructions only.
- [x] The user can make a reached target the next reference; the app does not claim to detect telescope position.
- [x] Full reload and location change clear the active reference.
- [x] Copy-to-clipboard copies the complete instruction.
- [x] Null rise/set/circumpolar cases show valid explanatory text, never `Invalid Date`.
- [x] The Sun never appears in the list, details, pointing, or fact selection.
- [x] Main screen remains concise; technical detail is in the detail view.
- [x] Zero console errors.

## P4 — Weather, darkness window, and observing recommendation

**Scope**

- Integrate Open-Meteo current and hourly forecast variables.
- Evaluate the evening observing window from astronomical dusk through midnight.
- Display cached weather age on failure and use an 8-second abort timeout.
- Implement the three-tier weather recommendation and dew warning.
- Connect weather to the dashboard without coupling it to astronomy calculations.

**Acceptance gate**

- [x] Weather evaluates the forecast across the evening window, not only current weather.
- [x] Request uses documented current/hourly variables and the observing location.
- [x] Weather requests abort after 8 seconds.
- [x] Failed/blocked API uses last-good data with an accurate age label, or an explicit unavailable state.
- [x] Weather failure does not block sky positions, twilight, object details, or facts.
- [x] Clear/partly-cloudy/stay-inside transitions pass deterministic tests using the approved numeric thresholds.
- [x] Dew warning uses validated dew-point logic.
- [x] Weather results use correct local time-zone formatting.
- [x] Zero console errors.

## P5 — Fixed-object catalog, DSOs, Bortle filter, Moon interference, alignment targets

**Scope**

- Add validated `catalog.json` with approved fixed stars, constellation anchors, and deep-sky objects.
- Implement reusable sequential star-slot calculations.
- Add telescope/naked-eye visibility flags and Bortle filter behavior.
- Add Moon angular-separation interference warnings.
- Add Alignment Targets using recognizable, naked-eye-identifiable objects and their calculated AZ/ALT; feed these candidates into celestial-object reference selection.

**Acceptance gate**

- [x] Catalog JSON validates against `DATA_SCHEMAS.md`.
- [x] DSO, star, and constellation coordinates/notes have been checked against reliable references.
- [x] More than eight fixed objects calculate correctly, proving slots are reused immediately and sequentially.
- [x] Bortle 1–9 changes the list sensibly; telescope-only targets remain available at darker limits than naked-eye-only targets.
- [x] Planets and Moon are never removed by Bortle filtering.
- [x] Moon interference triggers only when illumination, altitude, and angular-separation conditions are met.
- [x] Alignment Targets recommends only eligible visible objects and shows correct azimuth/altitude at the selected instant.
- [x] A recommended object can be selected as a reference only after the user confirms that it is physically centered.
- [x] Relative instructions work from a recommended fixed star as well as available solar-system bodies.
- [x] Alignment UI explicitly says it does not detect, calibrate, or read device/telescope orientation.
- [x] Sun excluded absolutely.
- [x] Zero console errors.

## P6 — Facts integration

**Scope**

- Add the approved larger facts database without changing wording or reducing the target set.
- Validate entries, map object targets, implement constellation and General fallbacks, and implement no-repeat selection.
- Add “Tell the Kids” on object details and the dashboard.

**Acceptance gate**

- [x] The fact file contains the complete user-approved dataset, not the old seven-target/approximately-50-fact draft.
- [x] Every fact has a unique stable ID, a valid target, a valid category, and non-empty text.
- [x] Every eligible object resolves a fact through exact target → constellation → General fallback.
- [x] Unknown targets and empty pools never display a blank result.
- [x] At least 20 consecutive selections from each sufficiently large pool produce no repeats before exhaustion.
- [x] Exhaustion resets only the exhausted target pool.
- [x] Malformed facts are dropped with a warning and do not crash the app.
- [x] Sun cannot receive a fact.
- [x] Approved fact wording is unchanged.
- [x] Zero console errors.

## P7 — Polish, offline hardening, and field testing

**Scope**

- Wake-lock behavior and reacquisition.
- Update-available prompt and cache lifecycle.
- Visual hierarchy, text clarity, touch target, contrast, and glossary audit.
- Full responsive, offline, and actual-phone regression pass.
- Remove temporary diagnostics and unused code.

**Acceptance gate**

- [x] Wake lock is optional, feature-detected, reacquires after visibility change, and fails gracefully.
- [x] Update prompt appears for a new service-worker version and reloads into the new app version.
- [x] Airplane-mode test passes after one successful online load for app shell, calculations, catalog, facts, and saved settings.
- [x] Weather is marked stale/unavailable correctly offline.
- [x] Dark-red palette applies consistently to every UI component.
- [x] 390 × 844 and 768 × 1024 viewports have no clipping, overlap, or unreachable controls.
- [ ] Actual target phone is tested outdoors at the telescope.
- [x] No Sun target, no device-orientation/compass/AR behavior, and no runtime AI calls.
- [x] Zero console errors and all automated tests pass.
- [x] No placeholders, TODOs, unused files, or temporary debug artifacts remain.

## P8 — Night Sky Chart (planned — not started)

The owner has approved this feature direction as a future enhancement after P7. It is not part of P7: no P8 code, data, screen, route, control, or test exists yet, and every item below is unchecked. The implementation choices listed in `OPEN_DECISIONS.md` (projection, star and constellation-line data and their licences, Canvas vs SVG, export formats, label rules) are still open.

**Preliminary scope**

- A dedicated **Sky Map** view that generates a mathematically accurate two-dimensional chart of the sky for the saved observing location and the selected instant. It is a generated chart, not an AI-generated or artistically approximated image, and not a photograph or eyepiece view.
- Calculated locally with the pinned Astronomy Engine and the existing P2/P3 observer and position interfaces; uses the P5 catalog for named stars, constellation guide stars, and deep-sky objects.
- A separate bundled background-star dataset (planning target roughly 300–500 stars) and bundled constellation line definitions, each with a researched, recorded source and licence.
- Shows the horizon, cardinal directions, zenith, stars, constellation lines, visible planets, the Moon, and selected catalog deep-sky objects with a restrained symbol and label system.
- Follows the existing time selection: the chart uses the same observer and exact selected instant as the rest of the app and updates when that instant changes. It does not mix in current-time alignment candidates or a stored pointing reference.
- Uses the Bortle setting only as an approximate display aid, never as a promise of what will be seen.
- Works offline after the first successful load; no chart service, API key, backend, external image request, or runtime AI.
- Local export of the generated chart as a picture (PNG and/or SVG, to be confirmed); nothing is uploaded.
- A lightweight custom chart in its own view, not on the dashboard, and not an embedded planetarium engine. No new rendering dependency is pre-approved.
- No compass, gyroscope, device orientation, camera, or AR; no claim to know local trees, buildings, or other horizon obstructions; the Sun is never an observing target and receives no pointing instructions or facts.

**Acceptance gate (outline, to be finalised when P8 is planned)**

- [ ] The projection and its azimuth/altitude mapping are documented, and cardinal directions, horizon, and zenith are placed correctly.
- [ ] Projection distortion is explained in plain language.
- [ ] Chart positions match the existing calculation interfaces for the same observer and exact selected instant.
- [ ] The chart updates with the time scrubber and never mixes in current-time candidates or a stored pointing reference.
- [ ] Background-star and constellation-line data have a recorded source and licence, and are validated before use.
- [ ] The chart and its data work offline after one successful online load.
- [ ] Bortle-based display is presented as approximate.
- [ ] Export produces a valid picture locally, with nothing uploaded.
- [ ] No Sun target, no device-orientation/compass/AR behavior, and no runtime AI calls.
- [ ] Both themes and both required viewports have no clipping, overlap, or unreachable controls.
- [ ] Zero console errors and all automated tests pass.

## Definition of done for every phase

- The app remains runnable.
- Only the requested phase was implemented.
- Relevant automated tests were run and results reported honestly.
- No console errors.
- No placeholder content or inert controls.
- User state survives reload and invalid storage recovers safely.
- No layout overflow/clipping at the required viewports.
- No violation of the architecture and safety constraints.
- The user performs the manual phone gate before the next phase begins.
