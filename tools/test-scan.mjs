// Headless end-to-end tests for scan.html using a fake camera.
// Usage: node tools/test-scan.mjs [baseUrl]    (run `node tools/make-fake-camera.mjs` first)
import { chromium } from 'playwright';
import { start } from './serve.mjs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const cam = name => resolve(new URL(`../reports/fake-cam/${name}.y4m`, import.meta.url).pathname);
for (const n of ['static', 'moving', 'empty']) if (!existsSync(cam(n))) { console.error(`missing ${cam(n)}; run: node tools/make-fake-camera.mjs`); process.exit(2); }

const given = process.argv[2];
const server = given ? null : await start(8130);
const base = given || 'http://127.0.0.1:8130/';
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) fails++; };
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

async function session(video, query, { permission = true, shot, wait = 'seen', timeout = 25000 } = {}) {
  const args = [...GL];
  if (video) args.push('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${cam(video)}`);
  const browser = await chromium.launch({ args });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: permission ? ['camera'] : [] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + 'scan.html' + query);
  return { browser, page, errors };
}
const state = page => page.evaluate(() => window.__scanState && window.__scanState());
const maxErr = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

// 1. Page basics before the camera starts
{
  const { browser, page, errors } = await session(null, '?dish=pizza&table=2');
  await page.waitForSelector('#start-btn');
  await page.waitForSelector('#label:not([hidden])'); // set once dishes.json has loaded
  check('start screen: explains the limits and has a Start button', (await page.textContent('#start')).includes('not true AR') && (await page.locator('#start-btn').isVisible()));
  const backHref = await page.getAttribute('#back', 'href');
  check('back link keeps dish and table', backHref === 'index.html?dish=pizza&table=2', backHref);
  const lbl = await page.textContent('#label');
  check('label shows dish and table', lbl.includes('Pepperoni Pizza') && lbl.includes('Table 2'), JSON.stringify(lbl));
  check('camera does not start before the tap', (await page.evaluate(() => !document.getElementById('cam').srcObject)));
  check('no console errors on the start screen', errors.length === 0, errors.join(' | '));
  await browser.close();
}

// 2. Camera denied / unavailable
{
  const { browser, page } = await session(null, '?dish=burger', { permission: false });
  await page.waitForSelector('#start-btn:not([disabled])');
  await page.click('#start-btn');
  await page.waitForFunction(() => { const m = document.getElementById('start-msg'); return !m.hidden && !/^Starting/.test(m.textContent); }, null, { timeout: 15000 });
  const msg = await page.textContent('#start-msg');
  check('no camera permission: friendly message, page stays usable', /camera|permission|found/i.test(msg), msg);
  check('start button re-enabled after failure', !(await page.locator('#start-btn').isDisabled()));
  await browser.close();
}

// 3. Static feed: detection, pose and rendering for each detector
for (const detector of ['', '&detector=jsqr']) {
  const label = detector ? 'jsQR' : 'default detector';
  const { browser, page, errors } = await session('static', `?dish=pizza&table=1&debug=1${detector}`);
  await page.click('#start-btn');
  try { await page.waitForFunction(() => window.__scanState().seen && window.__scanState().appear > 0.95, null, { timeout: 25000, polling: 100 }); }
  catch { console.log((await page.textContent('#debug')) || ''); }
  await page.waitForTimeout(1500); // let the smoothing converge on the static pose
  const s = await state(page);
  check(`${label}: QR detected (${s.detector})`, s.detections > 3 && s.hasPose && s.seen, `detections ${s.detections}`);
  check(`${label}: follows the QR to its dish and table`, s.dish === 'avocado' && s.table === 3, `dish ${s.dish}, table ${s.table}`);
  check(`${label}: label updated`, (await page.textContent('#label')).includes('Table 3') && (await page.textContent('#label')).includes('Fresh Avocado'));
  check(`${label}: dish is visible`, s.visible);
  if (s.footprint && s.corners) {
    const e = maxErr(s.footprint, s.corners);
    check(`${label}: rendered footprint sits on the QR corners`, e < 10, `max error ${e.toFixed(1)} px (QR is about ${Math.round(Math.hypot(s.corners[1][0] - s.corners[0][0], s.corners[1][1] - s.corners[0][1]))} px wide)`);
  } else check(`${label}: footprint available`, false);
  if (shot(detector)) await page.screenshot({ path: shot(detector) });
  check(`${label}: no console errors`, errors.length === 0, errors.join(' | '));
  await browser.close();
}
function shot(detector) { return process.env.SHOTS ? `reports/scan-${detector ? 'jsqr' : 'default'}.png` : null; }

// 4. Moving feed: keeps tracking
{
  const { browser, page, errors } = await session('moving', '?dish=avocado&table=3&detector=jsqr');
  await page.click('#start-btn');
  await page.waitForFunction(() => window.__scanState().seen, null, { timeout: 25000, polling: 100 });
  await page.waitForTimeout(5000);
  const s = await state(page);
  check('moving feed: still tracking after 5 s', s.detections > 15 && s.seen, `detections ${s.detections}`);
  check('moving feed: no console errors', errors.length === 0, errors.join(' | '));
  await browser.close();
}

// 5. Feed with no QR: nothing is drawn
{
  const { browser, page } = await session('empty', '?dish=avocado');
  await page.click('#start-btn');
  try { await page.waitForSelector('#status:not([hidden])', { timeout: 20000 }); }
  catch (e) { console.log('  empty feed never reached the status line:', JSON.stringify(await page.evaluate(() => ({ msg: document.getElementById('start-msg').textContent, startHidden: document.getElementById('start').hidden, hasStream: !!document.getElementById('cam').srcObject, ready: document.getElementById('cam').readyState })))); }
  await page.waitForTimeout(3000);
  const s = (await state(page)) || {};
  check('no QR in view: no dish drawn, instruction shown', !!s && !s.hasPose && !s.visible && (await page.textContent('#status')).includes('Point the camera'), (await page.textContent('#status')));
  await browser.close();
}

// 6. Link from the main page and #scan forward
{
  const browser = await chromium.launch({ args: GL });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.goto(base + '?dish=burger&table=5');
  await page.waitForSelector('#scan-link');
  check('index.html links to the camera view with dish and table', (await page.getAttribute('#scan-link', 'href')).endsWith('scan.html?dish=burger&table=5'), await page.getAttribute('#scan-link', 'href'));
  await page.goto(base + '?dish=pizza&table=2#scan');
  await page.waitForURL(/scan\.html\?dish=pizza&table=2/);
  check('index.html#scan forwards to scan.html', true);
  await browser.close();
}

server?.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
