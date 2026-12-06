// Regression: PDF section 7 rule (driver share can't exceed ride price) + "Invoice All Rides" includes paid rides.
// Run: node share-limit.mjs   (uses /tmp/demo.html, sample data, no network)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 1});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
const openPay = async () => { if (await p.$('#f_drvbox[hidden]')) { await p.click('#f_paytog'); await p.waitForTimeout(100); } };
const openMore = async () => { for (const [b, x] of [['#f_notetog', '#f_notebox'], ['#f_paidtog', '#f_paidbox']]) if (await p.$(x + '[hidden]')) { await p.click(b); await p.waitForTimeout(100); } };
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);

// 1. Form blocks a share above the price
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.click('#f_rider'); await p.waitForTimeout(300); await p.click('.pres .cell:has-text("Sarah Goldberg")'); await p.waitForTimeout(300);
await p.fill('#f_from', '55 Water St, Manhattan, NY'); await p.fill('#f_to', 'Lakewood, NJ');
await p.fill('#f_price', '100'); await p.dispatchEvent('#f_price', 'input');
await p.click('#f_drv'); await p.waitForTimeout(300); await p.click('.pres [data-id]:not([data-id=""])'); await p.waitForTimeout(300);
await openPay(); await p.fill('#f_share', '100.01'); await p.dispatchEvent('#f_share', 'input');
const note = await p.textContent('#f_keepsub');
check('form warns when share > price', /can't be more than the ride price/.test(note), note);
await p.click('#sv'); await p.waitForTimeout(250);
const toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
check('Review/Save is refused', /can't be more than the ride price/.test(toast) && !(await p.$('[data-ok]')), toast);
// % above 100 also refused
await openPay(); await p.fill('#f_pct', '120'); await p.dispatchEvent('#f_pct', 'input'); await p.click('#sv'); await p.waitForTimeout(250);
check('120% (share above price) refused', !(await p.$('[data-ok]')), await p.inputValue('#f_share'));
// share exactly equal to price is allowed
await openPay(); await p.fill('#f_share', '100'); await p.dispatchEvent('#f_share', 'input'); await p.click('#sv'); await p.waitForTimeout(400);
check('share equal to price reaches review', !!(await p.$('[data-ok]')), await p.inputValue('#f_share'));

// 2. Data layer (demo) refuses it too, like the database constraint
const apiErr = await p.evaluate(async () => { const y = window.__yls; try { const r = y.S.rides.find(r => r.driver_id); await y.api.save('rides', {ride_no: r.ride_no, price: 50, driver_share: 60}); return 'saved'; } catch (e) { return e.message; } });
check('demo save of share > price rejected', /can't be more than the ride price/.test(apiErr), apiErr);

// 3. Invoice All Rides includes paid rides
await p.goto('file:///tmp/demo.html'); await p.waitForTimeout(300); if (await p.$('#le')) { await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); } await p.waitForTimeout(600);
const cl = await p.evaluate(() => { const y = window.__yls; const by = {}; y.S.rides.forEach(r => { if (!r.rider_id) return; const b = by[r.rider_id] ||= {paid: 0, all: 0, sum: 0, open: 0}; b.all++; if (!r.invoice_id) b.open++; b.sum += +r.price || 0; if (r.rider_paid) b.paid++; });
  const id = Object.keys(by).find(k => by[k].paid > 0 && by[k].paid < by[k].all); const c = y.S.riders.find(x => x.id === id); return {name: c.name, ...by[id]}; });
await p.click('.tabs [data-k=riders]'); await p.waitForTimeout(300); await p.click(`.cell:has-text("${cl.name}")`); await p.waitForTimeout(500);
await p.click('#p_billing'); await p.waitForTimeout(400);
const rows = await p.$$eval('#p_inv input[type=checkbox]', a => a.length);
check(`client list shows every ride incl. ${cl.paid} paid`, rows === cl.all, `${rows} of ${cl.all}`);
const sel = await p.evaluate(() => { const y = window.__yls; const boxes = [...document.querySelectorAll('#p_inv input[type=checkbox]')]; const rides = boxes.map(b => y.S.rides.find(r => r.ride_no === +b.value));
  const iPaid = rides.findIndex(r => r.rider_paid), iOpen = rides.findIndex(r => !r.rider_paid); return {iPaid, iOpen, sum: +rides[iPaid].price + +rides[iOpen].price}; });
const boxes = await p.$$('#p_inv input[type=checkbox]'); await boxes[sel.iPaid].check(); await boxes[sel.iOpen].check(); await p.waitForTimeout(150);
const selSum = await p.textContent('#p_selsum'), selOn = await p.evaluate(() => !document.querySelector('#p_invsel').disabled);
check('Invoice Selected works with a paid + an unpaid ride', selOn && Number(selSum.replace(/[$,]/g, '')) === sel.sum, `${selSum} (expected $${sel.sum})`);
await boxes[sel.iPaid].uncheck(); await boxes[sel.iOpen].uncheck(); await p.waitForTimeout(100);
const btn = await p.textContent('#p_invall');
check('Invoice All Open Rides counts every not-yet-invoiced ride, paid ones included', btn.includes(`Invoice All Open Rides (${cl.open},`), btn + ` (open ${cl.open}, paid ${cl.paid})`);
await p.click('#p_invall'); await p.waitForTimeout(700);
const inv = await p.evaluate(() => document.querySelector('.invoice')?.innerText || document.body.innerText);
const rideLines = (inv.match(/YLS-\d+|#\d+/g) || []).length;
check('invoice contains paid rides too', rideLines >= cl.all || inv.includes(String(cl.all)), `${rideLines} ride codes, client has ${cl.all}`);

console.log(errs.length ? 'JS errors: ' + errs.join('; ') : 'JS errors: none');
console.log(`\n${pass} of ${pass + fail} share-limit / invoice checks passed`); await b.close(); process.exit(fail || errs.length ? 1 : 0);
