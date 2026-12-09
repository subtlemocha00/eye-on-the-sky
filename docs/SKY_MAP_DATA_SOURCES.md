# Sky Map data sources

Provenance for the Sky Map's two bundled data files (schemas: `docs/DATA_SCHEMAS.md` §7):

- `sky-stars.json`: 555 background stars.
- `sky-constellations.json`: 53 constellation stick figures.

Both were made by a script (`tools/build-sky-map-data.mjs`) from two pinned third-party files. Nothing was typed by hand. Both sources were retrieved on **2026-12-09**.

`catalog.json` and `facts.json` were not changed. The new stars live only in `sky-stars.json`.

## Sources

### Star data

| | |
|---|---|
| Title | HYG Stellar Database v4.4 (`hyg_v44.csv.gz`) |
| Maintainer | astronexus, the primary developer named in the repository's ACKNOWLEDGMENTS.md (`codeberg.org/astronexus/hyg`) |
| Commit | `53e3df311869e813ace5f1ad2ec4ce909f13256c` |
| Path | `data/hyg/CURRENT/hyg_v44.csv.gz` |
| URL | `https://codeberg.org/astronexus/hyg/media/commit/53e3df311869e813ace5f1ad2ec4ce909f13256c/data/hyg/CURRENT/hyg_v44.csv.gz` |
| SHA-256 | `00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d` |
| Retrieved | 2026-12-09 |
| Licence | **CC BY-SA 4.0**. Stated in `data/hyg/CURRENT/LICENSE` and the repository README: “Versions since v4.0 are licensed as above (CC-BY-SA 4.0)” |

### Constellation figures

| | |
|---|---|
| Title | Stellarium sky culture “modern” (`index.json`) |
| Maintainer | Stellarium's team (`github.com/Stellarium/stellarium`) |
| Commit | `aadc38ffad330b04c88a522937be1d35c2ed6c16` |
| Path | `skycultures/modern/index.json` |
| URL | `https://raw.githubusercontent.com/Stellarium/stellarium/aadc38ffad330b04c88a522937be1d35c2ed6c16/skycultures/modern/index.json` |
| SHA-256 | `1f2f5ffd6c9e25a7d0dcfdbf1f756e2db03dd3b8ed4ec016a2839b09f6b0fe1e` |
| Retrieved | 2026-12-09 |
| Licence | **CC BY-SA 4.0** for text and data. Stated in `skycultures/modern/description.md`, section “License”: “Text and data: CC BY-SA 4.0”. Its illustrations are under the Free Art License; they are not used. |

`build-sky-map-data.mjs` checks both SHA-256 values before it reads anything. So the data can only be rebuilt from exactly these files.

## Why “modern”, and not the culture first suggested

The P8 prompt suggested the `western` culture from the separate `Stellarium/stellarium-skycultures` repository.

Its `description.md` (at commit `e9ba944fb5505d3596683498a60ff111592e2a44`) gives the licence only as “Text and data: CC BY-SA”, with no version. The prompt says not to import data whose rights are unclear.

Stellarium's main repository ships the same Western/IAU figures as the culture `modern`, and that culture states **CC BY-SA 4.0** explicitly. I compared the Hipparcos lines of the two, ignoring line-weight markers:

- 79 of the 88 figures are identical.
- 9 differ: CMa, Her, Hya, Mon, Ori, Psc, Ser, TrA, Vir. These are small revisions to the stick figures.

The `western_SnT` culture (Sky & Telescope figures) was not used. No artwork, illustration, or image of any kind was used.

## Fields used and how they were converted

**HYG**

The build uses these columns: `hip`, `ra`, `dec`, `dist`, `mag`, and `proper` (only to skip “Sol”). It also reads `rarad`, but only to check units.

- **Epoch and frame.** `ra` and `dec` are for epoch and equinox 2000.0, according to HYG's README. They are used as J2000, exactly as the P5 catalog is.
- **`raHours`.** HYG `ra` is in hours. For every record, the build checks that `ra` × π/12 equals `rarad` within 1e-6; any mismatch stops the build. Rounded to 6 decimals (about 0.05″).
- **`decDeg`.** HYG `dec` in degrees, rounded to 5 decimals (about 0.04″).
- **`mag`.** HYG apparent visual magnitude, rounded to 2 decimals.
- **`distanceLightYears`.** HYG `dist` (parsecs) × 3.261563777, to 3 significant figures.
  - HYG uses a value of 100000 or more to mean “missing or dubious parallax”. Those become `null`, and the calculation then uses the documented 1000 ly fallback (`docs/ASTRONOMY_CONTRACT.md` §9).
  - Three stars are `null`: HIP 89341, 54463, and 33165.
  - Distance only feeds a tiny parallax term in Astronomy Engine and is never shown.
