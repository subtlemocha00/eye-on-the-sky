// Builds the Sky Map's bundled data, sky-stars.json and sky-constellations.json, from two
// pinned third-party sources. A one-off data step, run by hand with Node (no packages); the app
// never runs or loads this file. Provenance, licences, and the download commands:
// docs/SKY_MAP_DATA_SOURCES.md.
//
// Usage: node tools/build-sky-map-data.mjs <hyg_v44.csv.gz> <modern/index.json>
//
// Both inputs are checked against the SHA-256 recorded below, so the output can only be
// rebuilt from exactly the documented source versions.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const SOURCES = Object.freeze({
  hyg: {
    title: 'HYG Stellar Database v4.4',
    file: 'data/hyg/CURRENT/hyg_v44.csv.gz',
    commit: '53e3df311869e813ace5f1ad2ec4ce909f13256c',
    sha256: '00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d',
  },
  lines: {
    title: 'Stellarium sky culture “modern”',
    file: 'skycultures/modern/index.json',
    commit: 'aadc38ffad330b04c88a522937be1d35c2ed6c16',
    sha256: '1f2f5ffd6c9e25a7d0dcfdbf1f756e2db03dd3b8ed4ec016a2839b09f6b0fe1e',
  },
});

/** Every star this bright is included, whether or not a figure uses it. */
export const FIELD_STAR_MAX_MAG = 3.0;
/** A figure is included whole when its brightest star is at least this bright. */
export const FIGURE_BRIGHTEST_MAX_MAG = 3.0;
/** A P5 named star is linked to the HYG star within this separation. */
const CATALOG_MATCH_ARCSEC = 5;
/** parsecs → light-years (IAU: 1 pc = 648000/π au; 1 ly = 63241.077 au). */
const LY_PER_PARSEC = 3.261563777;

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function requireHash(buffer, source) {
  const actual = sha256(buffer);
  if (actual !== source.sha256) {
    throw new Error(`${source.title}: SHA-256 ${actual} does not match the documented ${source.sha256}.`);
  }
}

// RFC 4180 fields: quoted fields may contain commas; HYG has no embedded quotes or newlines.
function csvFields(line) {
  const out = [];
  let current = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(current);
      current = '';
    } else current += ch;
  }
  out.push(current);
  return out;
}

function number(text, name, hip) {
  const value = Number(text);
  if (text.trim() === '' || !Number.isFinite(value)) throw new Error(`HIP ${hip}: ${name} is not a number (${JSON.stringify(text)}).`);
  return value;
}

const round = (value, places) => Number(value.toFixed(places));
const significant = (value, digits) => Number(value.toPrecision(digits));

function hygStars(gz) {
  const lines = gunzipSync(gz).toString('utf8').split(/\r?\n/).filter((line) => line !== '');
  const header = csvFields(lines[0]);
  const col = (name) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`HYG has no "${name}" column.`);
    return index;
  };
  const c = { hip: col('hip'), proper: col('proper'), ra: col('ra'), dec: col('dec'), dist: col('dist'), mag: col('mag'), rarad: col('rarad') };
  const byHip = new Map();
  for (const line of lines.slice(1)) {
    const f = csvFields(line);
    if (f[c.hip] === '' || f[c.proper] === 'Sol') continue; // the Sun (HYG id 0) has no HIP and is never used
    const hip = number(f[c.hip], 'hip', f[c.hip]);
    if (!Number.isInteger(hip) || hip < 1) throw new Error(`Invalid HIP ${f[c.hip]}.`);
    if (byHip.has(hip)) throw new Error(`HIP ${hip} appears twice in HYG.`);
    const ra = number(f[c.ra], 'ra', hip);
    // HYG gives ra in hours; rarad (radians) confirms the unit for every record used.
    if (Math.abs(ra * Math.PI / 12 - number(f[c.rarad], 'rarad', hip)) > 1e-6) throw new Error(`HIP ${hip}: ra is not in hours.`);
    byHip.set(hip, { hip, ra, dec: number(f[c.dec], 'dec', hip), dist: number(f[c.dist], 'dist', hip), mag: number(f[c.mag], 'mag', hip) });
  }
  return byHip;
}

function separationArcsec(raHoursA, decA, raHoursB, decB) {
  const r = Math.PI / 180;
  const cos = Math.sin(decA * r) * Math.sin(decB * r)
    + Math.cos(decA * r) * Math.cos(decB * r) * Math.cos((raHoursA - raHoursB) * 15 * r);
  return (Math.acos(Math.min(1, Math.max(-1, cos))) / r) * 3600;
}

