import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(process.argv[2]));
console.log('URL:', r.finalDisplayedUrl, '| form factor:', r.configSettings.formFactor, '| throttling:', r.configSettings.throttlingMethod, JSON.stringify(r.configSettings.throttling));
for (const [k, c] of Object.entries(r.categories)) console.log(k.padEnd(16), Math.round(c.score * 100));
for (const id of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index', 'interactive', 'total-byte-weight'])
  console.log(id.padEnd(26), r.audits[id].displayValue);
const bad = Object.values(r.audits).filter(a => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable' && a.scoreDisplayMode !== 'manual');
console.log('\nAudits below 0.9:'); bad.forEach(a => console.log(' -', a.id, a.score, a.displayValue || ''));
