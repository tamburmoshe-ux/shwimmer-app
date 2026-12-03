// New Ride: section order, price modes (By mile, By hour, Other), client/driver search page with create-new.
// Demo build, no network.  Run: node newride-search.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const names = () => p.$$eval('#pk_b .av-row .grow > span:first-child', e => e.map(x => x.textContent));
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
await p.evaluate(() => { const c = window.__yls.S.riders.find(x => x.name === 'Sarah Goldberg'); c.addresses = [{label: 'Home', address: '18 Maple Avenue, Monsey, NY'}]; localStorage.removeItem('yl_pmode'); });
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);

/* order */
const order = await p.evaluate(() => { const want = ['#f_rider', '#f_drv', '#f_route', '#f_price', '#f_paytog', '#f_moretog']; const all = [...document.querySelectorAll('#sheet *')]; return want.map(s => all.indexOf(document.querySelector('#sheet ' + s))); });
check('order: client, driver, route, price, driver gets, note', order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), order.join(','));
const hds = await p.$$eval('#sheet .hd', e => e.map(x => x.textContent));
check('section titles: Route, Price, Note', hds.join(',') === 'Route,Price,Note', hds.join(','));
check('Driver gets sits inside the Price card', !!(await p.$('.grp:has(#f_price) #f_paytog')), 'in Price');
check('empty client row looks like a search box', /Search client/.test(await p.textContent('#f_rider')), (await p.textContent('#f_rider')).trim());
check('driver starts empty (not Me), looks like a search box', /Search driver/.test(await p.textContent('#f_drv')) && !/\bMe\b/.test(await p.textContent('#f_drv')), (await p.textContent('#f_drv')).trim());
check('no Driver share line on the form', !/Driver share/.test(await p.textContent('#sheet')), 'gone');
await p.click('#sv'); await p.waitForTimeout(300);
check('Review with no driver chosen opens the driver search instead', !(await p.$('[data-ok]')) && /Driver/.test(await p.textContent('#picker .sh b')), 'asks');
check('driver search: nothing chosen yet, so Me is not ticked', !(await p.$('#picker .av-row[data-id=""] svg[style]')), 'no tick');
await p.click('#picker [data-x]'); await p.waitForTimeout(200);

/* client search */
await p.click('#f_rider'); await p.waitForTimeout(300);
check('search page opens with the cursor in the search box', await p.evaluate(() => document.activeElement && document.activeElement.id === 'pk_q'), 'focused');
await p.fill('#pk_q', 'gold'); await p.waitForTimeout(100);
check('by name: "gold" finds Sarah Goldberg', (await names()).join() === 'Sarah Goldberg', (await names()).join());
check('a match: no New client option', !(await p.$('#pk_b [data-add]')), 'hidden');
await p.fill('#pk_q', ''); await p.waitForTimeout(100);
check('nothing typed: New client is offered', !!(await p.$('#pk_b [data-add]')), 'shown');
await p.fill('#pk_q', 'gold'); await p.waitForTimeout(100);
await p.fill('#pk_q', '5550134'); await p.waitForTimeout(100);
check('by phone digits: 5550134 finds Brian Murphy', (await names()).join() === 'Brian Murphy', (await names()).join() + ' · ' + await p.textContent('#pk_b .av-row .sec'));
await p.fill('#pk_q', 'maple'); await p.waitForTimeout(100);
check('by part of a saved address: "maple" finds Sarah, shows the address', (await names()).join() === 'Sarah Goldberg' && /18 Maple Avenue.*Home/.test(await p.textContent('#pk_b .av-row .sec')), await p.textContent('#pk_b .av-row .sec'));
await p.screenshot({path: `/tmp/t/v2/r17-${scheme}-0address.png`}); await p.fill('#pk_q', 'lakewood'); await p.waitForTimeout(100);
const lw = await names(); check('by an address from past rides: "lakewood" finds clients', lw.length >= 1, lw.join());
await p.fill('#pk_q', 'Dovid Klein'); await p.waitForTimeout(100);
check('no match: offers to add', /No match\. Add “Dovid Klein”/.test(await p.textContent('#pk_b')), (await p.textContent('#pk_b [data-add]')).trim());
await p.click('[data-add]'); await p.waitForTimeout(150);
check('new-client form prefilled with the name', await p.inputValue('#pk_nm') === 'Dovid Klein', await p.inputValue('#pk_nm'));
await p.fill('#pk_ph', '(732) 555-0177');
await p.screenshot({path: `/tmp/t/v2/r17-${scheme}-2new.png`});
await p.click('[data-save]'); await p.waitForTimeout(400);
check('new client chosen on the ride', /Dovid Klein\s*Client/.test(await p.textContent('#f_rider')), (await p.textContent('#f_rider')).trim());
check('new client saved with phone', await p.evaluate(() => (window.__yls.S.riders.find(x => x.name === 'Dovid Klein') || {}).phone) === '(732) 555-0177', 'saved');
await p.click('#f_rider'); await p.waitForTimeout(300);
await p.fill('#pk_q', '9085550000'); await p.click('[data-add]'); await p.waitForTimeout(150);
check('typing a phone number with no match puts it in Phone', await p.inputValue('#pk_ph') === '9085550000' && await p.inputValue('#pk_nm') === '', await p.inputValue('#pk_ph'));
await p.fill('#pk_q', 'murphy'); await p.waitForTimeout(100);
await p.screenshot({path: `/tmp/t/v2/r17-${scheme}-1search.png`});
await p.click('.av-row:has-text("Brian Murphy")'); await p.waitForTimeout(300);