export function buildSkyMapData({ hygGz, linesJson, catalog }) {
  requireHash(hygGz, SOURCES.hyg);
  requireHash(linesJson, SOURCES.lines);
  const byHip = hygStars(hygGz);
  const culture = JSON.parse(linesJson.toString('utf8'));
  if (culture.id !== 'modern' || !Array.isArray(culture.constellations)) throw new Error('Not the Stellarium modern sky culture.');

  const figures = culture.constellations.map((entry) => {
    const abbr = entry.id.split(' ').pop();
    const lines = entry.lines.map((line) => line.map((hip) => {
      if (!byHip.has(hip)) throw new Error(`${abbr}: line endpoint HIP ${hip} is not in HYG.`);
      return hip;
    }));
    const hips = [...new Set(lines.flat())];
    return { abbr, name: entry.common_name.native, lines, brightest: Math.min(...hips.map((hip) => byHip.get(hip).mag)), hips };
  });
  const included = figures.filter((figure) => figure.brightest <= FIGURE_BRIGHTEST_MAX_MAG);

  const chosen = new Set();
  for (const star of byHip.values()) if (star.mag <= FIELD_STAR_MAX_MAG) chosen.add(star.hip);
  for (const figure of included) for (const hip of figure.hips) chosen.add(hip);

  // Link each P5 named star (type "star") to its HYG record, so the chart plots it once.
  const catalogIds = new Map();
  for (const object of catalog.objects.filter((o) => o.type === 'star')) {
    const near = [...chosen]
      .map((hip) => byHip.get(hip))
      .map((star) => ({ star, arcsec: separationArcsec(object.raHours, object.decDeg, star.ra, star.dec) }))
      .filter((m) => m.arcsec <= CATALOG_MATCH_ARCSEC);
    if (near.length !== 1) throw new Error(`Catalog star ${object.id}: ${near.length} HYG matches within ${CATALOG_MATCH_ARCSEC}″.`);
    catalogIds.set(near[0].star.hip, object.id);
  }

  const stars = [...chosen]
    .map((hip) => byHip.get(hip))
    .sort((a, b) => a.mag - b.mag || a.hip - b.hip)
    .map((star) => {
      const record = {
        hip: star.hip,
        raHours: round(star.ra, 6),
        decDeg: round(star.dec, 5),
        mag: round(star.mag, 2),
        distanceLightYears: star.dist >= 100000 ? null : significant(star.dist * LY_PER_PARSEC, 3),
      };
      if (catalogIds.has(star.hip)) record.catalogId = catalogIds.get(star.hip);
      return record;
    });

  const starsFile = {
    version: 1,
    source: `${SOURCES.hyg.title}, astronexus (codeberg.org/astronexus/hyg), commit ${SOURCES.hyg.commit}; subset and conversion by Eye on the Sky`,
    license: 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)',
    stars,
  };
  const linesFile = {
    version: 1,
    source: `${SOURCES.lines.title}, Stellarium's team (github.com/Stellarium/stellarium), commit ${SOURCES.lines.commit}; subset by Eye on the Sky`,
    license: 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)',
    constellations: included.map(({ abbr, name, lines }) => ({ abbr, name, lines })),
  };
  return {
    starsFile,
    linesFile,
    summary: {
      stars: stars.length,
      constellations: included.length,
      segments: included.reduce((n, f) => n + f.lines.reduce((m, l) => m + l.length - 1, 0), 0),
      excluded: figures.filter((f) => !included.includes(f)).map((f) => f.abbr),
      linkedCatalogStars: catalogIds.size,
    },
  };
}

// Compact but line-per-record JSON, so diffs stay readable.
function format(file, key) {
  const head = Object.entries(file).filter(([k]) => k !== key).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const rows = file[key].map((row) => `    ${JSON.stringify(row)}`);
  return `{\n${head.join(',\n')},\n  ${JSON.stringify(key)}: [\n${rows.join(',\n')}\n  ]\n}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [hygPath, linesPath] = process.argv.slice(2);
  if (!hygPath || !linesPath) {
    console.error('Usage: node tools/build-sky-map-data.mjs <hyg_v44.csv.gz> <modern/index.json>');
    process.exit(2);
  }
  const catalog = JSON.parse(readFileSync(`${ROOT}catalog.json`, 'utf8'));
  const { starsFile, linesFile, summary } = buildSkyMapData({ hygGz: readFileSync(hygPath), linesJson: readFileSync(linesPath), catalog });
  writeFileSync(`${ROOT}sky-stars.json`, format(starsFile, 'stars'));
  writeFileSync(`${ROOT}sky-constellations.json`, format(linesFile, 'constellations'));
  console.log(JSON.stringify(summary, null, 2));
}
