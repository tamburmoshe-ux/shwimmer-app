// 1.15: New Ride button on Home, no auto-filled address, 0 clears when typing, pay per hour,
// WhatsApp for the driver link, "Layout money for client", keyboard keeps the box in view.
// Demo build, no network.  Run: node v115.mjs [light|dark]   (needs /tmp/demo.html)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light', out = `/tmp/t/v115/${scheme}`;
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
/* a stand-in for the phone's visible area, so the test can "open" a keyboard */
await ctx.addInitScript(() => { const vv = new EventTarget(); vv.height = innerHeight; vv.width = innerWidth; vv.offsetTop = 0; Object.defineProperty(window, 'visualViewport', {get: () => vv}); window.__vv = vv; });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const closeAll = async () => { for (let i = 0; i < 6 && await p.$('#sheet .sheet, .layer'); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(250); } };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(700);

/* 1) New Ride button on Home, also when the list is scrolled to the very end */
await p.evaluate(() => { const m = document.querySelector('#main'); m.insertAdjacentHTML('beforeend', '<div style="height:900px"></div>'); });
await p.evaluate(() => { const c = document.querySelector('#sc'); c.scrollTop = c.scrollHeight; }); await p.waitForTimeout(800);
const fabOk = await p.evaluate(() => { const f = document.querySelector('#fab'); return !!f && !f.classList.contains('away') && getComputedStyle(f).opacity === '1'; });
check('Home: New Ride button shows, even scrolled to the end', fabOk, fabOk);
await p.evaluate(() => { const c = document.querySelector('#sc'); c.scrollTop = 0; }); await p.click('[data-act=home]'); await p.waitForTimeout(500);
await p.screenshot({path: `${out}-1home.png`});

/* 2) choosing a client does not type an address in */
await p.click('#fab'); await p.waitForTimeout(400);
await p.click('#f_rider'); await p.waitForTimeout(300); await p.click('.cell.av-row:has-text("Brian Murphy")'); await p.waitForTimeout(400);
check('client chosen: pickup stays empty', (await p.inputValue('#f_from')) === '', await p.inputValue('#f_from'));
await p.click('#f_from'); await p.waitForTimeout(400);
const sug = await p.$$eval('#f_route .sug ul li', l => l.length);
check('client\'s addresses still show as suggestions', sug > 0, sug + ' suggestions');
check('…but nothing is filled in', (await p.inputValue('#f_from')) === '', await p.inputValue('#f_from'));
await p.screenshot({path: `${out}-2suggest.png`});
await p.click('#f_route .sug ul li >> nth=0'); await p.waitForTimeout(200);
check('tapping a suggestion fills it', (await p.inputValue('#f_from')).length > 3, await p.inputValue('#f_from'));

/* 2b) filling the route doesn't move anything on the form */
const pos = () => p.evaluate(() => ['#f_from', '#f_to', '#f_price', '.sfoot'].map(q => Math.round(document.querySelector(q).getBoundingClientRect().top)).join(','));
const pos0 = await pos();
await p.click('#f_to'); await p.keyboard.type('Lakew'); await p.waitForTimeout(400); await p.locator('#f_route ul:not([hidden]) li').first().click(); await p.waitForTimeout(800);
check('route filled, price suggested: nothing on the form moved', (await pos()) === pos0, pos0 + ' -> ' + await pos());
await p.fill('#f_to', '');

