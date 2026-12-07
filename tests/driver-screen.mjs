// 1.9 driver screen: logo + clock + dates, nothing scrolls, drag stops to reorder.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const dark = process.argv[2] === 'dark';
const b = await chromium.launch();
let pass = 0, n = 0; const check = (name, ok, info = '') => { n++; if (ok) pass++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? ' | ' + info : '')); };
const TOK = 'cd'.repeat(24);
const ctx = await b.newContext({viewport: {width: 390, height: 664}, colorScheme: dark ? 'dark' : 'light'});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file:///tmp/demo.html?trip=' + TOK); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(900);
check('logo top left, no old title bar', await p.locator('.tp-top .tp-logo').count() === 1 && await p.locator('.trip-top, .tp-head').count() === 0);
check('trip number and driver on the right', /Trip #?\w+/.test(await p.locator('.tp-who b').innerText()) && (await p.locator('.tp-who span').first().innerText()).length > 1);
check('clock has 12 numbers', await p.locator('#t_clk text').count() === 12);
const r1 = await p.evaluate(() => document.querySelectorAll('#t_clk line')[62].getAttribute('transform'));
await p.waitForTimeout(400);
const r2 = await p.evaluate(() => document.querySelectorAll('#t_clk line')[62].getAttribute('transform'));
check('second hand sweeps', r1 !== r2, r1 + ' -> ' + r2);
const dt = await p.locator('#t_date').innerText();
check('date and Hebrew date under the clock', /\d{4}/.test(dt) && /[א-ת]/.test(dt), dt.replace(/\n/g, ' / '));
const fits = async () => p.evaluate(() => { const pg = document.querySelector('.tpage'); return pg.scrollHeight <= pg.clientHeight + 1 && document.documentElement.scrollHeight <= innerHeight + 1; });
check('nothing scrolls (before start)', await fits());
await p.mouse.wheel(0, 600); await p.waitForTimeout(200);
check('page does not move on scroll', await p.evaluate(() => document.querySelector('.tpage').scrollTop === 0 && scrollY === 0));
await p.click('#t_main'); await p.waitForTimeout(1500);
check('Drive to Pickup moves on to Arrived at Pickup', (await p.locator('#t_main').innerText()).trim() === 'Arrived at Pickup', await p.locator('#t_main').innerText());
/* two stops, then drag the second above the first */
await p.evaluate(t => window.__yls.api.tripStops(t, ['Stop A, Brooklyn', 'Stop B, Queens']), TOK);
await p.evaluate(t => window.__yls.renderTrip(t), TOK); await p.waitForTimeout(1000);
check('nothing scrolls with 2 stops', await fits());
check('both stops have a drag handle', await p.locator('[data-grip]').count() === 2);
const g = p.locator('[data-grip="2"]'), bb = await g.boundingBox(), tgt = await p.locator('[data-grip="1"]').boundingBox();
await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
for (let k = 1; k <= 8; k++) { await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2 - (bb.y - tgt.y + 12) * k / 8); await p.waitForTimeout(20); }
await p.mouse.up(); await p.waitForTimeout(1600);
const order = await p.evaluate(t => window.__yls.api.trip(t).then(x => x.stops), TOK);
check('dragging B above A saves the new order', JSON.stringify(order) === JSON.stringify(['Stop B, Queens', 'Stop A, Brooklyn']), JSON.stringify(order));
const st = await p.evaluate(t => window.__yls.api.trip(t).then(x => x.status), TOK);
check('office gets the route-changed mark', !!(st && st.route_at), JSON.stringify(st && st.route_at));
check('screen shows the new order', (await p.locator('#t_route .tp-step').nth(1).innerText()).includes('Stop B'));
/* small phone: clock shrinks, still no page scroll */
await p.setViewportSize({width: 375, height: 560}); await p.waitForTimeout(400);
check('small phone: still nothing scrolls', await fits(), await p.evaluate(() => document.querySelector('.tpage').style.getPropertyValue('--cs')));
await p.screenshot({path: `/tmp/t/driver-screen-${dark ? 'dark' : 'light'}.png`});
check('no JS errors', !errs.length, errs.join(' | '));
console.log(`\n${pass} of ${n} driver-screen checks passed (${dark ? 'dark' : 'light'})`);
await b.close();
