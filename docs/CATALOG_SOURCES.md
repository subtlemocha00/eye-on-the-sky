# Catalog sources

Provenance for every entry in `catalog.json` (schema: `docs/DATA_SCHEMAS.md` §3). Every
value below was retrieved on **2026-12-08** (Retrieved: 2026-12-08) and turned into `catalog.json` by a
script, not typed by hand. Only the editorial fields (names, notes, naked-eye/telescope
flags, fact targets) were written for this project.

## Sources

| Source | Used for | Identifier |
|---|---|---|
| SIMBAD astronomical database (CDS), Harvard CfA mirror | Positions of every entry; V magnitudes and parallaxes of stars and guide stars | `https://simbad.cfa.harvard.edu/simbad/sim-script`, query format `%COO(d;A;FK5;J2000;2000)` |
| NASA Hubble Messier Catalog / Hubble Caldwell Catalog pages | Apparent magnitude, distance, and constellation of each deep-sky object | `https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/…` (linked per row) |
| NGC 2000.0 (Sinnott 1988), VizieR VII/118 | Cross-check of deep-sky magnitudes only; no value copied from it | `https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=VII/118` |
| IAU constellation boundaries (via the star’s Bayer designation) | Constellation of each star | Bayer designation in the SIMBAD identifier |

The CDS SIMBAD endpoints returned HTTP 404 on the retrieval date, so the official CfA mirror
was used; it serves the same database.

## Frame, epoch, and conversions

- **Positions:** FK5/ICRS, equinox J2000.0, epoch J2000.0, exactly as requested from SIMBAD
  (`FK5;J2000;2000`). `raHours` = SIMBAD RA in degrees ÷ 15, rounded to 6 decimals
  (about 0.05″); `decDeg` rounded to 5 decimals (about 0.04″). Proper motion is not applied:
  the app uses J2000 positions. For the bright stars here, motion since 2000 is at most
  about 0.02° (Arcturus, 2.3″ a year), far inside the 0.5° accuracy target.
- **Magnitudes:** apparent visual (V) magnitudes. Stars: SIMBAD V. Deep-sky objects: NASA’s
  integrated apparent magnitude, because SIMBAD’s V for a nebula is often its central
  star’s (M57: 15.8, M27: 13.8), not the whole object.
- **Distances:** stars from SIMBAD parallax, `distance = 3261.563777 / parallax(mas)` light-years,
  to 3 significant figures, and only when the parallax error is under 10% (otherwise null).
  Deep-sky objects: NASA’s stated distance. Distances are a calculation input (a tiny
  parallax term in Astronomy Engine) and are not shown in the app; null uses 1000 ly
  for the calculation only (`docs/ASTRONOMY_CONTRACT.md` §9).
- **Constellation guide stars:** a constellation entry is the position, magnitude, and
  parallax of one real, named star in it (its `anchorStar`), never an invented centre.

## Editorial fields

- `nakedEye` for stars and guide stars: true (all are V 3.1 or brighter; the faintest is Albireo at 3.08).
  For deep-sky objects: true when NASA’s magnitude is 6.0 or brighter (M42, M31, M13, M45,
  M8, M22), and for the Double Cluster, which NASA’s Caldwell 14 page describes as
  “visible to the naked eye from a dark location”. M3, M11, and M15 (6.2–6.3) are
  telescope-only.
- `telescope`: true for every deep-sky object, and for the double stars Castor, Mizar,
  and Albireo, which a telescope splits. False for single stars and guide stars, where a
  telescope adds nothing the eye doesn’t show.
- `factTarget`: an exact existing target label from `facts.json`, read without changes,
  or null when no fact group covers the object.
- `note`: plain-language descriptions written for this project from the sources above.

## Approximations and open points

- **Double Cluster (`double-cluster`):** the position is NGC 869 (h Persei); NGC 884
  (χ Persei) lies about 0.46° east. `mag` is null because no source gives one
  reliable value (NASA: “5.3 to 6.1”; NGC 2000.0: photographic 4.0; SIMBAD: none), so the
  Bortle filter treats it as “visibility unassessed”.
- **M8:** SIMBAD gives its coordinate without a bibliographic reference.
- **M45:** cluster centres differ between catalogs; Stellarium’s centre is up to 0.28°
  from SIMBAD’s (`tests/stellarium-fixed-reference.json`), inside the 0.5° target.
