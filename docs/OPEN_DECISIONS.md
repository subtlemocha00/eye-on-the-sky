# Open Decisions and Required Inputs

Keep this file current. Do not silently invent values for an unresolved product decision.

## Required before the affected phase

### 1. Approved facts source file — source is already in the repository

The owner confirms that `facts.json` already exists in the project root and is currently uncommitted. Treat that file as the authoritative, approved fact source. It is intentionally not duplicated in this documentation package.

Before P6, Claude must inspect the actual `facts.json`, report its exact fact count, unique target labels, category counts, duplicate IDs, and schema compatibility. Preserve every approved fact's wording, target, and category. Do not regenerate, rephrase, reduce, expand, or overwrite the dataset. If its actual structure differs from `DATA_SCHEMAS.md`, stop and report the differences for approval before changing either the file or schema. Never fall back to the original handoff's seven-target/approximately-50-fact draft.

### 2. Numeric weather verdict thresholds — before P4

The handoff defines the three labels (“Clear skies”, “Partly cloudy”, “Stay inside”) and says to evaluate average evening cloud cover plus precipitation probability, but does not define the numeric thresholds. Agree on the thresholds before P4. Keep them as documented constants and test them with deterministic data. The verdict is guidance, not a guarantee of sky quality.

### 3. Observing-location time zone — before P1/P4

The app should display event times in the observing location's local time. Decide and document the fallback when manual coordinates are entered but the timezone cannot be resolved while offline. Do not silently mix device-local time and observing-location time.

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
- No runtime AI, no backend, no local server dependency, no framework, and no build step.

## Items that do not block P0

- Exact home coordinates and elevation: the app supports user-entered/GPS location; development uses fixed test fixtures.
- Magnetic declination is relevant only when the user chooses True North mode and uses a magnetic compass externally. Object-reference mode does not require a True North marker.
- Vercel project identifier/domain: connect the existing repository in Vercel and keep paths root-relative.
