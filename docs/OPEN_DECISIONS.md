# Open Decisions and Required Inputs

Keep this file current. Do not silently invent values for an unresolved product decision.

## Required before the affected phase

### 1. Approved facts source file — source is already in the repository

The owner confirms that `facts.json` already exists in the project root and is currently uncommitted. Treat that file as the authoritative, approved fact source. It is intentionally not duplicated in this documentation package.

Before P6, Claude must inspect the actual `facts.json`, report its exact fact count, unique target labels, category counts, duplicate IDs, and schema compatibility. Preserve every approved fact's wording, target, and category. Do not regenerate, rephrase, reduce, expand, or overwrite the dataset. If its actual structure differs from `DATA_SCHEMAS.md`, stop and report the differences for approval before changing either the file or schema. Never fall back to the original handoff's seven-target/approximately-50-fact draft.

P5 observation for P6 (read-only inspection, file unchanged): `facts.json` is currently a bare JSON array of 165 facts, not the versioned root object that `DATA_SCHEMAS.md` §2 describes. P5 only checks that each catalog `factTarget` is one of its existing target labels. The structural difference is left for the P6 report and approval.

Item 2 (numeric weather verdict thresholds) was confirmed by the owner for P4 and is now listed under Confirmed decisions.

## Confirmed decisions

- Weather verdict and dew thresholds (confirmed for P4; constants in `js/outlook.js`, details in `PROJECT_SPEC.md` §4.9): the evening window is astronomical dusk to the following local midnight, `[dusk, midnight)`, in the observing time zone. A verdict needs at least 75% of the window's hourly samples to have both cloud cover and precipitation probability. “Clear skies” when mean cloud cover ≤ 25% and the maximum hourly precipitation probability ≤ 20%; “Partly cloudy” when mean cloud cover ≤ 60% and the maximum ≤ 40%; otherwise “Stay inside”. Limits are inclusive, and the maximum (not the average) precipitation probability is used. Dew warning when the smallest temperature − dew-point spread in the window is ≤ 3.0 °C; the forecast dew point is preferred, with the Magnus formula (`a = 17.62`, `b = 243.12 °C`) used only when it is missing; with too few usable hours, dew risk is unavailable, never “no risk”. The verdict is guidance, not a guarantee of sky quality.

- Larger approved facts database replaces the handoff's original approximately-50-fact/seven-target assumption.
- `facts.json` uses a versioned root object, unique IDs, exact target labels from the approved dataset, category, and text.
- Include the proposed deep-sky-object catalog in V1.
- Support two user-selected reference modes: independently established True North (absolute AZ/ALT) or a recommended celestial object that the user physically centers and confirms (relative delta-AZ/delta-ALT).
- Support object-to-object hopping by letting the user make a reached target the next reference. The app never detects or tracks the telescope.
- UI should be simple, modern, polished, and approachable; explain technical terms in an in-app Help/glossary section.
- User has an existing GitHub repository and will work in its root folder through VS Code/Claude Code.
- Vercel production deployment should run automatically when the production branch (`main`) is updated.
- Use fixed reference coordinates for development tests; do not embed the user's home coordinates in source code.
- Observing-location time zone (decided before P1): use the phone/browser's IANA time zone as a provisional fallback, label it explicitly as the device time zone, and let the user manually specify the observing location's IANA time zone. Never silently imply that the device time zone is verified for the observing location. A manual zone persists with the location, is reset to the device fallback when the coordinates are replaced, and is never overwritten by any later automatic resolver; a later approved resolver may replace only the provisional device value. No zone is inferred from coordinates or fetched from a network service. Details: `DATA_SCHEMAS.md` §5.1.
- No runtime AI, no backend, no local server dependency, no framework, and no build step.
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