- **Distance null** (parallax error 10% or more): Betelgeuse, Antares, Deneb, and the guide
  stars Alnilam (Orion), Sadr (Cygnus), and Algieba (Leo). 1000 ly is used for calculation only.

## Stars

| id | Name | Position (J2000) | Magnitude | Distance | Constellation |
|---|---|---|---|---|---|
| `sirius` | Sirius | [SIMBAD `alf CMa`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20CMa); coordinate ref. `2007A&A...474..653V` | SIMBAD V -1.46 (`2002yCat.2237....0D`) | 8.6 ly from SIMBAD parallax 379.21 ± 1.58 mas (`2007A&A...474..653V`) | Canis Major |
| `canopus` | Canopus | [SIMBAD `alf Car`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Car); coordinate ref. `2007A&A...474..653V` | SIMBAD V -0.74 (`2002yCat.2237....0D`) | 309 ly from SIMBAD parallax 10.55 ± 0.56 mas (`2007A&A...474..653V`) | Carina |
| `arcturus` | Arcturus | [SIMBAD `alf Boo`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Boo); coordinate ref. `2007A&A...474..653V` | SIMBAD V -0.05 (`2002yCat.2237....0D`) | 36.7 ly from SIMBAD parallax 88.83 ± 0.54 mas (`2007A&A...474..653V`) | Boötes |
| `vega` | Vega | [SIMBAD `alf Lyr`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Lyr); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.03 (`2002yCat.2237....0D`) | 25 ly from SIMBAD parallax 130.23 ± 0.36 mas (`2007A&A...474..653V`) | Lyra |
| `capella` | Capella | [SIMBAD `alf Aur`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Aur); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.08 (`1966CoLPL...4...99J`) | 42.8 ly from SIMBAD parallax 76.2 ± 0.46 mas (`2007A&A...474..653V`) | Auriga |
| `rigel` | Rigel | [SIMBAD `bet Ori`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=bet%20Ori); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.13 (`2002yCat.2237....0D`) | 863 ly from SIMBAD parallax 3.78 ± 0.34 mas (`2007A&A...474..653V`) | Orion |
| `procyon` | Procyon | [SIMBAD `alf CMi`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20CMi); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.37 (`2002yCat.2237....0D`) | 11.5 ly from SIMBAD parallax 284.56 ± 1.26 mas (`2007A&A...474..653V`) | Canis Minor |
| `betelgeuse` | Betelgeuse | [SIMBAD `alf Ori`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Ori); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.42 (`1966CoLPL...4...99J`) | null (parallax 6.55 ± 0.83 mas: error ≥ 10%); 1000 ly used for calculation only | Orion |
| `altair` | Altair | [SIMBAD `alf Aql`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Aql); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.76 (`2002yCat.2237....0D`) | 16.7 ly from SIMBAD parallax 194.95 ± 0.57 mas (`2007A&A...474..653V`) | Aquila |
| `aldebaran` | Aldebaran | [SIMBAD `alf Tau`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Tau); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.86 (`2002yCat.2237....0D`) | 66.6 ly from SIMBAD parallax 48.94 ± 0.77 mas (`2007A&A...474..653V`) | Taurus |
| `antares` | Antares | [SIMBAD `alf Sco`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Sco); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.91 (`2002yCat.2237....0D`) | null (parallax 5.89 ± 1 mas: error ≥ 10%); 1000 ly used for calculation only | Scorpius |
| `spica` | Spica | [SIMBAD `alf Vir`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Vir); coordinate ref. `2007A&A...474..653V` | SIMBAD V 0.97 (`2002yCat.2237....0D`) | 250 ly from SIMBAD parallax 13.06 ± 0.7 mas (`2007A&A...474..653V`) | Virgo |
| `pollux` | Pollux | [SIMBAD `bet Gem`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=bet%20Gem); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.14 (`2002yCat.2237....0D`) | 33.8 ly from SIMBAD parallax 96.54 ± 0.27 mas (`2007A&A...474..653V`) | Gemini |
| `fomalhaut` | Fomalhaut | [SIMBAD `alf PsA`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20PsA); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.16 (`2002yCat.2237....0D`) | 25.1 ly from SIMBAD parallax 129.81 ± 0.47 mas (`2007A&A...474..653V`) | Piscis Austrinus |
| `deneb` | Deneb | [SIMBAD `alf Cyg`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Cyg); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.25 (`2002yCat.2237....0D`) | null (parallax 2.31 ± 0.32 mas: error ≥ 10%); 1000 ly used for calculation only | Cygnus |
| `regulus` | Regulus | [SIMBAD `alf Leo`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Leo); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.4 (`2009ApJ...694.1085V`) | 79.3 ly from SIMBAD parallax 41.13 ± 0.35 mas (`2007A&A...474..653V`) | Leo |
| `castor` | Castor | [SIMBAD `alf Gem`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Gem); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.58 (`2014JAVSO..42..443M`) | 50.9 ly from SIMBAD parallax 64.12 ± 3.75 mas (`2007A&A...474..653V`) | Gemini |
| `polaris` | Polaris | [SIMBAD `alf UMi`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20UMi); coordinate ref. `2007A&A...474..653V` | SIMBAD V 2.02 (`2002yCat.2237....0D`) | 433 ly from SIMBAD parallax 7.54 ± 0.11 mas (`2007A&A...474..653V`) | Ursa Minor |
| `mizar` | Mizar | [SIMBAD `zet01 UMa`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=zet01%20UMa); coordinate ref. `2020yCat.1350....0G` | SIMBAD V 2.22 (`2000A&A...355L..27H`) | 81.1 ly from SIMBAD parallax 40.2133 ± 0.4623 mas (`2020yCat.1350....0G`) | Ursa Major |
| `albireo` | Albireo | [SIMBAD `bet01 Cyg`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=bet01%20Cyg); coordinate ref. `2020yCat.1350....0G` | SIMBAD V 3.08 (`2014JAVSO..42..443M`) | 363 ly from SIMBAD parallax 8.9816 ± 0.4474 mas (`2020yCat.1350....0G`) | Cygnus |

