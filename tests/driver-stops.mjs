// Driver link: the driver adds, changes and removes stops; the office sees the new route.
// Demo build, no network.  Run: node driver-stops.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const errs = [];
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
const TOK = 'ab'.repeat(24);
const T = async s => (await p.textContent(s)).replace(/\s+/g, ' ').trim();
const steps = () => p.$$eval('#t_route .tp-step .grow', e => e.map(x => x.lastChild.textContent.trim()));
const saved = () => p.evaluate(async t => { const all = await window.__yls.api.list('rides'); const r = all.find(r => r.driver_token === t); return r ? r.stops : null; }, TOK);
await p.goto('file:///tmp/demo.html?trip=' + TOK); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(700);
const s0 = await steps();
check('route shows an Add a Stop row', !!(await p.$('#t_addstop')), s0.join(' → '));
await p.click('#t_addstop'); await p.waitForTimeout(300);
check('Add a Stop opens with the cursor in the address', await p.evaluate(() => document.activeElement && document.activeElement.id === 'ts_addr'), 'focused');
await p.fill('#ts_addr', 'Penn Station, Manhattan, NY'); await p.click('[data-ok]'); await p.waitForTimeout(400);
let st = await steps();
check('new stop goes before the drop-off', st.length === s0.length + 1 && st[st.length - 2] === 'Penn Station, Manhattan, NY' && st[st.length - 1] === s0[s0.length - 1], st.join(' → '));
check('saved for the office', JSON.stringify(await saved()) === JSON.stringify(['Penn Station, Manhattan, NY']), JSON.stringify(await saved()));
check('the new stop has its own Go to the map', /destination=Penn%20Station/.test(await p.getAttribute('[data-go="1"]', 'href')), (await p.getAttribute('[data-go="1"]', 'href')).slice(0, 70));
await p.click('#t_addstop'); await p.waitForTimeout(300); await p.fill('#ts_addr', 'Times Square, NY'); await p.click('[data-ok]'); await p.waitForTimeout(400);
await p.screenshot({path: `/tmp/t/v2/r21-${scheme}-1stops.png`});
/* change stop 1 */
await p.click('[data-edit="1"]'); await p.waitForTimeout(300);
check('tapping a stop opens it to change, with Remove Stop', await p.inputValue('#ts_addr') === 'Penn Station, Manhattan, NY' && !!(await p.$('#ts_del')), await p.inputValue('#ts_addr'));
await p.fill('#ts_addr', 'Grand Central, NY'); await p.click('[data-ok]'); await p.waitForTimeout(400);
check('stop changed', JSON.stringify(await saved()) === JSON.stringify(['Grand Central, NY', 'Times Square, NY']), JSON.stringify(await saved()));
/* go to drop-off after stop 2, then remove stop 1: the current target stays the drop-off */
await p.click('#t_main'); await p.waitForTimeout(300);
await p.click('[data-edit="2"]'); await p.waitForTimeout(300); await p.click('#ts_del'); await p.waitForTimeout(400);
check('stop removed', JSON.stringify(await saved()) === JSON.stringify(['Grand Central, NY']), JSON.stringify(await saved()));
await p.click('#t_main'); await p.waitForTimeout(300); await p.click('#t_main'); await p.waitForTimeout(300); await p.click('#t_main'); await p.waitForTimeout(300); await p.click('#t_main'); await p.waitForTimeout(300); await p.click('#t_main'); await p.waitForTimeout(300); 
check('a stop already passed can\'t be changed', !(await p.$('[data-edit="1"]')), 'locked');
await p.click('#t_addstop'); await p.waitForTimeout(300); await p.fill('#ts_addr', 'JFK Airport, Queens, NY'); await p.click('[data-ok]'); await p.waitForTimeout(400);
const cur = await p.$eval('#t_route .tp-step.cur .grow', e => e.lastChild.textContent.trim());
check('adding a stop while heading to the drop-off keeps the drop-off as the current one', cur === s0[s0.length - 1], cur);
await p.screenshot({path: `/tmp/t/v2/r21-${scheme}-2after.png`});
const fit = await p.evaluate(() => document.querySelector('.tpage').scrollHeight);
console.log('     page height with 2 stops:', fit);
const rs = await p.evaluate(async t => { const all = await window.__yls.api.list('rides'); return (all.find(r => r.driver_token === t) || {}).driver_status; }, TOK);
check('the change is marked for the office (time saved)', rs && !!rs.route_at, rs && rs.route_at);
/* office dashboard shows the mark */
const o = await ctx.newPage(); o.on('pageerror', e => errs.push(e.message));
await o.goto('file:///tmp/demo.html'); await o.fill('#le', 'a@b.c'); await o.fill('#lp', 'x'); await o.click('#lb'); await o.waitForTimeout(700);
await o.evaluate(() => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_token) || y.S.rides.find(r => r.driver_id); r.driver_token = r.driver_token || 'x'.repeat(48); r.driver_opened_at = new Date().toISOString(); r.driver_status = {leg: 1, phase: 'to', at: new Date().toISOString(), route_at: new Date().toISOString()}; y.render(); });
await o.waitForTimeout(400);
check('office dashboard: "Route changed by driver" mark on the live ride', /Route changed by driver \d/.test(await o.textContent('#livebox')), (await o.textContent('#livebox .route-mark').catch(() => 'none')));
await o.screenshot({path: `/tmp/t/v2/r23-${scheme}-office.png`});
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} driver-stop checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
