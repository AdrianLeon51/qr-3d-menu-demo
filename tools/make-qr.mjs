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

// Printable sheet: one card per QR, 6 cards per A4 page.
const cards = items.map(({ d, t, url, name }) => `
  <figure class="card">
    <img src="qr/${name}.svg" alt="QR code for ${esc(d.name)} at table ${t}" width="220" height="220">
    <figcaption><strong>Table ${t}</strong><span>${esc(d.name)}</span><small>Scan with your phone camera</small></figcaption>
  </figure>`).join('\n');
await writeFile(new URL('print.html', root), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Print QR codes | QR 3D Menu Demo</title>
<style>
  body { font: 16px/1.4 system-ui, sans-serif; margin: 1rem; color: #111; }
  h1 { font-size: 1.25rem; } .note { color: #444; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1rem; }
  .card { margin: 0; padding: 1rem; border: 2px solid #1f3d2b; border-radius: 12px; text-align: center; break-inside: avoid; }
  .card img { width: 100%; max-width: 220px; height: auto; }
  figcaption { display: grid; gap: .15rem; } figcaption strong { font-size: 1.6rem; } small { color: #444; }
  @media print { .note, h1 { display: none; } body { margin: 0; } .grid { grid-template-columns: repeat(2, 1fr); } }
</style>
</head>
<body>
<h1>QR codes for tables 1 to ${TABLES}</h1>
<p class="note">Print this page (Ctrl/Cmd+P). Each card opens the dish for its table. Generated for ${esc(BASE)}</p>
<main class="grid">
${cards}
</main>
</body>
</html>
`);
console.log(`wrote print.html and ${items.length * 2} files in qr/ for ${BASE}`);
process.exit(bad ? 1 : 0);