## Constellations (guide stars)

| id | Constellation | Guide star | Position (J2000) | Magnitude | Distance |
|---|---|---|---|---|---|
| `orion` | Orion | Alnilam (ε Orionis) | [SIMBAD `eps Ori`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=eps%20Ori); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.69 (`2002yCat.2237....0D`) | null (parallax 1.65 ± 0.45 mas: error ≥ 10%); 1000 ly used for calculation only |
| `ursa-major` | Ursa Major (Big Dipper) | Dubhe (α Ursae Majoris) | [SIMBAD `alf UMa`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20UMa); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.79 (`2002yCat.2237....0D`) | 123 ly from SIMBAD parallax 26.54 ± 0.48 mas (`2007A&A...474..653V`) |
| `cassiopeia` | Cassiopeia | Gamma Cassiopeiae | [SIMBAD `gam Cas`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=gam%20Cas); coordinate ref. `2007A&A...474..653V` | SIMBAD V 2.39 (`2002yCat.2237....0D`) | 549 ly from SIMBAD parallax 5.94 ± 0.12 mas (`2007A&A...474..653V`) |
| `cygnus` | Cygnus (Northern Cross) | Sadr (γ Cygni) | [SIMBAD `gam Cyg`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=gam%20Cyg); coordinate ref. `2007A&A...474..653V` | SIMBAD V 2.23 (`2002yCat.2237....0D`) | null (parallax 1.78 ± 0.27 mas: error ≥ 10%); 1000 ly used for calculation only |
| `leo` | Leo | Algieba (γ¹ Leonis) | [SIMBAD `gam01 Leo`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=gam01%20Leo); coordinate ref. `2002A&A...384..180F` | SIMBAD V 2.23 (`2002A&A...384..180F`) | null (no parallax); 1000 ly used for calculation only |
| `perseus` | Perseus | Mirfak (α Persei) | [SIMBAD `alf Per`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Per); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.79 (`2002yCat.2237....0D`) | 506 ly from SIMBAD parallax 6.44 ± 0.17 mas (`2007A&A...474..653V`) |
| `pegasus` | Pegasus | Markab (α Pegasi) | [SIMBAD `alf Peg`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=alf%20Peg); coordinate ref. `2007A&A...474..653V` | SIMBAD V 2.48 (`2002yCat.2237....0D`) | 133 ly from SIMBAD parallax 24.46 ± 0.19 mas (`2007A&A...474..653V`) |
| `sagittarius` | Sagittarius (the Teapot) | Kaus Australis (ε Sagittarii) | [SIMBAD `eps Sgr`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=eps%20Sgr); coordinate ref. `2007A&A...474..653V` | SIMBAD V 1.81 (`2002A&A...384..180F`) | 143 ly from SIMBAD parallax 22.76 ± 0.24 mas (`2007A&A...474..653V`) |