/* 3) a box showing 0: typing 55 gives 55 */
await p.fill('#f_to', 'Lakewood, NJ'); await p.waitForTimeout(500);
await p.click('#f_drv'); await p.waitForTimeout(300); await p.click('.cell.av-row:has-text("Yossi Levi")'); await p.waitForTimeout(300);
await p.click('#f_paytog'); await p.waitForTimeout(200);
await p.evaluate(() => { const e = document.querySelector('#f_pct'); e.value = '0'; e.dispatchEvent(new Event('input', {bubbles: true})); });
await p.click('#f_pct'); await p.keyboard.type('55'); await p.waitForTimeout(100);
check('percent showing 0: typing 55 gives 55, not 055', (await p.inputValue('#f_pct')) === '55', await p.inputValue('#f_pct'));
await p.evaluate(() => { const e = document.querySelector('#f_pct'); e.value = '0'; }); await p.click('#f_pct'); await p.evaluate(() => { const e = document.querySelector('#f_pct'); e.value = '0'; }); await p.keyboard.press('End'); await p.keyboard.type('55'); await p.waitForTimeout(80);
check('even if a 0 is still there, typing 55 gives 55', (await p.inputValue('#f_pct')) === '55', await p.inputValue('#f_pct'));
await p.evaluate(() => { const e = document.querySelector('#f_pct'); e.value = '0'; }); await p.click('#f_price'); await p.click('#f_pct'); await p.click('#f_price'); await p.waitForTimeout(100);
check('tap a 0 and leave without typing: the 0 stays', (await p.inputValue('#f_pct')) === '0', await p.inputValue('#f_pct'));
await closeAll(); await p.evaluate(() => document.querySelectorAll('.sheet-bg, .layer').forEach(x => x.remove()));

/* 4) pay a driver per hour */
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);
await p.click('[data-act=person][data-t=drivers]:has-text("Ahmed Khan")'); await p.waitForTimeout(500);
await p.click('#sheet #sv'); await p.waitForTimeout(300); await p.click('.as button:has-text("Edit Contact")'); await p.waitForTimeout(500);
const segs = await p.$$eval('#p_ptype button', e => e.map(x => x.textContent));
check('pay rate choices: Percent, Per hour, None (no Per ride)', segs.join('|') === 'Percent|Per hour|None', segs.join('|'));
await p.click('#p_ptype [data-v=hour]'); await p.fill('#p_pval', '40');
check('per hour shows "$ … Per hour"', (await p.textContent('#p_plabel')) === 'Per hour' && !(await p.isHidden('#p_ppre')) && await p.isHidden('#p_ppct'), await p.textContent('#p_plabel'));
await p.screenshot({path: `${out}-3payhour.png`});
await p.click('[data-ok]:visible'); await p.waitForTimeout(500);
const ah = await p.evaluate(() => window.__yls.S.drivers.find(d => d.name === 'Ahmed Khan'));
check('saved as $40 per hour', ah.pay_type === 'hour' && +ah.pay_value === 40, ah.pay_type + ' ' + ah.pay_value);
check('driver card says "$40 per hour"', /\$40(\.00)? per hour/.test(await p.textContent('#p_pay')), (await p.textContent('#p_pay')).trim());
await closeAll(); await p.evaluate(() => document.querySelectorAll('.sheet-bg, .layer').forEach(x => x.remove()));
await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(300); await p.click('#fab'); await p.waitForTimeout(400);
await p.click('#f_drv'); await p.waitForTimeout(300); await p.click('.cell.av-row:has-text("Ahmed Khan")'); await p.waitForTimeout(300);
await p.fill('#f_from', 'JFK Airport, Queens, NY'); await p.fill('#f_to', 'Lakewood, NJ'); await p.click('#f_price'); await p.waitForTimeout(700);
await p.fill('#f_h', '1'); await p.fill('#f_m', '30'); await p.waitForTimeout(200);
await p.click('#f_paytog'); await p.waitForTimeout(200);
check('ride: driver share = $40/hr × 1 h 30 min = 60', (await p.inputValue('#f_share')) === '60', await p.inputValue('#f_share'));
check('ride shows how: "$40/hr × 1h 30m"', /\$40.*\/hr ×/.test(await p.textContent('#f_hrnote')), await p.textContent('#f_hrnote'));
await p.fill('#f_m', '0'); await p.waitForTimeout(150);
check('change the time to 1 h: share follows (40)', (await p.inputValue('#f_share')) === '40', await p.inputValue('#f_share'));
await p.fill('#f_m', '30'); await p.waitForTimeout(150); await p.click('#f_price');
await p.evaluate(() => document.querySelector('#f_drvbox').scrollIntoView({block: 'center'})); await p.waitForTimeout(300);
await p.screenshot({path: `${out}-4ridehour.png`});