/* driver search + new driver */
await p.click('#f_drv'); await p.waitForTimeout(300);
check('driver page: Me is first, search focused', /Me/.test(await p.textContent('#pk_b .grp')) && await p.evaluate(() => document.activeElement.id === 'pk_q'), 'ok');
await p.fill('#pk_q', 'yossi'); await p.waitForTimeout(100);
check('driver search by name', (await names()).join() === 'Yossi Levi', (await names()).join());
await p.fill('#pk_q', 'Eli Stern'); await p.click('[data-add]'); await p.waitForTimeout(150); await p.click('[data-save]'); await p.waitForTimeout(400);
check('new driver created and chosen', /Eli Stern\s*Driver/.test(await p.textContent('#f_drv')), (await p.textContent('#f_drv')).trim());
await p.click('#f_drv'); await p.waitForTimeout(300); await p.fill('#pk_q', 'yossi'); await p.click('.av-row:has-text("Yossi Levi")'); await p.waitForTimeout(300);

/* price modes */
const modes = await p.$$eval('#f_pmode button', e => e.map(x => x.textContent));
check('price modes: By mile, By hour, Other', modes.join(',') === 'By mile,By hour,Other', modes.join(','));
await p.fill('#f_from', 'JFK Airport, Queens, NY'); await p.fill('#f_to', 'Lakewood, NJ'); await p.click('#f_price'); await p.waitForTimeout(900);
const auto = await p.inputValue('#f_price');
check('By mile fills a suggested price', +auto > 0, auto);
await p.click('#f_pmode [data-v=other]'); await p.waitForTimeout(150);
check('Other: no suggestion, asks for your own price', /Type your own price/.test(await p.textContent('#f_q')) && await p.inputValue('#f_price') === auto, await p.textContent('#f_q'));
await p.fill('#f_price', '250'); await p.dispatchEvent('#f_price', 'input');
check('Other: your price stays, Driver gets follows it', await p.inputValue('#f_price') === '250' && /\$188|\$187\.5/.test(await p.textContent('#f_paysum')), await p.textContent('#f_paysum'));
await p.screenshot({path: `/tmp/t/v2/r17-${scheme}-3form.png`});
const fit = await p.evaluate(() => { const s = document.querySelector('#sheet .sheet'); return [s.scrollHeight, s.clientHeight]; });
check('filled form still fits one screen', fit[0] <= fit[1] + 1, fit.join(' vs '));
await p.click('#sv'); await p.waitForTimeout(400);
check('Review opens', !!(await p.$('[data-ok]')), 'review');
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} new-ride checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
