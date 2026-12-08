# Open Decisions and Required Inputs

Keep this file current. Do not silently invent values for an unresolved product decision.

## Required before the affected phase

### 1. Approved facts source file — source is already in the repository

The owner confirms that `facts.json` already exists in the project root and is currently uncommitted. Treat that file as the authoritative, approved fact source. It is intentionally not duplicated in this documentation package.

Before P6, Claude must inspect the actual `facts.json`, report its exact fact count, unique target labels, category counts, duplicate IDs, and schema compatibility. Preserve every approved fact's wording, target, and category. Do not regenerate, rephrase, reduce, expand, or overwrite the dataset. If its actual structure differs from `DATA_SCHEMAS.md`, stop and report the differences for approval before changing either the file or schema. Never fall back to the original handoff's seven-target/approximately-50-fact draft.

### 2. Numeric weather verdict thresholds — before P4

The handoff defines the three labels (“Clear skies”, “Partly cloudy”, “Stay inside”) and says to evaluate average evening cloud cover plus precipitation probability, but does not define the numeric thresholds. Agree on the thresholds before P4. Keep them as documented constants and test them with deterministic data. The verdict is guidance, not a guarantee of sky quality.

## Confirmed decisions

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

## Items that do not block P0

- Exact home coordinates and elevation: the app supports user-entered/GPS location; development uses fixed test fixtures.
- Magnetic declination is relevant only when the user chooses True North mode and uses a magnetic compass externally. Object-reference mode does not require a True North marker.
- Vercel project identifier/domain: connect the existing repository in Vercel and keep paths root-relative.
