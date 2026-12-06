// New Ride: section order, price modes (By mile, By hour, Other), client/driver search right in the form, add new from there.
// Demo build, no network.  Run: node newride-search.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const names = () => p.$$eval('.pres .av-row[data-id]:not([data-id=""]) .grow > span:first-child', e => e.map(x => x.textContent));
const T = async s => (await p.textContent(s)).replace(/\s+/g, ' ').trim();
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
await p.evaluate(() => { const c = window.__yls.S.riders.find(x => x.name === 'Sarah Goldberg'); c.addresses = [{label: 'Home', address: '18 Maple Avenue, Monsey, NY'}]; localStorage.removeItem('yl_pmode'); });
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);

/* order */
const order = await p.evaluate(() => { const want = ['#f_rider', '#f_drv', '#f_route', '#f_price', '#f_paytog', '#f_notetog', '#f_paidtog']; const all = [...document.querySelectorAll('#sheet *')]; return want.map(s => all.indexOf(document.querySelector('#sheet ' + s))); });
check('order: client, driver, route, price, driver gets, note', order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), order.join(','));
const hds = await p.$$eval('#sheet .hd', e => e.map(x => x.textContent));
check('section titles: only Price (route and note explain themselves)', hds.join(',') === 'Price', hds.join(','));
check('Driver gets sits inside the Price card', !!(await p.$('.grp:has(#f_price) #f_paytog')), 'in Price');
check('client box is a search field right in the form', !!(await p.$('#sheet #f_rider #f_rq')) && /Search client/.test(await p.getAttribute('#f_rq', 'placeholder')), await p.getAttribute('#f_rq', 'placeholder'));

/* client search, in place */
await p.click('#f_rq'); await p.waitForTimeout(200);
check('tapping it shows suggestions under the box, no new page', await p.isVisible('#f_rider .pres') && !(await p.$('#picker')) && (await names()).length > 0, (await names()).join(', '));
await p.click('#sheet .hd >> nth=0'); await p.waitForTimeout(150);
check('nothing typed, tap outside: suggestions close', await p.isHidden('#f_rider .pres'), 'closed');
await p.click('#f_rq'); await p.waitForTimeout(150); await p.click('#f_price'); await p.waitForTimeout(150);
check('second time too: tap outside closes them', await p.isHidden('#f_rider .pres'), 'closed');
await p.fill('#f_rq', 'x'); await p.click('#f_price'); await p.waitForTimeout(150);
check('typed but nothing picked: tap outside closes them', await p.isHidden('#f_rider .pres'), 'closed');
await p.fill('#f_rq', 'gold'); await p.waitForTimeout(100);
check('by name: "gold" finds Sarah Goldberg', (await names()).join() === 'Sarah Goldberg', (await names()).join());
await p.fill('#f_rq', '5550134'); await p.waitForTimeout(100);
check('by phone digits: 5550134 finds Brian Murphy', (await names()).join() === 'Brian Murphy', (await names()).join());
await p.fill('#f_rq', 'maple'); await p.waitForTimeout(100);
check('by part of a saved address: "maple" finds Sarah, shows the address', (await names()).join() === 'Sarah Goldberg' && /18 Maple Avenue.*Home/.test(await T('.pres .av-row .sec')), await T('.pres .av-row .sec'));
await p.screenshot({path: `/tmp/t/v2/r19-${scheme}-0address.png`});
await p.fill('#f_rq', 'lakewood'); await p.waitForTimeout(100);
const lw = await names(); check('by an address from past rides: "lakewood" finds clients', lw.length >= 1, lw.join());
await p.fill('#f_rq', 'Dovid Klein'); await p.waitForTimeout(100);
check('no match: offers to add', /Add “Dovid Klein”/.test(await T('.pres [data-add]')), await T('.pres [data-add]'));
await p.click('.pres [data-add]'); await p.waitForTimeout(150);
check('new-client form opens in place, prefilled', await p.inputValue('#pk_nm') === 'Dovid Klein' && !!(await p.$('#f_rider #pk_nm')), await p.inputValue('#pk_nm'));
await p.fill('#pk_ph', '(732) 555-0177');
await p.screenshot({path: `/tmp/t/v2/r19-${scheme}-2new.png`});
await p.click('[data-save]'); await p.waitForTimeout(400);
check('new client chosen on the ride', /Dovid Klein\s*Client/.test(await T('#f_rider')), await T('#f_rider'));
check('new client saved with phone', await p.evaluate(() => (window.__yls.S.riders.find(x => x.name === 'Dovid Klein') || {}).phone) === '(732) 555-0177', 'saved');
await p.click('#f_rider .pick'); await p.waitForTimeout(200);
check('tapping the chosen client opens the search again', await p.evaluate(() => document.activeElement && document.activeElement.id === 'f_rq'), 'focused');
await p.fill('#f_rq', '9085550000'); await p.click('.pres [data-add]'); await p.waitForTimeout(150);
check('typing a phone number with no match puts it in Phone', await p.inputValue('#pk_ph') === '9085550000' && await p.inputValue('#pk_nm') === '', await p.inputValue('#pk_ph'));
await p.click('.pres [data-cancel]'); await p.fill('#f_rq', 'murphy'); await p.waitForTimeout(100);
await p.screenshot({path: `/tmp/t/v2/r19-${scheme}-1search.png`});
await p.click('.pres .av-row:has-text("Brian Murphy")'); await p.waitForTimeout(300);
check('picked Brian Murphy, results closed', /Brian Murphy\s*Client/.test(await T('#f_rider')) && !(await p.$('#f_rider .pres')), await T('#f_rider'));
await p.click('#f_rider .pick'); await p.waitForTimeout(150); await p.click('#f_price'); await p.waitForTimeout(200);
check('tap outside: closes and keeps the chosen client', /Brian Murphy\s*Client/.test(await T('#f_rider')), await T('#f_rider'));

