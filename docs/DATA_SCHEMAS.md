# Data Schemas and Persistence Contracts

## 1. General rules

- JSON files are bundled static assets and must be usable offline after the first successful load.
- Validate data when it is loaded. Malformed individual records should be dropped with a `console.warn`; malformed top-level structures should produce a visible recoverable data error rather than a white screen.
- Do not generate or silently rewrite educational fact text.
- Keep IDs stable across edits so fact history and references remain predictable.

## 2. `facts.json`

The larger fact database already present as `facts.json` in the project root is authoritative for V1. The original handoff's approximately-50-fact / seven-target list is obsolete and must not be reintroduced. The file is currently uncommitted; inspect it in place and preserve it. It is not included in the separate documentation package.

Use this versioned structure:

```json
{
  "version": 1,
  "facts": [
    {
      "id": "jup-001",
      "target": "Jupiter",
      "category": "science",
      "text": "A complete approved fact appears here."
    }
  ]
}
```

### Fields

| Field | Type | Requirement |
|---|---|---|
| `version` | integer | Required. Current schema version is `1`. |
| `facts` | array | Required. Contains the complete approved fact set. |
| `id` | string | Required, unique, stable identifier. |
| `target` | string | Required. Preserve the exact target label from the approved larger dataset. Do not restrict this to the seven labels in the old handoff. |
| `category` | string | Required. One of `science`, `mythology`, `scale`, or `kids`. |
| `text` | string | Required. Preserve approved wording; family-friendly and no more than three sentences per the original fact-generation requirements. |

The exact target labels and fact count must be read from the supplied approved dataset. Do not invent target names, normalize labels destructively, or create extra facts to fill a quota. Matching may use a normalized comparison key, but the original `target` value must be preserved in the data.

### Fact selection

1. When an object is selected, try facts matching its explicit `factTarget` mapping or canonical target label.
2. If there is no exact pool, try the object's constellation target when one is defined.
3. If there is still no pool, use `General`.
4. With no selected object, choose an eligible visible object using the agreed default (highest altitude) and apply the same fallback chain.
5. Never return an empty display. If a pool is empty, continue down the fallback chain.

### No-repeat behavior

- Track seen IDs separately for each target pool.
- Do not repeat a fact until every eligible fact in that target pool has been shown.
- Once a pool is exhausted, reset only that pool and continue.
- The requirement is session-scoped. Use a session identifier or `sessionStorage` in combination with the persisted namespaced state so IDs from a previous observing session do not suppress facts indefinitely.
- “Another one” must follow the same selection and no-repeat logic.

## 3. `catalog.json`

The catalog contains fixed stars, constellation anchors, and deep-sky objects. Solar-system bodies are calculated dynamically by Astronomy Engine and should not be duplicated as fixed objects.

Suggested structure:

```json
{
  "version": 1,
  "objects": [
    {
      "id": "m42",
      "name": "Orion Nebula",
      "type": "nebula",
      "raHours": 5.5881,
      "decDeg": -5.3911,
      "mag": 4.0,
      "constellation": "Orion",
      "telescope": true,
      "nakedEye": true,
      "note": "A short, accurate observing note.",
      "factTarget": "Orion"
    }
  ]
}
```

### Fields

