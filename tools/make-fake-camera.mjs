// Builds fake camera feeds (y4m) showing a perspective-tilted QR code, for headless tests.
// Usage: node tools/make-fake-camera.mjs   ->  reports/fake-cam/{static,moving,empty}.y4m
import { chromium } from 'playwright';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const out = new URL('../reports/fake-cam/', import.meta.url).pathname;
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const qr = 'data:image/png;base64,' + (await readFile(new URL('../qr/avocado-table-3.png', import.meta.url))).toString('base64');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

async function frames(name, n, pose) {
  const dir = out + name + '/'; await mkdir(dir);
  for (let i = 0; i < n; i++) {
    const p = pose(i, n);
    await page.setContent(`<body style="margin:0;background:radial-gradient(circle at 40% 30%,#9b9486,#6f695d);overflow:hidden">
      <div style="position:absolute;inset:0;perspective:1100px;perspective-origin:50% 50%">
        ${p ? `<img src="${qr}" style="position:absolute;left:${640 - 190 + p.dx}px;top:${360 - 190 + p.dy}px;width:380px;height:380px;transform:rotateX(${p.rx}deg) rotateZ(${p.rz}deg)">` : ''}
      </div></body>`);
    await page.screenshot({ path: `${dir}f${String(i).padStart(3, '0')}.png` });
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', `${dir}f%03d.png`, '-vf', 'format=yuv420p', `${out}${name}.y4m`]);
  console.log('wrote', `${out}${name}.y4m`);
}

await frames('static', 30, () => ({ rx: 42, rz: 20, dx: 0, dy: 0 }));
await frames('moving', 60, (i, n) => { const t = i / n * 2 * Math.PI; return { rx: 38 + 10 * Math.sin(t), rz: 15 + 25 * Math.sin(t * 0.7), dx: 80 * Math.sin(t), dy: 30 * Math.cos(t) }; });
await frames('empty', 15, () => null);
await browser.close();
