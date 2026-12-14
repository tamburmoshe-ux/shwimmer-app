// Each driver's own pay rate (percent or fixed amount), set in the driver's contact; fills the ride's driver pay,
// which stays editable. Demo build, no network.  Run: node driver-pay.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
const openPay = async () => { if (await p.$('#f_drvbox[hidden]')) { await p.click('#f_paytog'); await p.waitForTimeout(100); } };
const openMore = async () => { for (const [b, x] of [['#f_notetog', '#f_notebox'], ['#f_paidtog', '#f_paidbox']]) if (await p.$(x + '[hidden]')) { await p.click(b); await p.waitForTimeout(100); } };
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const shot = async n => { await p.waitForTimeout(300); await p.screenshot({path: `/tmp/t/v2/r6-${scheme}-${n}.png`}); };
const closeAll = async () => { for (let i = 0; i < 6 && await p.$('#sheet .sheet'); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(250); } };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
const drv = n => p.evaluate(n => window.__yls.S.drivers.find(d => d.name === n), n);

// driver contact: Payment and billing section with Pay Rate
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);
await p.click('[data-act=person][data-t=drivers]:has-text("Marcus Reed")'); await p.waitForTimeout(500);
const heads = await p.$$eval('#sheet .hd', h => h.map(x => x.textContent.trim()));
check('driver contact has a "Payment and billing" section', heads.includes('Payment and billing'), heads.join(' / '));
check('Pay Rate shows the fixed amount', /\$60(\.00)? per ride/.test(await p.textContent('#p_pay')), (await p.textContent('#p_pay')).trim());
const fit = await p.evaluate(() => { const s = document.querySelector('#sheet .sheet'); return [s.scrollHeight, s.clientHeight]; });
check('driver contact still fits the screen', fit[0] <= fit[1] + 1, fit.join(' vs '));
await shot('1driver');
await p.click('#p_pay'); await p.waitForTimeout(400);
await p.click('.layer #p_ptype [data-v=percent], #p_ptype [data-v=percent]'); await p.fill('#p_pval', '80'); await shot('2payrate');
await p.click('.layer [data-ok], [data-ok]:visible'); await p.waitForTimeout(400);
check('switch to 80% saves right away', (await drv('Marcus Reed')).pay_type === 'percent' && (await drv('Marcus Reed')).pay_value === 80 && /80% of the price/.test(await p.textContent('#p_pay')), JSON.stringify(await drv('Marcus Reed')).slice(0, 200));
await closeAll();

// ride form: picking the driver fills in their rule, still editable
const pickDriver = async n => { await p.click('#f_drv'); await p.waitForTimeout(300); await p.click(`.cell.av-row:has-text("${n}")`); await p.waitForTimeout(300); };
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.fill('#f_price', '200'); await p.dispatchEvent('#f_price', 'input');
await pickDriver('Marcus Reed');
check('Marcus (80%): share = 80% of $200 = $160', (await p.inputValue('#f_pct')) === '80' && (await p.inputValue('#f_share')) === '160', (await p.inputValue('#f_pct')) + '% / $' + await p.inputValue('#f_share'));
await pickDriver('David Cohen');
check('David (no rule): default 70%', (await p.inputValue('#f_pct')) === '70' && (await p.inputValue('#f_share')) === '140', (await p.inputValue('#f_pct')) + '% / $' + await p.inputValue('#f_share'));
await closeAll();
// set Marcus back to a fixed amount via Edit Contact (••• menu)
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);
await p.click('[data-act=person][data-t=drivers]:has-text("Marcus Reed")'); await p.waitForTimeout(500);
await p.click('#sheet #sv'); await p.waitForTimeout(300); await p.click('.as button:has-text("Edit Contact")'); await p.waitForTimeout(500);
check('Edit Contact also has the pay rate', !!(await p.$('#p_ptype')), 'p_ptype present');
check('1.15: Per ride is no longer offered', !(await p.$('#p_ptype [data-v=amount]')), (await p.$$eval('#p_ptype button', e => e.map(x => x.textContent))).join('|'));
await p.click('[data-ok]:visible'); await p.waitForTimeout(500);
/* a driver who already had a fixed amount per ride (from before 1.15) keeps it */
await p.evaluate(() => Object.assign(window.__yls.S.drivers.find(d => d.name === 'Marcus Reed'), {pay_type: 'amount', pay_value: 55}));
check('fixed $55 kept on an older driver', (await drv('Marcus Reed')).pay_type === 'amount' && (await drv('Marcus Reed')).pay_value === 55, JSON.stringify([(await drv('Marcus Reed')).pay_type, (await drv('Marcus Reed')).pay_value]));
await closeAll();
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.fill('#f_price', '200'); await p.dispatchEvent('#f_price', 'input');
await pickDriver('Marcus Reed');
check('Marcus (fixed $55): share = $55 whatever the price', (await p.inputValue('#f_share')) === '55', '$' + await p.inputValue('#f_share'));
await p.fill('#f_price', '300'); await p.dispatchEvent('#f_price', 'input'); await p.waitForTimeout(100);
check('fixed amount stays when the price changes', (await p.inputValue('#f_share')) === '55', '$' + await p.inputValue('#f_share'));
await openPay(); await p.$eval('#f_share', (e, v) => e.value = v, '70'); await p.dispatchEvent('#f_share', 'input'); await p.waitForTimeout(100);
check('still editable on the ride', (await p.inputValue('#f_share')) === '70' && /Driver gets/.test(await p.textContent('#sheet')), '$' + await p.inputValue('#f_share'));
await shot('3ride');
await closeAll();

