// Driver location keeps going to the office every ~10 s even when the phone is not moving.
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch();
const ctx = await b.newContext({...devices['iPhone 14'], geolocation: {latitude: 40.7, longitude: -74.0, accuracy: 10}, permissions: ['geolocation']});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file:///tmp/demo.html?trip=' + 'aa'.repeat(24)); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(800);
const at0 = await p.evaluate(() => window.__yls.LOC.at); const seen = new Set([at0]); for (let i = 0; i < 16; i++) { await p.waitForTimeout(2000); seen.add(await p.evaluate(() => window.__yls.LOC.at)); }

const n = seen.size - 1;
const ok = n >= 2;
console.log(ok ? 'ok  ' : 'FAIL', 'location sent again while standing still (32 s)', '|', n + ' sends');
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
await b.close(); process.exit(ok && !errs.length ? 0 : 1);
