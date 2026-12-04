// Keys, trims, pads, and resizes raw images from art/raw into the outputs listed in art/generated-images.json, using Chromium canvas through @playwright/test. Run via `pnpm art:process`.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = resolve(WEB_ROOT, 'art/generated-images.json');

// Runs inside the browser page. Returns the encoded output as base64 and its byte length.
function runPipeline({ dataUrl, processing }) {
  const hex = (value) => {
    const n = Number.parseInt(value.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  function cornerAverage(px, w, h) {
    const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
    const sum = [0, 0, 0];
    for (const p of corners) {
      for (let c = 0; c < 3; c += 1) sum[c] += px[p + c];
    }
    return sum.map((v) => Math.round(v / corners.length));
  }

  function keyBackground(px, w, h, key, tolerance) {
    const visited = new Uint8Array(w * h);
    const stack = [];
    const isBackground = (i) => {
      const p = i * 4;
      if (px[p + 3] < 8) return true;
      const d = Math.hypot(px[p] - key[0], px[p + 1] - key[1], px[p + 2] - key[2]);
      return d <= tolerance;
    };
    const seed = (i) => {
      if (!visited[i] && isBackground(i)) {
        visited[i] = 1;
        stack.push(i);
      }
    };
    for (let x = 0; x < w; x += 1) {
      seed(x);
      seed((h - 1) * w + x);
    }
    for (let y = 0; y < h; y += 1) {
      seed(y * w);
      seed(y * w + w - 1);
    }
    while (stack.length > 0) {
      const i = stack.pop();
      px[i * 4 + 3] = 0;
      const x = i % w;
      if (x > 0) seed(i - 1);
      if (x < w - 1) seed(i + 1);
      if (i >= w) seed(i - w);
      if (i < w * (h - 1)) seed(i + w);
    }
  }

  return (async () => {
    const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const { width: w, height: h } = bitmap;

    const source = document.createElement('canvas');
    source.width = w;
    source.height = h;
    const sctx = source.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(bitmap, 0, 0);
    const image = sctx.getImageData(0, 0, w, h);
    const px = image.data;

    if (processing.keyBackground) {
      const key = processing.keyColor === 'auto' ? cornerAverage(px, w, h) : hex(processing.keyColor);
      keyBackground(px, w, h, key, processing.keyTolerance);
    }

    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (px[(y * w + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) {
      throw new Error('no visible pixels left after background keying');
    }
    if (!processing.trim) {
      x0 = 0;
      y0 = 0;
      x1 = w - 1;
      y1 = h - 1;
    }
    sctx.putImageData(image, 0, 0);

    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;
    const side = Math.round(Math.max(cw, ch) * (1 + (2 * processing.padPercent) / 100));
    const master = document.createElement('canvas');
    master.width = side;
    master.height = side;
    const mctx = master.getContext('2d');
    mctx.drawImage(source, x0, y0, cw, ch, Math.round((side - cw) / 2), Math.round((side - ch) / 2), cw, ch);

    const out = document.createElement('canvas');
    out.width = processing.size;
    out.height = processing.size;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    if (processing.fill) {
      octx.fillStyle = processing.fill;
      octx.fillRect(0, 0, processing.size, processing.size);
    }
    octx.drawImage(master, 0, 0, side, side, 0, 0, processing.size, processing.size);

    const encode = (type, quality) => {
      const url = out.toDataURL(type, quality);
      const base64 = url.slice(url.indexOf(',') + 1);
      return { base64, bytes: Math.floor((base64.length * 3) / 4) };
    };

    if (processing.format === 'png') {
      return { ...encode('image/png'), quality: null };
    }
    const qualities = [0.92, 0.88, 0.84, 0.8, 0.75, 0.7];
    let last = null;
    for (const quality of qualities) {
      last = { ...encode('image/webp', quality), quality };
      if (!processing.maxBytes || last.bytes <= processing.maxBytes) {
        return last;
      }
    }
    return last;
  })();
}

async function main() {
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  const requested = process.argv[2] ?? 'all';
  const entries = manifest.entries.filter(
    (entry) => entry.processing && (requested === 'all' || entry.id === requested),
  );
  if (entries.length === 0) {
    throw new Error(`no processable entry matches '${requested}'`);
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><body></body></html>');
    for (const entry of entries) {
      const rawPath = resolve(WEB_ROOT, entry.rawOutput);
      if (!existsSync(rawPath)) {
        console.warn(`${entry.id}: skipped, raw image ${entry.rawOutput} is missing (run art:generate ${entry.id})`);
        continue;
      }
      const raw = await readFile(rawPath);
      const dataUrl = `data:image/png;base64,${raw.toString('base64')}`;
      const result = await page.evaluate(runPipeline, { dataUrl, processing: entry.processing });
      const bytes = Buffer.from(result.base64, 'base64');
      const { maxBytes } = entry.processing;
      if (maxBytes && bytes.length > maxBytes) {
        throw new Error(`${entry.id}: ${bytes.length} bytes exceeds the ${maxBytes} byte budget`);
      }
      const outputPath = resolve(WEB_ROOT, entry.outputs[0].path);
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, bytes);
      entry.outputs[0].bytes = bytes.length;
      console.log(`${entry.id}: ${entry.outputs[0].path} (${bytes.length} bytes${result.quality === null ? '' : `, q${result.quality}`})`);
    }
  } finally {
    await browser.close();
  }

  const updated = { ...manifest, entries: manifest.entries.map((entry) => entries.find((e) => e.id === entry.id) ?? entry) };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