// new driver with a pay rate
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300); await p.click('[data-act=newperson][data-t=drivers]'); await p.waitForTimeout(400);
await p.fill('#p_name', 'Test Driver'); await p.click('#p_ptype [data-v=hour]'); await p.fill('#p_pval', '45'); await p.click('#sheet [data-ok], #sheet #sv'); await p.waitForTimeout(500);
const td = await drv('Test Driver');
check('new driver saved with $45 per hour', td && td.pay_type === 'hour' && td.pay_value === 45, JSON.stringify(td && [td.pay_type, td.pay_value]));
// "None": no pay filled in on rides
await closeAll(); await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);
await p.click('[data-act=person][data-t=drivers]:has-text("Ahmed Khan")'); await p.waitForTimeout(500);
await p.click('#p_pay'); await p.waitForTimeout(400);
await p.click('#p_ptype [data-v=none]'); await p.waitForTimeout(100);
check('None hides the amount field', await p.isHidden('#p_pvalbox'), 'hidden');
await p.click('[data-ok]:visible'); await p.waitForTimeout(400);
check('None saved and shown on the contact', /None/.test(await p.textContent('#p_pay')) && (await drv('Ahmed Khan')).pay_value == null && (await drv('Ahmed Khan')).pay_type === 'amount', (await p.textContent('#p_pay')).trim());
await closeAll(); await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.fill('#f_price', '200'); await p.dispatchEvent('#f_price', 'input');
await pickDriver('Ahmed Khan'); await p.waitForTimeout(200);
check('driver with None: pay left empty, pay fields open to type it', (await p.inputValue('#f_share')) === '' && await p.isVisible('#f_pct') && /Not set/.test(await p.textContent('#f_paysum')), `share "${await p.inputValue('#f_share')}", ${await p.textContent('#f_paysum')}`);
await p.$eval('#f_share', (e, v) => e.value = v, '90'); await p.dispatchEvent('#f_share', 'input'); await p.waitForTimeout(100);
check('typing the pay works', /\$90/.test(await p.textContent('#f_paysum')) && (await p.textContent('#f_keep')) === '$110', (await p.textContent('#f_paysum')) + ' / keep ' + await p.textContent('#f_keep'));
await closeAll();

// Mark paid on a ride row: separate choices for client and driver
await closeAll(); await p.click('.tabs [data-k=rides]'); await p.click('[data-act=filter][data-k=all]'); await p.waitForTimeout(300);
const no = await p.evaluate(() => window.__yls.S.rides.find(r => !r.rider_paid && r.driver_id && !r.driver_settled).ride_no);
await p.click(`[data-act=markpaid][data-id="${no}"]`); await p.waitForTimeout(300); await shot('4markpaid');
const opts = await p.$$eval('.as button', a => a.map(x => x.textContent.trim()));
check('Mark paid offers client, driver and both', opts.some(o => o.startsWith('Mark Client as Paid')) && opts.some(o => o.startsWith('Mark Driver as Paid')) && opts.includes('Mark Both as Paid'), opts.join(' | '));
await p.click('.as button:has-text("Mark Driver as Paid")'); await p.waitForTimeout(400);
const r1 = await p.evaluate(no => window.__yls.S.rides.find(r => r.ride_no === no), no);
check('Mark Driver as Paid only pays the driver', r1.driver_settled === true && r1.rider_paid === false, JSON.stringify([r1.driver_settled, r1.rider_paid]));
await p.click(`[data-act=markpaid][data-id="${no}"]`); await p.waitForTimeout(300);
const opts2 = await p.$$eval('.as button', a => a.map(x => x.textContent.trim()));
check('after that only the client choice is left', opts2.some(o => o.startsWith('Mark Client as Paid')) && !opts2.some(o => /Driver|Both/.test(o)), opts2.join(' | '));
await p.click('.as button:has-text("Mark Client as Paid")'); await p.waitForTimeout(400);
check('button gone once both are paid', !(await p.$(`[data-act=markpaid][data-id="${no}"]`)), 'no button');
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} driver-pay checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
