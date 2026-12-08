// Loads the exact Astronomy Engine browser file that index.html pins (same URL, same
// Subresource Integrity hash) into this Node process as globalThis.Astronomy, the way the
// browser's classic <script> exposes it. The verified file is kept in the OS temp folder
// so later runs work offline; a file whose hash does not match is never used.

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInThisContext } from 'node:vm';

const INDEX_HTML = new URL('../index.html', import.meta.url);

async function pinnedScript() {
  const html = await readFile(INDEX_HTML, 'utf8');
  const tag = html.match(/<script\s+src="(https:\/\/cdn\.jsdelivr\.net\/npm\/astronomy-engine@[^"]+)"[^>]*?integrity="(sha384-[^"]+)"/);
  if (tag === null) {
    throw new Error('index.html has no pinned Astronomy Engine <script> with an integrity hash.');
  }
  return { url: tag[1], integrity: tag[2] };
}

function sriHash(bytes) {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
}

async function verifiedBytes({ url, integrity }) {
  const digestHex = Buffer.from(integrity.slice('sha384-'.length), 'base64').toString('hex');
  const cachePath = join(tmpdir(), `eots-astronomy-engine-${digestHex.slice(0, 32)}.js`);

  try {
    const cached = await readFile(cachePath);
    if (sriHash(cached) === integrity) return cached;
  } catch {
    // Not cached yet.
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not download ${url}: HTTP ${response.status}.`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sriHash(bytes) !== integrity) {
    throw new Error(`${url} does not match the pinned integrity hash ${integrity}.`);
  }
  await writeFile(cachePath, bytes);
  return bytes;
}

let loading = null;

/** Installs and returns globalThis.Astronomy from the pinned, hash-verified file. */
export function loadAstronomyEngine() {
  loading ??= (async () => {
    const script = await pinnedScript();
    const bytes = await verifiedBytes(script);
    // Run in this realm (not a separate vm context) so Date objects pass the engine's
    // `instanceof Date` checks, exactly as they do in the browser.
    runInThisContext(bytes.toString('utf8'), { filename: script.url });
    if (typeof globalThis.Astronomy?.Observer !== 'function') {
      throw new Error('The pinned script did not expose the Astronomy global.');
    }
    return { engine: globalThis.Astronomy, ...script };
  })();
  return loading;
}
