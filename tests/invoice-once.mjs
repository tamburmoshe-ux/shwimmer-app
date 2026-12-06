// A ride can be on one invoice only; invoice names include the client's name. Demo build, no network.
// Run: node invoice-once.mjs
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const toast = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' / '));
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
const name = 'Sarah Goldberg';
await p.click('.tabs [data-k=riders]'); await p.waitForTimeout(300); await p.click(`[data-act=person][data-t=riders]:has-text("${name}")`); await p.waitForTimeout(500);
await p.click('#p_billing'); await p.waitForTimeout(400);
const total0 = await p.$$eval('#p_inv input', a => a.length);
const btn0 = await p.textContent('#p_invall');

// invoice two rides (one paid, one not)
const boxes = await p.$$('#p_inv input:not([disabled])'); await boxes[0].check(); await boxes[1].check();
const picked = await p.$$eval('#p_inv input:checked', a => a.map(x => +x.value));
await p.click('#p_invsel'); await p.waitForTimeout(700);
const title = await p.textContent('.sheet-bg:last-of-type .sh .ptt');
check('invoice name includes the client name', /^INV-\d{4} Sarah Goldberg$/.test(title.trim()), title);
const docTxt = await p.evaluate(() => document.querySelector('.invoice .inv-top').innerText);
check('client name printed in the invoice heading', docTxt.includes(name), docTxt.replace(/\n/g, ' '));
await p.keyboard.press('Escape'); await p.waitForTimeout(400);

// billing page refreshed in place: those rides are now locked
const locked = await p.$$eval('#p_inv input', (a, picked) => a.filter(x => picked.includes(+x.value)).map(x => x.disabled), picked);
check('invoiced rides can no longer be chosen', locked.length === 2 && locked.every(Boolean), JSON.stringify(locked));
const btn1 = await p.textContent('#p_invall');
const n0 = +btn0.match(/\((\d+),/)[1], n1 = +btn1.match(/\((\d+),/)[1];
check('"Invoice All Open Rides" now leaves those 2 out', n1 === n0 - 2, `${btn0.trim()} -> ${btn1.trim()}`);
check('every ride still listed (invoiced ones greyed)', (await p.$$eval('#p_inv input', a => a.length)) === total0, total0);
const listName = await p.$$eval('#p_invlist [data-inv] .grow span', s => s.map(x => x.textContent));
check('invoice list shows the name with the client', listName.some(x => /^INV-\d{4} Sarah Goldberg$/.test(x)), listName.slice(0, 2).join(' | '));

// trying again through the data layer is refused
const again = await p.evaluate(async picked => { try { await window.__yls.api.createInvoice(window.__yls.S.riders.find(r => r.name === 'Sarah Goldberg').id, picked, 1); return 'created'; } catch (e) { return e.message; } }, picked);
check('a second invoice for the same ride is refused', /^Already invoiced: #\d{4}, #\d{4}$/.test(again), again);

// invoice all open rides, then nothing is left to invoice
await p.click('#p_invall'); await p.waitForTimeout(700); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
const after = await p.textContent('#p_bill');
check('after invoicing all, the page says every ride is invoiced', after.includes('Every ride is already invoiced') && (await p.$$eval('#p_inv input:not([disabled])', a => a.length)) === 0, 'ok');
await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.keyboard.press('Escape'); await p.waitForTimeout(400);

// single ride from the ride view: an invoiced ride offers "Show Invoice", not a new one
await p.click('.tabs [data-k=rides]'); await p.click('[data-act=filter][data-k=all]'); await p.waitForTimeout(300);
await p.click(`.ride[data-id="${picked[0]}"] .rl`); await p.waitForTimeout(500);
const inv1 = await p.textContent('#sheet [data-act=invone]');
check('ride view offers Show Invoice for an invoiced ride', inv1.includes('Show Invoice'), inv1.trim());

console.log(errs.length ? 'JS errors: ' + errs.join('; ') : 'JS errors: none');
console.log(`\n${pass} of ${pass + fail} invoice checks passed`); await b.close(); process.exit(fail || errs.length ? 1 : 0);
