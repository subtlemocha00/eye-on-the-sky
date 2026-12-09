# Data Schemas and Persistence Contracts

## 1. General rules

- JSON files are bundled static assets and must be usable offline after the first successful load.
- Validate data when it is loaded. Malformed individual records should be dropped with a `console.warn`; malformed top-level structures should produce a visible recoverable data error rather than a white screen.
- Do not generate or silently rewrite educational fact text.
- Keep IDs stable across edits so fact history and references remain predictable.

## 2. `facts.json`

The larger fact database in `facts.json` at the project root is authoritative for V1. The original handoff's approximately-50-fact / seven-target list is obsolete and must not be reintroduced. The file is committed to the repository (since commit `ee233b7`). It is not included in the separate documentation package.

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

### As built (P6)

**Migration.** Until P6 the approved file was a plain array of 165 `{ target, category, text }` records with no ids. The owner approved a one-time migration (Option A, `OPEN_DECISIONS.md`):

- The array was wrapped as `{ "version": 1, "facts": [...] }`.
- Each record received a permanent `id`: the target's slug, a hyphen, and a three-digit sequence number within that target, in file order. The slug is the target in lower case, with apostrophes removed, every other run of non-alphanumeric characters replaced by one hyphen, and no leading or trailing hyphen. Examples: `moon-001`, `pleiades-m45-001`, `bodes-galaxy-and-cigar-galaxy-m81-m82-001`, `general-025`.
- Every `target`, `category`, and `text` value and the record order are unchanged. Serialised in the original format without the ids, the content hashes to the P5 file's SHA-256 (`9e26bc0d4ee0f6a91b28de1327970e9abcdb638e934265507c4866a15d2f8d45`); `tests/facts.test.mjs` checks this.
- Ids are stored in the file, never generated at runtime. A new fact gets the next unused number for its target; an id is never reused or renumbered.

**Contents.** 165 facts in 15 targets: Moon, Jupiter, Saturn, Mars, Venus, Orion, `Pleiades (M45)`, `Andromeda Galaxy (M31)`, `Bode's Galaxy and Cigar Galaxy (M81/M82)`, `Hercules Globular Cluster (M13)`, `Ring Nebula (M57)`, `Dumbbell Nebula (M27)`, `Double Cluster (NGC 869/884)`, and `Double Stars (Albireo, Mizar/Alcor, Epsilon Lyrae)` have 10 each; `General` has 25. Categories: science 99, scale 32, kids 27, mythology 7. There is no Sun target.

**Validation** (`js/facts.js`, pure and non-mutating; each valid fact becomes a frozen copy):

- Top level: a plain object with `version` exactly `1` and a `facts` array. Anything else (including the old plain array) fails as a whole and shows a recoverable message; the rest of the app keeps working.
- `id`: lower-case letters, digits, and single hyphens, at most 80 characters.
- `target`: a non-blank string of at most 100 characters with no leading or trailing spaces. A target whose comparison key is `sun` is rejected: the Sun never receives a fact.
- `category`: exactly one of `science`, `mythology`, `scale`, `kids`.
- `text`: a non-blank string of at most 600 characters with no leading or trailing spaces.
- Values are never coerced. An invalid record is dropped and reported with `console.warn` by index, id, and reason, never its text. When an `id` appears more than once, every copy is dropped. Other fields are ignored.
- Facts load in the background from `./facts.json`, and from the offline cache after the first visit. Network, HTTP, JSON, schema, and 10-second timeout failures resolve with a reason and never throw.

**Matching.** Targets are matched by a comparison key: Unicode NFC, trimmed, runs of spaces collapsed to one, lower case. The key is used only for matching; labels are shown exactly as written. Labels that differ only in case or spacing share one pool, labelled by the first one in the file.

**Subjects and the fallback chain** (`js/fact-selection.js`):

- Exact target: for the Moon and planets, the body's name; for a catalog object, its `factTarget`, otherwise its `name`.
- Constellation: the catalog object's `constellation`. The Moon and planets have none.
- Then `General`. A pool that is missing or empty is skipped. If no pool in the chain has a fact, the display says there is no fact to show; it is never blank.
- No catalog mapping was changed in P6. With the approved data, 16 objects resolve to their exact target, 3 to their constellation (Rigel, Betelgeuse, and the Orion Nebula, to Orion), and the other 32 to `General`.
- The Sun is rejected as a subject and as a label at every level, so no request can produce a Sun fact. Approved fact texts may still mention the Sun in comparisons.