- **The Sun.** HYG's id 0 (“Sol”) has no Hipparcos number and is skipped. No record without a Hipparcos number is used.
- **`catalogId`.** Each P5 named star (`type: "star"` in `catalog.json`) is linked to the one HYG star within 5″ of its catalog position. The build stops if there is not exactly one.
  - The 20 linked stars are drawn once, at their P5 catalog position, so a named star never appears twice.

**Stellarium**

The build uses these fields:

- `constellations[].id`: its last word is the IAU abbreviation;
- `common_name.native`: the Latin name;
- `lines`: lists of Hipparcos numbers.

Each line is a path: consecutive numbers are joined. Every endpoint must exist in HYG, or the build stops.

## Selection rule

1. **Figures.** A figure is included whole if its brightest star is magnitude 3.0 or brighter. That gives 53 of 88 figures with 546 segments.
   - The other 35 are dim figures: Ant, Aps, Cae, Cam, Cha, Cir, Cnc, Com, CrA, Crt, Del, Dor, Equ, For, Hor, Ind, Lac, LMi, Lyn, Men, Mic, Mon, Nor, Oct, Pic, Psc, Pyx, Ret, Scl, Sct, Sex, Sge, Tel, Vol, Vul.
2. **Stars.** The data holds every HYG star of magnitude 3.0 or brighter (177 stars), plus every star used by an included figure.
   - In total: **555 stars**, magnitude −1.44 (Sirius) to 6.65 (HIP 33165, a Canis Major figure star).
   - Six figure stars are fainter than 5.5. They are kept so that no included figure is drawn with a gap.

This is about 11% more than the suggested 300–500. The extra stars are the endpoints that complete familiar figures; dropping them would leave broken shapes. The file is 52 KB.

## Proper motion

Proper motion is not applied. Astronomy Engine 2.1.19's `DefineStar` takes a fixed J2000 position, and P5 made the same choice.

I measured the largest effect among the 555 stars using HYG's `pmra` and `pmdec`:

| Star | Shift by 2026 | Shift by 2050 |
|---|---|---|
| α Centauri (HIP 71681/71683) | 0.027° | 0.052° |
| 82 Eridani | 0.023° | 0.043° |
| Arcturus | 0.016° | 0.032° |

All of these are far below the 0.5° accuracy gate and below what the chart can show: 1° is about 4.9 of its 1000 units.

## Independent check

`tests/stellarium-skymap-reference.json` holds 37 positions written by Stellarium 26.3 itself (script `eots-p8.ssc`):

- named and background stars;
- one northern and one southern fixture;
- each star identified in Stellarium by its Hipparcos number.

The app's positions agree within 0.017°. The gate is 0.5°.

## Rebuilding

```sh
C=53e3df311869e813ace5f1ad2ec4ce909f13256c
curl -sSfL -o hyg_v44.csv.gz "https://codeberg.org/astronexus/hyg/media/commit/$C/data/hyg/CURRENT/hyg_v44.csv.gz"
S=aadc38ffad330b04c88a522937be1d35c2ed6c16
curl -sSfL -o modern_index.json "https://raw.githubusercontent.com/Stellarium/stellarium/$S/skycultures/modern/index.json"
node tools/build-sky-map-data.mjs hyg_v44.csv.gz modern_index.json
```

The script rewrites both files in the project root and prints a summary. A rebuild on 2026-12-09 reproduced the bundled files exactly. The tool is a one-off data step: the app never loads it and the service worker does not cache it.

## Attribution in the app

CC BY-SA 4.0 requires attribution and share-alike for adapted material.

- **Each file** names its source, commit, and licence in its own `source` and `license` fields.
- **Sky Map view.** A “Where the data comes from” card names both sources, the maintainers, and the licence, with links.
- **Exported pictures.** Every SVG and PNG carries three lines:
  1. the HYG credit;
  2. the Stellarium credit;
  3. “This picture is shared under CC BY-SA 4.0”.

  A picture made from this adapted data is offered under the same licence.
- **Owner's code.** The app's own code is not affected.
