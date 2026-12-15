// Generates SVG + PNG QR codes (tables 1..N for every dish) and print.html,
// then decodes every file and compares it with the expected URL.
// Usage: node tools/make-qr.mjs [baseUrl] [tables]
//   baseUrl defaults to the deployed GitHub Pages URL.
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { PNG } from 'pngjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const BASE = (process.argv[2] || process.env.BASE_URL || 'https://adrianleon51.github.io/qr-3d-menu-demo/').replace(/\/?$/, '/');
const TABLES = Number(process.argv[3] || 6);
const root = new URL('../', import.meta.url);
const dishes = JSON.parse(await readFile(new URL('dishes.json', root))).dishes;
await mkdir(new URL('qr/', root), { recursive: true });

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const items = [];
for (const d of dishes) {
  for (let t = 1; t <= TABLES; t++) {
    const url = `${BASE}?dish=${encodeURIComponent(d.id)}&table=${t}`;
    const name = `${d.id}-table-${t}`;
    const opts = { errorCorrectionLevel: 'M', margin: 4 };
    await writeFile(new URL(`qr/${name}.svg`, root), await QRCode.toString(url, { ...opts, type: 'svg', color: { dark: '#000000', light: '#ffffff' } }));
    await QRCode.toFile(new URL(`qr/${name}.png`, root).pathname, url, { ...opts, width: 800 });
    items.push({ d, t, url, name });
  }
}

// Verification: decode every PNG, and every SVG rasterised with sharp.
function decodeRGBA(data, w, h) { return jsQR(new Uint8ClampedArray(data), w, h)?.data ?? null; }
let bad = 0;
for (const { url, name } of items) {
  const png = PNG.sync.read(await readFile(new URL(`qr/${name}.png`, root)));
  const fromPng = decodeRGBA(png.data, png.width, png.height);
  const raw = await sharp(await readFile(new URL(`qr/${name}.svg`, root)), { density: 300 }).resize(800).flatten({ background: '#fff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const fromSvg = decodeRGBA(raw.data, raw.info.width, raw.info.height);
  const ok = fromPng === url && fromSvg === url;
  if (!ok) { bad++; console.log(`FAIL ${name}\n  expected ${url}\n  png: ${fromPng}\n  svg: ${fromSvg}`); }
}
console.log(`${items.length - bad}/${items.length} QR codes (PNG and SVG) decode to the expected URL`);

// Printable sheet: one card per QR, 6 cards per A4 page. Uses the project's tokens (always the light theme, so it prints as ink on paper).
const cards = items.map(({ d, t, url, name }) => `
  <figure class="card">
    <img src="qr/${name}.svg" alt="QR code for ${esc(d.name)} at table ${t}" width="220" height="220">
    <figcaption>
      <span class="card__table md-typescale-display-small">Table ${t}</span>
      <span class="card__dish md-typescale-title-large">${esc(d.name)}</span>
      <span class="card__hint md-typescale-label-medium">Scan with your phone camera</span>
    </figcaption>
  </figure>`).join('\n');
await writeFile(new URL('print.html', root), `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Print QR codes | QR 3D Menu Demo</title>
<link rel="stylesheet" href="css/tokens.css?v=5">
<link rel="stylesheet" href="css/components.css?v=5">
<link rel="stylesheet" href="css/brand.css?v=5">
<style>
  .sheet { max-inline-size: 1100px; margin-inline: auto; padding: var(--md-sys-space-300) var(--md-sys-layout-margin); }
  .sheet h1 { margin: 0 0 var(--md-sys-space-100); }
  .note { margin: 0 0 var(--md-sys-space-300); max-inline-size: 60ch; color: var(--md-sys-color-on-surface-variant); overflow-wrap: anywhere; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--md-sys-space-200); }
  .card { margin: 0; padding: var(--md-sys-space-300) var(--md-sys-space-200); border: 1px solid var(--md-sys-color-outline-variant); text-align: center; break-inside: avoid; background: #fff; color: #000; }
  .card img { display: block; inline-size: 100%; max-inline-size: 220px; block-size: auto; margin-inline: auto; }
  .card figcaption { display: grid; gap: var(--md-sys-space-050); margin-block-start: var(--md-sys-space-150); }
  .card__dish { color: #000; }
  .card__hint { color: #444; letter-spacing: 0.04em; }
  @media print { .no-print { display: none; } .sheet { padding: 0; } .grid { grid-template-columns: repeat(2, 1fr); gap: var(--md-sys-space-150); } .card { padding: var(--md-sys-space-150); } .card img { max-inline-size: 180px; } body { background: #fff; } }
</style>
</head>
<body>
<main class="sheet">
  <div class="no-print">
    <h1 class="md-typescale-headline-large">QR codes for tables 1 to ${TABLES}</h1>
    <p class="note md-typescale-body-medium">Print this page (Ctrl/Cmd+P). Each card opens the dish for its table. Generated for ${esc(BASE)}</p>
  </div>
  <div class="grid">
${cards}
  </div>
</main>
</body>
</html>
`);
console.log(`wrote print.html and ${items.length * 2} files in qr/ for ${BASE}`);
process.exit(bad ? 1 : 0);