/* 5) keyboard: the screen shrinks to the space above it and the box scrolls into view (simulated keyboard of 336px) */
await p.evaluate(() => document.querySelector('#sheet .sheet').scrollTop = 0); await p.waitForTimeout(200);
await p.click('#f_exp'); await p.waitForTimeout(100);
await p.evaluate(() => { window.__vv.height = 508; window.__vv.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(900);
const kb = await p.evaluate(() => { const s = document.querySelector('#sheet .sheet'); const r = s.getBoundingClientRect(); return {h: Math.round(r.height), scroll: s.scrollHeight > s.clientHeight, kb: document.documentElement.classList.contains('kb')}; });
check('keyboard up: form is only as tall as the space above it, and scrolls', kb.kb && kb.h <= 510 && kb.scroll, JSON.stringify(kb));
const vis = await p.evaluate(() => { const r = document.querySelector('#f_exp').getBoundingClientRect(), f = document.querySelector('#sheet .sfoot').getBoundingClientRect(); return r.top > 60 && r.bottom <= f.top; });
check('the box being typed in is visible above the keyboard', vis, vis);
await p.screenshot({path: `${out}-5keyboard.png`, clip: {x: 0, y: 0, width: 390, height: 508}});
await p.evaluate(() => { document.activeElement.blur(); window.__vv.height = innerHeight; window.__vv.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(500);
check('keyboard down: full screen again', await p.evaluate(() => !document.documentElement.classList.contains('kb')), 'closed');
await closeAll(); await p.evaluate(() => document.querySelectorAll('.sheet-bg, .layer').forEach(x => x.remove()));

/* 6) driver link: WhatsApp */
await p.click('.tabs [data-k=rides]'); await p.click('[data-act=filter][data-k=all]'); await p.waitForTimeout(300);
const rid = await p.evaluate(() => window.__yls.S.rides.find(r => r.driver_id && r.rider_id).ride_no);
await p.click(`.ride[data-id="${rid}"] .rl`); await p.waitForTimeout(500);
await p.click('#sheet [data-act=tripl]'); await p.waitForTimeout(700);
const wa = await p.getAttribute('#lk_wa', 'href');
check('driver link: WhatsApp row with the driver\'s number and the message', /^https:\/\/wa\.me\/1\d{10}\?text=Hi%20/.test(wa) && /trip%3D/.test(wa), wa.slice(0, 60) + '…');
await p.screenshot({path: `${out}-6link.png`});
const tok = new URL(await p.evaluate(() => document.querySelector('.linktxt').textContent)).searchParams.get('trip');

/* 7) driver page label */
const d = await ctx.newPage(); d.on('pageerror', e => errs.push('driver: ' + e.message));
await d.goto('file:///tmp/demo.html?trip=' + tok); await d.waitForTimeout(600); await d.click('#t_yes'); await d.waitForTimeout(900);
const lbl = await d.$$eval('.tp-office .tp-lbl', e => e.map(x => x.textContent));
check('driver page: "Layout money for client"', lbl.includes('Layout money for client') && !lbl.includes('Paid for client'), lbl.join(' | '));
await d.evaluate(() => { const e = document.querySelector('#t_paid'); e.value = '0'; });
await d.click('#t_paid'); await d.keyboard.type('55'); await d.waitForTimeout(100);
check('driver page: 0 then typing 55 gives 55', (await d.inputValue('#t_paid')) === '55', await d.inputValue('#t_paid'));
await d.click('#t_rep'); await d.waitForTimeout(300);
await d.screenshot({path: `${out}-7driver.png`});
await d.evaluate(() => { window.__vv.height = 420; window.__vv.dispatchEvent(new Event('resize')); }); await d.waitForTimeout(900);
const dv = await d.evaluate(() => { const r = document.querySelector('#t_rep').getBoundingClientRect(); return {top: Math.round(r.top), bottom: Math.round(r.bottom), pg: Math.round(document.querySelector('.tpage').getBoundingClientRect().height)}; });
check('driver page, keyboard up: the page fits above it and the Notes box shows', dv.pg <= 422 && dv.top > 0 && dv.bottom <= 420, JSON.stringify(dv));
await d.screenshot({path: `${out}-8driver-kb.png`, clip: {x: 0, y: 0, width: 390, height: 420}});

check('no page errors', !errs.length, errs.join(' / '));
console.log(`${pass} of ${pass + fail} v1.15 checks passed (${scheme})`); await b.close(); process.exit(fail ? 1 : 0);
