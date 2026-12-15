// Renders a transparent poster image per dish from its GLB using headless Chromium.
// Usage: node tools/make-posters.mjs
import { chromium } from 'playwright';
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { start } from './serve.mjs';

const dishes = JSON.parse(await readFile(new URL('../dishes.json', import.meta.url))).dishes;
const server = await start(8123);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
page.on('console', m => m.type() === 'error' && console.log('console:', m.text()));
page.on('pageerror', e => console.log('pageerror:', e.message));

for (const d of dishes) {
  await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}model-viewer{width:800px;height:800px;--poster-color:transparent}</style>
    <script type="module" src="http://127.0.0.1:8123/vendor/model-viewer.min.js"></script>
    <model-viewer id="m" src="http://127.0.0.1:8123/${d.glb}" camera-orbit="0deg 75deg 125%" environment-image="neutral" shadow-intensity="1" shadow-softness="1" alt="poster render"></model-viewer>`);
  await page.waitForFunction(() => document.getElementById('m')?.loaded === true, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const png = await page.screenshot({ type: 'png', omitBackground: true }); // transparent: works on light and dark themes
  const out = new URL(`../${d.poster}`, import.meta.url).pathname;
  await writeFile(out, await sharp(png).webp({ quality: 82 }).toBuffer());
  console.log('poster', d.poster);
}
await browser.close();
server.close();
