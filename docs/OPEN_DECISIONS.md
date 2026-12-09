# Open Decisions and Required Inputs

Keep this file current. Do not silently invent values for an unresolved product decision.

## Required before the affected phase

Item 1 (the facts source file) was resolved by the owner for P6, and item 2 (the numeric weather verdict thresholds) for P4; both are listed under Confirmed decisions. Nothing blocks P7.

**Before P8 (Night Sky Chart).** The feature direction is owner-approved (Confirmed decisions; `PROJECT_SPEC.md` §9). These implementation choices are still open and must be researched, decided, and recorded during P8 planning; none of them is decided yet:

1. **Projection.** Which sky projection to use (for example stereographic or azimuthal equidistant centred on the zenith), its orientation, how azimuth and altitude map to the chart, and how its distortion is explained to the user.
2. **Background-star dataset.** The source, its licence and attribution requirements, the magnitude limit, and the exact count (planning target roughly 300–500 stars). No catalogue may be bundled without a recorded source and a licence that allows it.
3. **Constellation lines.** The source of the line definitions, its licence, and how lines map to catalog and background stars.
4. **Rendering.** Canvas, SVG, or both.
5. **Export.** The picture formats (PNG and/or SVG) and the file name.
6. **Labels and display rules.** Which objects are labelled, magnitude-to-symbol rules, and how the Bortle setting affects what is drawn, presented as approximate.

## Confirmed decisions

- Weather verdict and dew thresholds (confirmed for P4; constants in `js/outlook.js`, details in `PROJECT_SPEC.md` §4.9): the evening window is astronomical dusk to the following local midnight, `[dusk, midnight)`, in the observing time zone. A verdict needs at least 75% of the window's hourly samples to have both cloud cover and precipitation probability. “Clear skies” when mean cloud cover ≤ 25% and the maximum hourly precipitation probability ≤ 20%; “Partly cloudy” when mean cloud cover ≤ 60% and the maximum ≤ 40%; otherwise “Stay inside”. Limits are inclusive, and the maximum (not the average) precipitation probability is used. Dew warning when the smallest temperature − dew-point spread in the window is ≤ 3.0 °C; the forecast dew point is preferred, with the Magnus formula (`a = 17.62`, `b = 243.12 °C`) used only when it is missing; with too few usable hours, dew risk is unavailable, never “no risk”. The verdict is guidance, not a guarantee of sky quality.

- Larger approved facts database replaces the handoff's original approximately-50-fact/seven-target assumption.
- `facts.json` uses a versioned root object, unique IDs, exact target labels from the approved dataset, category, and text.
- Facts source migration (confirmed by the owner for P6, Option A). The approved `facts.json`, committed to the repository since `ee233b7`, was a plain array of 165 `{ target, category, text }` records with no ids. The owner approved a one-time migration: wrap it as `{ "version": 1, "facts": [...] }` and give each record a permanent id, the target's slug plus a three-digit sequence number within that target in file order (for example `moon-001`, `pleiades-m45-001`, `general-001`). Every `target`, `category`, and `text` value and the record order are preserved exactly; nothing is added, removed, rewritten, or reclassified, and there are still 165 facts. Ids are stored in the file, not generated at runtime. Details and the integrity check: `DATA_SCHEMAS.md` §2.
- Include the proposed deep-sky-object catalog in V1.
- Support two user-selected reference modes: independently established True North (absolute AZ/ALT) or a recommended celestial object that the user physically centers and confirms (relative delta-AZ/delta-ALT).
- Support object-to-object hopping by letting the user make a reached target the next reference. The app never detects or tracks the telescope.
- UI should be simple, modern, polished, and approachable; explain technical terms in an in-app Help/glossary section.
- User has an existing GitHub repository and will work in its root folder through VS Code/Claude Code.
- Vercel production deployment should run automatically when the production branch (`main`) is updated.
- Use fixed reference coordinates for development tests; do not embed the user's home coordinates in source code.
- Observing-location time zone (decided before P1): use the phone/browser's IANA time zone as a provisional fallback, label it explicitly as the device time zone, and let the user manually specify the observing location's IANA time zone. Never silently imply that the device time zone is verified for the observing location. A manual zone persists with the location, is reset to the device fallback when the coordinates are replaced, and is never overwritten by any later automatic resolver; a later approved resolver may replace only the provisional device value. No zone is inferred from coordinates or fetched from a network service. Details: `DATA_SCHEMAS.md` §5.1.
- No runtime AI, no backend, no local server dependency, no framework, and no build step.
- P7 choices (as built; details in `PROJECT_SPEC.md` §4.13 and §6). Owner review is welcome on any of these:
  - The P2 development diagnostic was removed entirely rather than kept behind a flag.
  - The update prompt is a banner in the page with **Reload** and **Later**; **Later** hides it until a newer version arrives. When the user returns to the app it checks for a new version at most once an hour.
  - Browsers that name a zero-offset zone “GMT+0” have it shown as “GMT”; this is display text only.
- P8 Night Sky Chart: the owner approved the feature direction, a dedicated, locally generated, offline Sky Map with local picture export, as a future phase after P7 (`PROJECT_SPEC.md` §9, `BUILD_PHASES.md` P8). The implementation choices are still open; see “Before P8” above.
- P5 catalog and alignment choices (as built; details in `DATA_SCHEMAS.md` §3–§4 and `docs/CATALOG_SOURCES.md`):
  - **Catalog contents.**
    - Constellations are represented by one real guide star (`anchorStar`).
    - M81 and M82 are separate entries.
    - The Double Cluster uses NGC 869's position and has `mag: null` (“visibility unassessed”), because no source gives one reliable value.
    - Catalog types are limited to star, constellation, nebula, cluster, and galaxy.
  - **Alignment Targets.** They are shown at the actual current instant: a reference can only be confirmed now, and confirming resets the selected time to Now. They are limited to objects of magnitude 4.0 or brighter, so Uranus and Neptune are no longer offered as they were in P3, and at most 8 are shown. Owner review is welcome on any of these.

## Items that do not block P0

- Exact home coordinates and elevation: the app supports user-entered/GPS location; development uses fixed test fixtures.
- Magnetic declination is relevant only when the user chooses True North mode and uses a magnetic compass externally. Object-reference mode does not require a True North marker.
- Vercel project identifier/domain: connect the existing repository in Vercel and keep paths root-relative.
