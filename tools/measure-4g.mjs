// Measures time until the poster is visible and until the 3D model has loaded, on throttled 4G + 4x slower CPU.
// Usage: node tools/measure-4g.mjs <url> [runs]
import { chromium } from 'playwright';
const url = process.argv[2], runs = Number(process.argv[3] || 5);
const profiles = { 'typical 4G (9 Mbps, 170 ms RTT)': { dl: 9e6, ul: 9e6, rtt: 170 }, 'slow 4G (1.6 Mbps, 150 ms RTT, Lighthouse)': { dl: 1.6e6, ul: 0.75e6, rtt: 150 } };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [label, p] of Object.entries(profiles)) {
  const posterT = [], modelT = [];
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: p.rtt, downloadThroughput: p.dl / 8, uploadThroughput: p.ul / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => { const i = document.getElementById('poster'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 90000, polling: 50 });
    posterT.push(Date.now() - t0);
    await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, { timeout: 90000, polling: 50 });
    modelT.push(Date.now() - t0);
    await ctx.close();
  }
  const med = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  console.log(`${label}\n  poster visible: median ${med(posterT)} ms  (${posterT.join(', ')})\n  model loaded:   median ${med(modelT)} ms  (${modelT.join(', ')})`);
}
await browser.close();
