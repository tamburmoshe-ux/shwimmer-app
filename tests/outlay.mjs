// Money the driver paid for the client: added on top of the price, all of it to the driver, no percent taken.
// Demo build, no network.  Run: node outlay.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.click('#f_drv'); await p.waitForTimeout(300); await p.click('.cell.av-row:has-text("David Cohen")'); await p.waitForTimeout(300);
await p.fill('#f_price', '100'); await p.dispatchEvent('#f_price', 'input');
await p.click('#f_paytog'); await p.waitForTimeout(150);
const v = async () => ({price: await p.inputValue('#f_price'), share: await p.inputValue('#f_share'), gets: await p.textContent('#f_dgets'), keep: await p.textContent('#f_keep')});
let x = await v(); check('before: $100 at 70% = $70 share, you keep $30', x.share === '70' && x.keep === '$30', JSON.stringify(x));
await p.fill('#f_exp', '20'); await p.dispatchEvent('#f_exp', 'input'); await p.waitForTimeout(100);
x = await v(); check('driver paid $20: price becomes $120 (client pays it)', x.price === '120', x.price);
check('share still 70% of $100 = $70 (no percent on the $20)', x.share === '70', x.share);
check('driver gets $90 ($70 + all $20)', x.gets === '$90', x.gets);
check('you still keep $30', x.keep === '$30', x.keep);
await p.fill('#f_exp', '5'); await p.dispatchEvent('#f_exp', 'input'); await p.waitForTimeout(100);
x = await v(); check('lowering it to $5 takes $15 back off the price', x.price === '105' && x.keep === '$30' && x.gets === '$75', JSON.stringify(x));
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} outlay checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