| Field | Type | Requirement |
|---|---|---|
| `version` | integer | Required. Current schema version is `1`. |
| `objects` | array | Required. Fixed-object catalog. |
| `id` | string | Required, unique, stable machine identifier. |
| `name` | string | Required display name. |
| `type` | string | Required: `star`, `constellation`, `nebula`, `cluster`, `galaxy`, `planet`, or `moon`. Prefer fixed catalog entries for stars, constellation anchors, nebulae, clusters, and galaxies. |
| `raHours` | number | Required for fixed sky coordinates; J2000 right ascension in sidereal hours, range `[0, 24)`. |
| `decDeg` | number | Required for fixed sky coordinates; J2000 declination in degrees, range `[-90, 90]`. |
| `mag` | number or null | Apparent visual magnitude where known; lower values are brighter. |
| `constellation` | string or null | Associated constellation where applicable. |
| `telescope` | boolean | Required visibility flag for telescope suitability. |
| `nakedEye` | boolean | Required, independent visibility flag for naked-eye suitability. |
| `note` | string | Required short observing/educational note for the detail view. |
| `factTarget` | string or null | Optional explicit mapping to a fact target label when the catalog name does not match a target label. |
| `distanceLightYears` | number or null | Optional distance used by `DefineStar`; if unavailable, use the documented large-distance approximation in the astronomy contract. |

The example above is a schema illustration, not an instruction to accept its example magnitude or visibility flags without verification. Catalog coordinates, magnitudes, distances, notes, and visibility flags must be checked against reliable astronomy references before being treated as production data.

### V1 catalog scope

Include:

- Approximately 15 telescope-worthy deep-sky objects, using the handoff's proposed list as the baseline: M42, M31, M13, M45, M57, Double Cluster, M3, M51, M81/M82, M27, M8, M11, M22, and M15. Confirm whether combined entries such as M81/M82 are represented as separate objects in the actual schema.
- Approximately 20 bright named stars.
- Approximately 8 constellation anchors, including Orion.

The list above is a scope baseline, not a substitute for validating each catalog entry. Do not insert unsupported coordinates or notes.

## 4. Pointing-reference state (transient; not persisted)

The active pointing reference is runtime observing-session state, not a durable setting. Do not add it to `localStorage` or `facts.json`.

- North mode stores only the mode (`north`) and uses the app's standard absolute azimuth/altitude coordinates.
- Object mode stores the selected catalog/body identifier and the mode (`object`). It is valid only after the user confirms that the telescope is physically centered on that object.
- Compute the reference and target positions at the same observing location and selected instant. Use the signed shortest `deltaAz` and independent `deltaAlt` defined in `ASTRONOMY_CONTRACT.md`.
- Clear the active reference on a full page reload or observing-location change. Require a new explicit confirmation; never silently restore a prior object alignment.
- Candidate selection uses visible bright objects that are intended to be recognizable without the telescope. For fixed catalog objects, `nakedEye: true` is required. Dynamic planets and the Moon may also qualify. The Sun is never eligible. Rank candidates by practical visibility, brightness, and useful altitude; mark marginal low-altitude candidates clearly.

## 5. Local storage keys

Use namespaced, versioned keys:

| Key | Contents |
|---|---|
| `eots.location.v1` | Latitude, longitude, elevation, source (`saved`, `gps`, or `manual`), timestamp, and resolved time-zone identifier when available. |
| `eots.settings.v1` | Night-mode state, Bortle filter enabled state, Bortle class, and wake-lock enabled state. |
| `eots.weather.v1` | Last-good Open-Meteo response, fetch timestamp, and response time-zone metadata. |
| `eots.seenfacts.v1` | Session-scoped seen fact IDs grouped by target. |

### Storage safety

- Wrap reads, parsing, writes, and serialization in `try/catch`.
- Validate the shape and ranges of all loaded values.
- Missing or corrupt settings fall back to safe defaults.
- Corrupt cached weather is ignored and treated as unavailable.
- A failed storage operation must not prevent the app from loading or calculating the sky.
- Never persist the actual GPS permission state as if it were a location source; store only the location and its acquisition source.

## 6. Initial safe defaults

These defaults are proposed to ensure first-load behavior is predictable; they can be refined before the relevant implementation phase:

- Default visual theme: near-black dark interface.
- Deep-red night mode: off until enabled by the user.
- Bortle filter: off until the user enables it and chooses a class.
- Wake lock: off until explicitly enabled.
- Unknown elevation: 0 metres.
- No saved location: show setup instructions and allow manual entry; do not invent coordinates.