/* driver search + new driver */
check('driver: no driver yet shows the same search bar as the client, labeled for drivers', await p.getAttribute('#f_dq', 'placeholder') === 'Search driver: name or phone' && !!(await p.$('#f_drv .sbox')), await p.getAttribute('#f_dq', 'placeholder'));
await p.click('#f_dq'); await p.waitForTimeout(250);
check('driver: Me first, search focused, in place', /^Me/.test(await T('#f_drv .pres')) && await p.evaluate(() => document.activeElement.id === 'f_dq'), (await T('#f_drv .pres')).slice(0, 40));
await p.fill('#f_dq', 'yossi'); await p.waitForTimeout(100);
check('driver search by name', (await names()).join() === 'Yossi Levi', (await names()).join());
await p.fill('#f_dq', 'Eli Stern'); await p.click('.pres [data-add]'); await p.waitForTimeout(150); await p.click('[data-save]'); await p.waitForTimeout(400);
check('new driver created and chosen', /Eli Stern\s*Driver/.test(await T('#f_drv')), await T('#f_drv'));
await p.click('#f_drv .pick'); await p.waitForTimeout(250); await p.fill('#f_dq', 'yossi'); await p.click('.pres .av-row:has-text("Yossi Levi")'); await p.waitForTimeout(300);

/* price modes */
const modes = await p.$$eval('#f_pmode button', e => e.map(x => x.textContent));
check('price modes: By mile, By hour, Other', modes.join(',') === 'By mile,By hour,Other', modes.join(','));
await p.fill('#f_from', 'JFK Airport, Queens, NY'); await p.fill('#f_to', 'Lakewood, NJ'); await p.click('#f_price'); await p.waitForTimeout(900);
const auto = await p.inputValue('#f_price');
check('By mile fills a suggested price', +auto > 0, auto);
await p.click('#f_pmode [data-v=other]'); await p.waitForTimeout(150);
check('Other: no suggestion, you type your own price', !/Suggested/.test(await p.textContent('#f_q')) && await p.inputValue('#f_price') === auto, await p.textContent('#f_q'));
await p.fill('#f_price', '250'); await p.dispatchEvent('#f_price', 'input');
check('Other: your price stays, Driver gets follows it', await p.inputValue('#f_price') === '250' && /\$188|\$187\.5/.test(await p.textContent('#f_paysum')), await p.textContent('#f_paysum'));
await p.screenshot({path: `/tmp/t/v2/r19-${scheme}-3form.png`});
const fit = await p.evaluate(() => { const s = document.querySelector('#sheet .sheet'); return [s.scrollHeight, s.clientHeight]; });
check('filled form still fits one screen', fit[0] <= fit[1] + 1, fit.join(' vs '));
await p.click('#sv'); await p.waitForTimeout(400);
check('Review opens', !!(await p.$('[data-ok]')), 'review');
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} new-ride checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