## Deep-sky objects

| id | Name | Type | Position (J2000) | Magnitude | Distance | Constellation |
|---|---|---|---|---|---|---|
| `m42` | Orion Nebula (M42) | nebula | [SIMBAD `M 42`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2042); coordinate ref. `2022A&A...661A..38P` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-42/) “4.0” | NASA “1,500 light-years” → 1500 ly | NASA: Orion |
| `m31` | Andromeda Galaxy (M31) | galaxy | [SIMBAD `M 31`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2031); coordinate ref. `2006AJ....131.1163S` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-31/) “3.1” | NASA “2.5 million light-years” → 2500000 ly | NASA: Andromeda |
| `m13` | Hercules Globular Cluster (M13) | cluster | [SIMBAD `M 13`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2013); coordinate ref. `2006AJ....131.1163S` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-13/) “5.8” | NASA “25,000 light-years” → 25000 ly | NASA: Hercules |
| `m45` | Pleiades (M45) | cluster | [SIMBAD `M 45`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2045); coordinate ref. `2021A&A...647A..19T` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-45/) “1.6” | NASA “445 light-years” → 445 ly | NASA: Taurus |
| `m57` | Ring Nebula (M57) | nebula | [SIMBAD `M 57`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2057); coordinate ref. `2020yCat.1350....0G` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-57/) “8.8” | NASA “2,000 light-years” → 2000 ly | NASA: Lyra |
| `double-cluster` | Double Cluster | cluster | [SIMBAD `NGC 869`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=NGC%20869); coordinate ref. `2021A&A...647A..19T` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-caldwell-catalog/caldwell-14/) “5.3 to 6.1” → null (a range, not one value) | NASA “7,500 light-years” → 7500 ly | NASA: Perseus and Cassiopeia |
| `m3` | M3 | cluster | [SIMBAD `M 3`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%203); coordinate ref. `2010AJ....140.1830G` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-3/) “6.2” | NASA “34,000 light-years” → 34000 ly | NASA: Canes Venatici |
| `m51` | Whirlpool Galaxy (M51) | galaxy | [SIMBAD `M 51`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2051); coordinate ref. `2006AJ....131.1163S` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-51/) “8.4” | NASA “31 million light-years” → 31000000 ly | NASA: Canes Venatici |
| `m81` | Bode’s Galaxy (M81) | galaxy | [SIMBAD `M 81`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2081); coordinate ref. `2020yCat.1350....0G` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-81/) “6.9” | NASA “11.6 million light-years” → 11600000 ly | NASA: Ursa Major |
| `m82` | Cigar Galaxy (M82) | galaxy | [SIMBAD `M 82`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2082); coordinate ref. `2006AJ....131.1163S` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-82/) “8.4” | NASA “12 million light-years” → 12000000 ly | NASA: Ursa Major |
| `m27` | Dumbbell Nebula (M27) | nebula | [SIMBAD `M 27`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2027); coordinate ref. `2020yCat.1350....0G` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-27/) “7.5” | NASA “1,200 light-years” → 1200 ly | NASA: Vulpecula |
| `m8` | Lagoon Nebula (M8) | nebula | [SIMBAD `M 8`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%208); coordinate ref. none given by SIMBAD | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-8/) “6.0” | NASA “5,200 light-years” → 5200 ly | NASA: Sagittarius |
| `m11` | Wild Duck Cluster (M11) | cluster | [SIMBAD `M 11`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2011); coordinate ref. `2021A&A...647A..19T` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-11/) “6.3” | NASA “6,200 light-years” → 6200 ly | NASA: Scutum |
| `m22` | M22 | cluster | [SIMBAD `M 22`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2022); coordinate ref. `2010AJ....140.1830G` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-22/) “5.1” | NASA “10,000 light-years” → 10000 ly | NASA: Sagittarius |
| `m15` | M15 | cluster | [SIMBAD `M 15`](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M%2015); coordinate ref. `2010AJ....140.1830G` | [NASA](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-15/) “6.2” | NASA “33,600 light-years” → 33600 ly | NASA: Pegasus |
