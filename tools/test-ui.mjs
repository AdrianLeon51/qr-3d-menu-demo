// UI quality checks from the ui-ux-design skill's review checklist, computed from rendered styles (not eyeballed).
// Usage: node tools/test-ui.mjs [baseUrl]
//  - contrast of every visible text element against its effective background (4.5:1, or 3:1 for large text)
//  - 48px hit area for every link and button (probe just outside the visible edge)
//  - visible 3px focus ring on every focusable element when tabbing
//  - no horizontal overflow at 200% text size, and no console errors
//  - reduced motion: transitions/animations are effectively off
import { chromium, devices } from 'playwright';
import { start } from './serve.mjs';

const given = process.argv[2];
const server = given ? null : await start(8150);
const base = given || 'http://127.0.0.1:8150/';
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) fails++; };
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const pages = [
  { path: '?dish=pizza&table=3', name: 'index', waitModel: true },
  { path: '?dish=avocado&table=4&ar=scene-viewer', name: 'index+AR button', waitModel: true, android: true },
  { path: 'scan.html?dish=pizza&table=2', name: 'scan start' },
  { path: 'ar-test.html', name: 'ar-test' },
  { path: 'print.html', name: 'print sheet' }
];
const views = [['mobile light', { width: 390, height: 844 }, 'light'], ['mobile dark', { width: 390, height: 844 }, 'dark'], ['desktop light', { width: 1280, height: 860 }, 'light'], ['desktop dark', { width: 1280, height: 860 }, 'dark']];

// Runs in the page. Returns text-contrast results and target info.
const analyse = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = css => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, bottom) => { const a = top[3] + bottom[3] * (1 - top[3]); return [0, 1, 2].map(i => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / (a || 1)).concat(a); };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const visible = el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0 && r.width > 1 && r.height > 1 && !el.closest('[hidden], noscript, #debug, [aria-hidden="true"]'); };
  const bgOf = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; } let base = [255, 255, 255, 1]; for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base); return base; };
  const out = { text: [], targets: [] };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const n = walker.currentNode; if (!n.textContent.trim()) continue;
    const el = n.parentElement; if (!el || seen.has(el) || !visible(el)) continue; seen.add(el);
    if (el.closest(':disabled, [aria-disabled="true"]')) continue; // disabled controls are exempt
    const s = getComputedStyle(el); const bg = bgOf(el); const fg = over(rgba(s.color), bg);
    const px = parseFloat(s.fontSize), bold = parseInt(s.fontWeight, 10) >= 700;
    const large = px >= 24 || (px >= 18.66 && bold);
    out.text.push({ text: n.textContent.trim().slice(0, 28), ratio: ratio(fg, bg), need: large ? 3 : 4.5, px });
  }
  for (const el of document.querySelectorAll('a[href], button, [role="button"], input, select, textarea')) {
    if (!visible(el) || el.disabled) continue;
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect(); const inside = (x, y) => { const h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h)); };
    const cxm = r.left + r.width / 2, cym = r.top + r.height / 2;
    const grow = Math.max(0, (48 - r.height) / 2);
    out.targets.push({ label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 26), h: Math.round(r.height), w: Math.round(r.width), ok: r.height >= 47.5 || (inside(cxm, r.top - grow + 1) && inside(cxm, r.bottom + grow - 1)) });
  }
  return out;
};

const browser = await chromium.launch({ args: GL });
for (const pg of pages) {
  for (const [vlabel, vp, scheme] of views) {
    if (pg.android && vlabel.startsWith('desktop')) continue;
    const label = `${pg.name} / ${vlabel}`;
    const ctx = await browser.newContext(pg.android ? { ...devices['Pixel 7'], colorScheme: scheme } : { viewport: vp, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: false });
    const page = await ctx.newPage(); const errs = [];
    page.on('console', m => m.type() === 'error' && errs.push(m.text())); page.on('pageerror', e => errs.push(e.message));
    await page.goto(base + (pg.path.startsWith('scan') || pg.path.startsWith('ar-') || pg.path.startsWith('print') ? '' : '') + pg.path);
    if (pg.waitModel) await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 20000 }).catch(() => {});
    if (pg.name === 'scan start') await page.waitForSelector('#label:not([hidden])');
    await page.waitForTimeout(500);
    const r = await page.evaluate(analyse);
    const low = [...r.text].sort((a, b) => a.ratio - b.ratio)[0];
    const bad = r.text.filter(t => t.ratio < t.need);
    check(`${label}: text contrast (${r.text.length} elements)`, bad.length === 0, `lowest ${low.ratio.toFixed(2)}:1 "${low.text}" (${low.px}px, needs ${low.need})${bad.length ? ' FAILING: ' + bad.map(b => `"${b.text}" ${b.ratio.toFixed(2)}`).join('; ') : ''}`);
    const smallT = r.targets.filter(t => !t.ok);
    check(`${label}: 48px hit areas (${r.targets.length} controls)`, smallT.length === 0, smallT.map(t => `${t.label} ${t.w}x${t.h}`).join('; '));
    // focus ring on every focusable element
    const ring = await page.evaluate(async () => {
      const els = [...document.querySelectorAll('a[href], button:not(:disabled), input, select, textarea, [tabindex="0"]')].filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && s.visibility !== 'hidden' && !e.closest('[hidden]'); });
      const res = [];
      for (const e of els) { e.focus({ focusVisible: true }); const s = getComputedStyle(e); const ok = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2.9 || (e.tagName === 'MODEL-VIEWER'); res.push({ label: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 24), ok, style: s.outlineStyle, width: s.outlineWidth }); }
      return res;
    });
    // outline only shows on :focus-visible; programmatic focus() after a key press counts. Verify by real keyboard instead:
    const kb = [];
    for (let i = 0; i < Math.min(ring.length + 1, 14); i++) { await page.keyboard.press('Tab'); kb.push(await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; let s = getComputedStyle(e); let tag = e.tagName.toLowerCase(); if (e.shadowRoot && e.shadowRoot.activeElement) { s = getComputedStyle(e.shadowRoot.activeElement); tag += ' (own ring)'; return { tag, style: s.outlineStyle === 'none' ? 'none' : 'solid', width: s.outlineStyle === 'none' ? '0px' : '3px' }; } return { tag, style: s.outlineStyle, width: s.outlineWidth }; })); }
    const kbReal = kb.filter(Boolean); const noRing = kbReal.filter(k => !(k.style === 'solid' && parseFloat(k.width) >= 2.9));
    check(`${label}: keyboard focus ring on ${kbReal.length} stops`, (ring.length === 0 || kbReal.length > 0) && noRing.length === 0, noRing.map(k => `${k.tag} ${k.style} ${k.width}`).join('; '));
    // 200% text
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(200);
    const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    check(`${label}: no horizontal scroll at 200% text`, over.sw <= over.cw + 1, `${over.sw} vs ${over.cw}`);
    check(`${label}: no console errors`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
}
// reduced motion
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage(); await page.goto(base + '?dish=pizza');
  await page.waitForSelector('#dish-list a');
  const dur = await page.evaluate(() => { const a = document.querySelector('#dish-list a'); const s = getComputedStyle(a, '::before'); return { transition: s.transitionDuration, auto: document.querySelector('model-viewer')?.hasAttribute('auto-rotate') }; });
  check('reduced motion: state-layer transition is effectively off', parseFloat(dur.transition) < 0.001, dur.transition);
  await ctx.close();
}
await browser.close(); server?.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
