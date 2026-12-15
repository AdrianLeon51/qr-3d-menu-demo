// Headless checks of the page. Usage: node tools/test-page.mjs [baseUrl]
import { chromium } from 'playwright';
import { start } from './serve.mjs';

const given = process.argv[2];
const server = given ? null : await start(8124);
const base = given || 'http://127.0.0.1:8124/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) fails++; };

async function open(query, { reducedMotion = 'no-preference', noWebgl = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.message));
  if (noWebgl) await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(base + query);
  return { page, errors, ctx };
}

for (const dish of ['avocado', 'pizza', 'burger']) {
  const { page, errors, ctx } = await open(`?dish=${dish}&table=4`);
  const t0 = Date.now();
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 30000 });
  check(`${dish}: model loaded`, true, `${Date.now() - t0} ms (local)`);
  check(`${dish}: title and table label`, (await page.textContent('#table-label')) === 'Table 4' && (await page.title()).length > 5);
  const attrs = await page.evaluate(() => { const m = document.querySelector('model-viewer'); return { cc: m.hasAttribute('camera-controls'), ar: m.hasAttribute('auto-rotate'), alt: m.getAttribute('alt'), ar2: m.hasAttribute('ar'), modes: m.getAttribute('ar-modes') }; });
  check(`${dish}: camera-controls, auto-rotate, alt, ar`, attrs.cc && attrs.ar && !!attrs.alt && attrs.ar2, attrs.modes);
  check(`${dish}: no console errors`, errors.length === 0, errors.join(' | '));
  if (dish === 'avocado') await page.screenshot({ path: process.env.SHOT || 'reports/page-mobile.png' });
  await ctx.close();
}

{ // default dish, no params
  const { page, ctx } = await open('');
  await page.waitForSelector('#dish-name');
  await page.waitForFunction(() => document.querySelector('#dish-name').textContent !== 'Loading dish…');
  check('default dish when no params', (await page.textContent('#dish-name')) === 'Fresh Avocado' && (await page.locator('#table-label').isHidden()));
  await ctx.close();
}
{ // bad params
  const { page, ctx } = await open('?dish=<img src=x onerror=alert(1)>&table=999');
  await page.waitForFunction(() => document.querySelector('#dish-name').textContent !== 'Loading dish…');
  check('unknown dish and bad table fall back safely', (await page.textContent('#dish-name')) === 'Fresh Avocado' && (await page.locator('#table-label').isHidden()) && (await page.locator('img[onerror]').count()) === 0);
  await ctx.close();
}
{ // reduced motion
  const { page, ctx } = await open('?dish=pizza', { reducedMotion: 'reduce' });
  await page.waitForSelector('model-viewer', { state: 'attached' });
  check('prefers-reduced-motion disables auto-rotate', !(await page.evaluate(() => document.querySelector('model-viewer').hasAttribute('auto-rotate'))));
  await ctx.close();
}
{ // no WebGL
  const { page, ctx } = await open('?dish=burger&table=2', { noWebgl: true });
  await page.waitForSelector('#fallback:not([hidden])');
  check('no WebGL: fallback message and static poster, no viewer', (await page.locator('model-viewer').count()) === 0 && (await page.locator('#poster').isVisible()));
  if (process.env.SHOT_FALLBACK) await page.screenshot({ path: process.env.SHOT_FALLBACK });
  await ctx.close();
}
{ // keyboard focus visibility
  const { page, ctx } = await open('?dish=avocado');
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true);
  const seen = [];
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => { const e = document.activeElement; return e ? e.tagName.toLowerCase() + (e.className ? '.' + e.className : '') : ''; })); }
  check('tab order reaches viewer and nav links', seen.some(s => s.startsWith('model-viewer')) && seen.some(s => s.startsWith('a')), seen.join(' > '));
  await ctx.close();
}
await browser.close();
server?.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
