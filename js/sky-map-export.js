// Saving the Sky Map as a picture: the same self-contained SVG the app drew, or a PNG made from
// it on the device (SVG → image → canvas → PNG). Nothing is uploaded and no network is used.
// The browser pieces are passed in, so every failure path can be tested; each call resolves
// with an honest result and never rejects.

/** The first eight bytes of every PNG file. */
export const PNG_SIGNATURE = Object.freeze([137, 80, 78, 71, 13, 10, 26, 10]);

export function isPngSignature(bytes) {
  return bytes.length >= 8 && PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

/** The SVG file's text: an XML declaration and the document. */
export function svgFileText(svg) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`;
}

export const EXPORT_MESSAGES = Object.freeze({
  unsupported: 'This browser can’t save pictures from the app. You can take a screenshot of the chart instead.',
  svgFailed: 'The SVG picture couldn’t be saved on this device.',
  pngFailed: 'The PNG picture couldn’t be made on this device, perhaps because it ran short of memory. Try saving it as SVG instead.',
  saved: (name) => `Picture ready: ${name}. Your browser is saving it, usually to Downloads.`,
});

/** The real browser, for the app. */
export function browserExportEnv(doc = document) {
  return {
    supported: typeof URL.createObjectURL === 'function' && typeof HTMLAnchorElement !== 'undefined' && 'download' in HTMLAnchorElement.prototype,
    makeBlob: (parts, type) => new Blob(parts, { type }),
    createUrl: (blob) => URL.createObjectURL(blob),
    revokeUrl: (url) => URL.revokeObjectURL(url),
    async loadImage(url) {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    },
    makeCanvas(width, height) {
      const canvas = doc.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    },
    canvasToBlob: (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type)),
    async firstBytes(blob, count) {
      return new Uint8Array(await blob.slice(0, count).arrayBuffer());
    },
    download(url, name) {
      const link = doc.createElement('a');
      link.href = url;
      link.download = name;
      link.hidden = true;
      doc.body.append(link);
      link.click();
      link.remove();
    },
    // The browser keeps reading the file after click(), so the address is released later.
    later: (task) => setTimeout(task, 60_000),
  };
}

/**
 * @param {object} env browserExportEnv() or a stand-in.
 * @returns {{ supported: boolean, saveSvg(svg, baseName), savePng(svg, size, scale, baseName) }}
 *   Each save resolves to { ok: true, name, bytes } or { ok: false, reason, message }.
 */
export function createSkyMapExporter(env) {
  function handOver(blob, name) {
    const url = env.createUrl(blob);
    env.download(url, name);
    env.later(() => env.revokeUrl(url));
  }

  return {
    supported: env.supported === true,

    async saveSvg(svg, baseName) {
      if (env.supported !== true) return { ok: false, reason: 'unsupported', message: EXPORT_MESSAGES.unsupported };
      const name = `${baseName}.svg`;
      try {
        const blob = env.makeBlob([svgFileText(svg)], 'image/svg+xml');
        handOver(blob, name);
        return { ok: true, name, bytes: blob.size, message: EXPORT_MESSAGES.saved(name) };
      } catch {
        return { ok: false, reason: 'failed', message: EXPORT_MESSAGES.svgFailed };
      }
    },

    async savePng(svg, { width, height }, scale, baseName) {
      if (env.supported !== true) return { ok: false, reason: 'unsupported', message: EXPORT_MESSAGES.unsupported };
      const name = `${baseName}.png`;
      let sourceUrl = null;
      try {
        sourceUrl = env.createUrl(env.makeBlob([svgFileText(svg)], 'image/svg+xml'));
        const image = await env.loadImage(sourceUrl);
        const canvas = env.makeCanvas(Math.round(width * scale), Math.round(height * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('No canvas');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const png = await env.canvasToBlob(canvas, 'image/png');
        // Only a real PNG is offered: a missing blob or the wrong bytes is a failure.
        if (!png || png.type !== 'image/png' || !isPngSignature(await env.firstBytes(png, 8))) throw new Error('Not a PNG');
        handOver(png, name);
        return { ok: true, name, bytes: png.size, message: EXPORT_MESSAGES.saved(name) };
      } catch {
        return { ok: false, reason: 'failed', message: EXPORT_MESSAGES.pngFailed };
      } finally {
        if (sourceUrl !== null) env.revokeUrl(sourceUrl);
      }
    },
  };
}