**Dashboard subject.** The highest entry in the sky snapshot at the selected instant that is above the horizon (altitude > 0), is not the Sun, and is not hidden by the light-pollution filter. Ties go to the earlier list order, then the id. With no such entry (or no location), the fact comes from `General` directly. The subject is chosen by this fixed rule; only the fact within the pool is random.

**No repeats.** Within a pool, a fact is chosen uniformly at random from those not yet shown. When every fact in the pool has been shown, only that pool's history starts again, and the fact shown last is not chosen first (unless it is the only one). A one-fact pool therefore repeats only after it is used up. History ids that are not in the pool are ignored. The random source is injected, so tests use a seeded generator. The history is stored per pool under `eots.seenfacts.v1` (§5.4).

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

### As built (P5)

`catalog.json` holds 43 objects: 20 bright stars, 8 constellations (each represented by one real guide star), and 15 deep-sky objects, with M81 and M82 as separate entries. The source and retrieval date of every value are in `docs/CATALOG_SOURCES.md`. `js/catalog.js` loads and validates it.

- **Types.** The catalog accepts only `star`, `constellation`, `nebula`, `cluster`, and `galaxy`. The Moon and planets always come from the engine, so the `planet` and `moon` types listed above are not accepted. An entry whose `id` or `name` is the Sun, Moon, Earth, a planet, or Pluto is rejected.
- **`anchorStar`** (string or null). This field is added in P5. It is required, and non-empty, for `type: "constellation"`: it names the real star whose position, magnitude, and parallax the entry carries (for example `"Alnilam (ε Orionis)"` for Orion). It must be null or absent for every other type. A constellation is never given an invented centre.
- **Required presence.** `mag`, `constellation`, `telescope`, `nakedEye`, and `note` must be present. `mag` and `constellation` may be `null`. `factTarget`, `distanceLightYears`, and `anchorStar` may be absent, which is read as `null`. A missing or wrongly typed value is rejected, never coerced: a string `"2.1"` is not a magnitude, and a missing flag is not `false`.
- **Ranges.**
  - `id`: lower-case letters, digits, and single hyphens, at most 40 characters.
  - `name`: at most 80 characters, and `note`: at most 400. Both must be non-blank and have no leading or trailing spaces.
  - `raHours`: in [0, 24).
  - `decDeg`: in [−90, 90].
  - `mag`: in [−2, 20].
  - `distanceLightYears`: ≥ 1 (the engine's minimum).
- **Validation is non-mutating.** Each valid entry becomes a frozen copy that is recognised as a catalog object, and only these copies are accepted by the fixed-object calculations. An invalid entry is dropped and reported with `console.warn`. When an `id` appears more than once, **every** copy is dropped, so one entry never silently replaces another.
- **Top-level failures.** A wrong `version`, a missing `objects` array, invalid JSON, an HTTP error, or a network failure leaves the Moon and planets working. The sky card then says that the stars and deep-sky objects could not be loaded. The catalog is fetched in the background from `./catalog.json`, and from the offline cache after the first visit.

**Null magnitude.** `mag: null` means that no single reliable value exists. The Double Cluster is the only such entry: sources give a range or a photographic value. Such an object:

- is never hidden by the Bortle filter;
- is shown as “Visibility unassessed” in its details;
- shows “No single reliable magnitude” for its brightness;
- sorts after known magnitudes under “Brightest”;
- is never offered as an Alignment Target.

**`distanceLightYears: null`** is used for stars whose parallax error is 10% or more. For the calculation only, the engine is given 1000 light-years (`ASTRONOMY_CONTRACT.md` §9). Distances are not displayed.

## 4. Pointing-reference state (transient; not persisted)

The active pointing reference is runtime observing-session state, not a durable setting. Do not add it to `localStorage` or `facts.json`.

It is held only in memory by `js/pointing-reference.js` (a single variable inside `createReferenceStore()`), so a full reload always starts with no reference. The active value is one of:

```js
null                                   // no reference: relative directions are unavailable
{ mode: 'north', confirmedAtMs }       // True North, as confirmed by the user
{ mode: 'object', id, kind, body, azimuth, altitude, capturedAtMs }
```

| Field | Type | Meaning |
|---|---|---|
| `mode` | `'north'` or `'object'` | The reference mode. |
| `confirmedAtMs` | number | North mode: the confirmation instant, in epoch milliseconds. |
| `id` | string | Object mode: the stable id of the confirmed object: the body name in lower case (`'saturn'`) or the catalog `id` (`'capella'`). It is never an engine star slot. |
| `kind` | `'body'` or `'fixed'` | Object mode: `'body'` for the Moon or a planet from `OBSERVABLE_BODIES` (never the Sun); `'fixed'` for a validated catalog object. |
| `body` | string | Object mode: the confirmed object's display name (`'Saturn'`, `'Capella'`). |
| `azimuth` | number | Object mode: degrees in `[0, 360)`, the body's calculated azimuth at `capturedAtMs`. |
| `altitude` | number | Object mode: degrees above 0, the body's calculated altitude at `capturedAtMs`. |
| `capturedAtMs` | number | Object mode: the confirmation instant, in epoch milliseconds. |

- The value is frozen. A malformed value is treated as no reference.
- North mode uses the app's standard absolute azimuth/altitude coordinates.
- Object mode is valid only after the user confirms that the telescope is physically centered on that object. `azimuth` and `altitude` are captured once, at the actual confirmation instant, and are the **fixed mechanical direction** of the telescope. They are never recalculated as the object moves across the sky; only a new confirmation (including “I'm on this object — use as my reference”) replaces them.
- Targets are calculated for the selected instant and compared with the stored numbers using the signed shortest `deltaAz` and independent `deltaAlt` defined in `ASTRONOMY_CONTRACT.md` §5.
- Clear the active reference on a full page reload or a change of the saved coordinates or elevation. A time-zone-only change keeps it. Require a new explicit confirmation; never silently restore a prior object alignment.
- Candidate selection uses visible bright objects that are intended to be recognizable without the telescope. For fixed catalog objects, `nakedEye: true` is required. Dynamic planets and the Moon may also qualify. The Sun is never eligible. Rank candidates by practical visibility, brightness, and useful altitude; mark marginal low-altitude candidates clearly.
- As built (P5): the candidates are calculated at the actual current instant. They are:
  - the Moon and planets of magnitude 4.0 or brighter;
  - catalog entries with `type: "star"`, `nakedEye: true`, and a known `mag` of 4.0 or brighter.

  Each must be above the horizon. A candidate below 15° is marked low. The ranking is:
  1. targets at or above 15°, brightest first, then highest;
  2. low targets, highest first;
  3. ties broken by `id`.

  At most 8 are offered. Deep-sky objects and constellation guide stars are never offered. A reference is stored by stable `id` and plain numbers, so it is unaffected by later reuse of the engine's star slot.

## 5. Local storage keys

Use namespaced, versioned keys:

| Key | Contents |
|---|---|
| `eots.location.v1` | Latitude, longitude, elevation, acquisition source (`gps` or `manual`), timestamp, and the observing time-zone identifier with its provenance. See §5.1. |
| `eots.settings.v1` | Night-mode state, Bortle filter enabled state, Bortle class, and wake-lock enabled state. See §5.2. |
| `eots.weather.v1` | Last-good Open-Meteo response, fetch timestamp, and response time-zone metadata. See §5.3. |
| `eots.seenfacts.v1` | Session-scoped seen fact IDs grouped by target. See §5.4. |

### 5.1 Location record (`eots.location.v1`)

```json
{
  "latitude": 51.4779,
  "longitude": -0.0015,
  "elevationMeters": 46,
  "elevationKnown": true,
  "source": "manual",
  "timestamp": "2026-12-08T20:00:00.000Z",
  "timeZone": "Europe/London",
  "timeZoneSource": "manual"
}
```

| Field | Type | Rule |
|---|---|---|
| `latitude` | number | Required. Finite decimal degrees, inclusive range `[-90, 90]`; negative is south. |
| `longitude` | number | Required. Finite decimal degrees, inclusive range `[-180, 180]`; negative is west. |
| `elevationMeters` | number | Metres above sea level, finite, range `[-500, 9000]`. `0` when unknown. |
| `elevationKnown` | boolean | `false` when the elevation was left blank or GPS gave no plausible altitude, so the `0` m default is shown as unknown. |
| `source` | string | Required. How the coordinates were acquired: `gps` (a successful user-requested geolocation fix) or `manual` (entered or deliberately edited by the user, including an elevation-only edit). |
| `timestamp` | string | ISO 8601 UTC time the location was acquired or last edited. |
| `timeZone` | string or null | IANA Region/City identifier for the observing location, validated with `Intl.DateTimeFormat`. `null` when unset. |
| `timeZoneSource` | string or null | `device` (the browser's own zone, a provisional fallback), `manual` (entered by the user), or `null` when unset. |

`saved` is not stored as a source. It is a runtime display state only: a location loaded from storage at startup is shown as “Saved on this device”, together with its stored acquisition source.

Validation and fallbacks:

- Manual input is parsed as a plain decimal (`43.6532`, `-79.3832`, `+12`, `.5`). Empty required fields, non-numeric text, comma decimals, exponent notation, `NaN`, infinities, and out-of-range values are rejected with field-specific messages. Values are never clamped, wrapped, swapped, or repaired. A blank elevation means unknown and stores `0` with `elevationKnown: false`.
- A GPS fix is accepted only when latitude and longitude are valid. Its altitude is used only when it is a finite number in the elevation range; otherwise `0` with `elevationKnown: false`. Browser altitude is height above the WGS 84 ellipsoid and is treated as an approximation the user may edit.
- On load, a record without valid `latitude`, `longitude`, and `source` is not used; the app shows that the saved location could not be read and offers GPS and manual entry. An invalid elevation alone falls back to `0`/unknown, and an invalid time zone alone falls back to the device rule below; the coordinates are kept. Loading never rewrites the record.

Time-zone rules (owner decision; see `OPEN_DECISIONS.md`):

- A newly saved location takes the device zone from `Intl.DateTimeFormat().resolvedOptions().timeZone` as `timeZoneSource: "device"`. The interface labels it “Device time zone — provisional” and explains that it may differ from the observing location's zone.
- The user may enter an IANA Region/City identifier (for example `America/Toronto`). A valid entry is stored with `timeZoneSource: "manual"` and labelled “Observing time zone — set manually”. It takes precedence over the device zone.
- Fixed offsets are not accepted: `UTC`, `GMT`, `Etc/*`, and offset strings such as `UTC-5` or `+05:00` are rejected because they cannot follow daylight-saving changes. The identifier the user typed is stored (with letter case corrected), even where `Intl` reports a legacy canonical alias.
- If the browser cannot provide a valid Region/City zone, `timeZone` and `timeZoneSource` are `null`, the interface shows “Time zone not set”, and the user is asked to enter one. UTC is never assumed.
- Replacing the coordinates (new GPS fix or new manual latitude/longitude) returns the zone to the device fallback, because a manual zone may belong to the previous place. An edit that keeps the same latitude and longitude (for example elevation only) keeps the zone in effect.
- A future approved resolver (for example a forecast response's zone) may replace only a `device` value, recording its own documented provenance. It must never overwrite a `manual` value.
- Every observing-time display must format with `Intl.DateTimeFormat` and an explicit `timeZone` taken from this record, never the browser's implicit zone.

### 5.2 Settings record (`eots.settings.v1`)

```json
{ "nightMode": true, "bortleEnabled": false, "bortleClass": 4, "wakeLockEnabled": false }
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `nightMode` | boolean | `false` | Deep-red palette when `true`. |
| `bortleEnabled` | boolean | `false` | Set by the Bortle filter switch in Settings (P5). |
| `bortleClass` | integer or null | absent | When present, an integer `1`–`9` (or `null`). No class is invented. Set by the Bortle class control in Settings (P5). |
| `wakeLockEnabled` | boolean | `false` | Set by **Keep the screen on** in Settings (P7). It records the user's choice only; whether a lock is actually held is never stored. |

- Each known field is validated on its own; an invalid value falls back to its default without affecting the others.
- A write re-reads the record and changes only the requested field. Valid known fields and properties this version does not recognize are preserved; invalid known fields are dropped (their defaults already apply).
- Only deliberate changes are written. Fields that were never chosen are not filled in with defaults.
- The P0 record shape (`{"nightMode": true}`) is already valid under this schema; no migration is needed.
- `js/theme-boot.js` reads `nightMode` before first paint using the same rule (a plain object with `nightMode === true`); an automated test keeps the two readers consistent.

### 5.3 Weather record (`eots.weather.v1`)

The last good Open-Meteo forecast. Only a reply that passed full validation (`PROJECT_SPEC.md` §4.9) is saved; a failed, invalid, or timed-out request never changes it. Written by `js/weather-cache.js`, which writes only this key.

```json
{
  "version": 1,
  "fetchedAt": "2026-12-23T18:00:04.000Z",
  "request": { "latitude": 51.4779, "longitude": -0.0015, "elevationMeters": 46 },
  "query": "current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m&hourly=cloud_cover,precipitation_probability,precipitation,temperature_2m,relative_humidity_2m,dew_point_2m&temperature_unit=celsius&wind_speed_unit=kmh&precipitation_unit=mm&timeformat=unixtime&forecast_days=3",
  "response": {
    "latitude": 51.48, "longitude": 0, "elevation": 46, "timezone": "Europe/London",
    "current_units": { "time": "unixtime", "temperature_2m": "°C", "relative_humidity_2m": "%", "precipitation": "mm", "cloud_cover": "%", "wind_speed_10m": "km/h" },
    "current": { "time": 1798048800, "interval": 900, "temperature_2m": 7.5, "relative_humidity_2m": 81, "precipitation": 0, "cloud_cover": 12, "wind_speed_10m": 14.2 },
    "hourly_units": { "time": "unixtime", "cloud_cover": "%", "precipitation_probability": "%", "precipitation": "mm", "temperature_2m": "°C", "relative_humidity_2m": "%", "dew_point_2m": "°C" },
    "hourly": { "time": [1797984000, 1797987600], "cloud_cover": [10, null], "precipitation_probability": [5, 5], "precipitation": [0, 0], "temperature_2m": [6, 5.8], "relative_humidity_2m": [60, 62], "dew_point_2m": [-1, null] }
  }
}
```

(The `hourly` arrays are shortened here; a real record holds 72 hourly samples.)

| Field | Type | Rule |
|---|---|---|
| `version` | integer | `1`. Any other value is not used. |
| `fetchedAt` | string | ISO 8601 UTC time the reply was received, by the device clock. Used for the age label. |
| `request` | object | The coordinates the forecast was requested for: `latitude`, `longitude` (valid P1 ranges) and `elevationMeters` (a valid P1 elevation, or `null` when the location's elevation was unknown and none was sent). |
| `query` | string | The request variables, units, time format, and forecast length. A record whose `query` differs from the current one is ignored as incompatible. |
| `response` | object | Exactly the reply fields the app reads: `latitude`, `longitude`, `elevation`, `timezone`, `current_units`, `current`, `hourly_units`, and `hourly` restricted to the requested variables. `null` readings stay `null`. |

Rules:

- Every read validates the whole record again, including `response`, with the same rules as a live reply. A record that fails is reported as corrupt and not used; it is not rewritten or deleted.
- The record is used only when `request` matches the saved location's latitude, longitude, and known elevation exactly. A forecast for another place is never shown.
- The response's `timezone` is weather metadata only. It is never copied into `eots.location.v1`; it is used for weather times only when no observing zone is set, and labelled as the forecast service's zone.
- Saved data is always labelled with its download time and age. It is never called current or live.

### 5.4 Seen facts (`eots.seenfacts.v1`)

Written by `js/fact-history.js`, which writes only this key.

```json
{ "version": 1, "session": "0b6f1c9e-3d1a-4c55-9a43-8d1e2f7a6b10", "pools": { "jupiter": ["jupiter-007", "jupiter-003"], "general": ["general-012"] } }
```

| Field | Type | Rule |
|---|---|---|
| `version` | integer | `1`. Any other value is not used. |
| `session` | string | The observing session the history belongs to. |
| `pools` | object | One entry per pool, keyed by the target comparison key (§2): the ids shown in the current round, oldest first. |

- **Session scope.** The session id is kept in `sessionStorage` under `eots.session.v1`, which the browser clears when the app or tab is closed. A record whose `session` differs from the current one is ignored, and the next fact replaces it, so facts seen on an earlier night never hold back facts tonight. A reload keeps the session.
- Nothing is read or written, and no session id is created, until the first fact is asked for. The record is then read once; after that, the copy in memory is authoritative for the page, and each fact shown writes the whole record.
- A missing, corrupt, or wrong-version record gives an empty history; it is never repaired on read. Individual pools that are not arrays of valid ids are skipped.
- Without `sessionStorage`, each page load is its own session. Without `localStorage`, or when a write fails, the history lasts for the page only. Nothing throws, and nothing else is affected.

### Storage safety

- Wrap reads, parsing, writes, and serialization in `try/catch`.
- Validate the shape and ranges of all loaded values.
- Missing or corrupt settings fall back to safe defaults.
- Corrupt cached weather is ignored and treated as unavailable.
- A failed storage operation must not prevent the app from loading or calculating the sky.
- Each key is read, validated, and written independently: a corrupt location never discards valid settings, and vice versa. Saving a location writes only `eots.location.v1`; saving a setting writes only `eots.settings.v1`.
- When a write fails, the change still applies for the current session and the interface says plainly that it could not be saved on this device.
- Never persist the actual GPS permission state as if it were a location source; store only the location and its acquisition source.
- An app update changes only Cache Storage. The service worker never reads, migrates, or clears any key above, so location, settings, the weather record, and seen facts carry over unchanged (verified for the P6 `eots-shell-v7` → P7 `eots-shell-v8` upgrade, and the P7 `eots-shell-v8` → P8 `eots-shell-v9` upgrade). The Sky Map (P8) reads the location and settings and writes no key.

## 6. Initial safe defaults

These defaults are proposed to ensure first-load behavior is predictable; they can be refined before the relevant implementation phase:

- Default visual theme: near-black dark interface.
- Deep-red night mode: off until enabled by the user.
- Bortle filter: off until the user enables it and chooses a class.
- Wake lock: off until explicitly enabled.
- Unknown elevation: 0 metres.
- No saved location: show setup instructions and allow manual entry; do not invent coordinates.

## 7. Sky Map data (P8)

There are two bundled, read-only files, served from the app root and precached by the service worker. They are made by `tools/build-sky-map-data.mjs` from pinned sources; provenance, licences, and the selection rule are in `docs/SKY_MAP_DATA_SOURCES.md`.

The app never writes them, and nothing about the Sky Map is stored. They are separate from `catalog.json`, which is unchanged: the new stars are not catalog objects and never appear in the sky list.

### `sky-stars.json`

```json
{
  "version": 1,
  "source": "HYG Stellar Database v4.4, astronexus (codeberg.org/astronexus/hyg), commit 53e3df…; subset and conversion by Eye on the Sky",
  "license": "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)",
  "stars": [
    {"hip": 32349, "raHours": 6.752481, "decDeg": -16.71612, "mag": -1.44, "distanceLightYears": 8.6, "catalogId": "sirius"},
    {"hip": 89341, "raHours": 18.229392, "decDeg": -21.05883, "mag": 3.84, "distanceLightYears": null}
  ]
}
```

The file holds 555 stars, sorted by magnitude and then Hipparcos number.

| Field | Rule |
|---|---|
| `hip` | Integer 1–120416, the Hipparcos number. Unique. |
| `raHours` | Number in [0, 24), J2000. |
| `decDeg` | Number in [−90, 90], J2000. |
| `mag` | Number in [−2, 20], apparent visual magnitude. |
| `distanceLightYears` | Required. Either `null` (unknown; 1000 ly is used for the calculation only) or a number ≥ 1. |
| `catalogId` | Optional. The `id` of the P5 `type: "star"` catalog entry for the same star. Unique. |

### `sky-constellations.json`

```json
{
  "version": 1,
  "source": "Stellarium sky culture “modern”, Stellarium's team (github.com/Stellarium/stellarium), commit aadc38f…; subset by Eye on the Sky",
  "license": "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)",
  "constellations": [
    {"abbr": "And", "name": "Andromeda", "lines": [[677, 3092, 5447], [9640, 5447, 4436, 3881]]}
  ]
}
```

The file holds 53 figures and 546 segments.

| Field | Rule |
|---|---|
| `abbr` | The IAU three-letter abbreviation (`/^[A-Z][A-Za-z]{2}$/`). Unique. |
| `name` | The Latin name, non-blank, at most 40 characters. |
| `lines` | A non-empty list of polylines. Each is at least two Hipparcos numbers; consecutive numbers are joined. Every number must be a star in `sky-stars.json`. |

### Validation (`js/sky-map-data.js`)

Validation is strict, non-coercing, and non-mutating, as for the catalog.

- **Unknown fields.** A field outside the tables above invalidates the record.
- **No coercion.** A string `"1.5"` is not a number. A missing `distanceLightYears` is invalid, not `null`.
- **Frozen copies.** Valid records become frozen copies. Only those copies are accepted by `skyMapStarPositions`.
- **Invalid records** are dropped and reported with `console.warn`.
- **Duplicates.** When a `hip`, `catalogId`, or `abbr` appears more than once, every copy is dropped.
- **Incomplete figures.** A figure with any endpoint missing from the validated stars is dropped whole, so no half-drawn pattern appears.

**File-level failures.** These are a wrong `version`, a missing `source` or `license`, a missing list, invalid JSON, an HTTP error, a network failure, or a 10-second timeout.

- For the star file, any of these means no chart is drawn. The view says why, and the rest of the app is unaffected.
- For the figures file, the stars are still drawn, without lines, and a note says so.
