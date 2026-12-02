// Admin screen updates by itself (no reload) when a driver link sends news, on any tab, and never
// redraws under an open form. Demo build; the clock is sped up so 15 s polls happen quickly.
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
await p.clock.install();
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.clock.runFor(1500);
// "another phone": the driver opens a link and arrives at pickup (straight into the shared data)
const sendFromDriver = async () => p.evaluate(async () => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_id && !r.driver_token && r.ride_no < 30); const tok = await y.api.tripLink(r.ride_no); await y.api.tripOpened(tok); await y.api.tripStatus(tok, {leg: 0, phase: 'at', at: new Date().toISOString(), wait: 0, paid: 0}); return r.ride_no; });
const no = await sendFromDriver();
check('before the next refresh, home does not show it yet', !(await p.textContent('#livebox')).includes('At pickup'), 'not yet');
await p.clock.runFor(16000); await p.waitForTimeout(200);
check('home updates by itself within 15 s', (await p.textContent('#livebox')).includes('At pickup'), (await p.textContent('#livebox')).replace(/\s+/g, ' ').slice(0, 120));
// on the Rides tab, a second driver update redraws the list too
await p.click('.tabs [data-k=rides]'); await p.clock.runFor(500);
await p.evaluate(async no => { const y = window.__yls; const r = y.S.rides.find(r => r.ride_no === no); await y.api.tripStart(r.driver_token); }, no);
await p.clock.runFor(16000); await p.waitForTimeout(200);
check('the poll keeps running on other tabs', await p.evaluate(no => !!window.__yls.S.rides.find(r => r.ride_no === no).driver_started_at, no), 'started seen');
// an open form is never redrawn
await p.click('#fab'); await p.clock.runFor(500); await p.fill('#f_price', '321');
await p.evaluate(async no => { const y = window.__yls; const r = y.S.rides.find(r => r.ride_no === no); await y.api.tripStatus(r.driver_token, {leg: 1, phase: 'to', at: new Date().toISOString(), wait: 5, paid: 0}); }, no);
await p.clock.runFor(65000); await p.waitForTimeout(200);
check('typing in New Ride is not lost during refreshes', (await p.inputValue('#f_price')) === '321', await p.inputValue('#f_price'));
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} auto-refresh checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
