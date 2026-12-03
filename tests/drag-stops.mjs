// Drag the handle to move stops (and pickup/drop-off) up or down on the ride form. Demo build, no network.
// Run: node drag-stops.mjs
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], hasTouch: false, isMobile: false, viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const order = () => p.$$eval('#f_route input', a => a.map(x => x.value));
const drag = async (from, to) => { await (await p.$$('#f_route .trip'))[from].scrollIntoViewIfNeeded(); await p.waitForTimeout(150); const rows = await p.$$('#f_route .trip'); const h = await rows[from].$('.grip'); const hb = await h.boundingBox(); const tb = await rows[to].boundingBox();
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down();
  const ty = tb.y + tb.height / 2 + (to > from ? 6 : -6); for (let k = 1; k <= 8; k++) await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + (ty - hb.y - hb.height / 2) * k / 8);
  await p.screenshot({path: `/tmp/t/v2/drag-${from}-${to}.png`}); await p.mouse.up(); await p.waitForTimeout(300); };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.fill('#f_from', 'A Pickup St'); await p.click('#f_addstop'); await p.fill('#f_s0', 'S1 First Stop'); await p.click('#f_addstop'); await p.fill('#f_s1', 'S2 Second Stop'); await p.fill('#f_to', 'B Dropoff Ave'); await p.click('#f_price'); await p.waitForTimeout(300);
check('every row has a drag handle', (await p.$$('#f_route .grip')).length === 4, (await p.$$('#f_route .grip')).length);
check('start order', JSON.stringify(await order()) === JSON.stringify(['A Pickup St', 'S1 First Stop', 'S2 Second Stop', 'B Dropoff Ave']), (await order()).join(' > '));
await drag(2, 1);
check('drag stop 2 above stop 1', JSON.stringify(await order()) === JSON.stringify(['A Pickup St', 'S2 Second Stop', 'S1 First Stop', 'B Dropoff Ave']), (await order()).join(' > '));
await drag(1, 2);
check('drag it back down', JSON.stringify(await order()) === JSON.stringify(['A Pickup St', 'S1 First Stop', 'S2 Second Stop', 'B Dropoff Ave']), (await order()).join(' > '));
await drag(2, 3);
check('drag a stop below the drop-off: it becomes the drop-off', JSON.stringify(await order()) === JSON.stringify(['A Pickup St', 'S1 First Stop', 'B Dropoff Ave', 'S2 Second Stop']), (await order()).join(' > '));
const dots = await p.$$eval('#f_route .dot', d => d.map(x => x.className.replace('dot ', '')));
check('first row is pickup, last is drop-off, middle are stops', JSON.stringify(dots) === JSON.stringify(['a', 's', 's', 'b']), dots.join(','));
await drag(3, 2);
const tapHandle = await (await p.$$('#f_route .grip'))[1]; await tapHandle.click(); await p.waitForTimeout(150);
check('a plain tap on the handle changes nothing', JSON.stringify(await order()) === JSON.stringify(['A Pickup St', 'S1 First Stop', 'S2 Second Stop', 'B Dropoff Ave']), (await order()).join(' > '));
// saved in that order
await p.fill('#f_price', '100'); await p.dispatchEvent('#f_price', 'input');
await drag(2, 1); await p.click('#f_drv'); await p.waitForTimeout(300); await p.click('#picker .av-row[data-id=""]'); await p.waitForTimeout(200); await p.click('#sv'); await p.waitForTimeout(500);
const review = await p.evaluate(() => [...document.querySelectorAll('.sheet-bg')].pop().innerText);
check('review shows the new order', review.indexOf('S2 Second Stop') < review.indexOf('S1 First Stop') && review.indexOf('S2 Second Stop') > -1, 'S2 before S1');
await p.click('[data-ok]'); await p.waitForTimeout(700);
const saved = await p.evaluate(() => { const r = window.__yls.S.rides.find(x => x.pickup === 'A Pickup St'); return r ? [r.pickup, ...(r.stops || []), r.dropoff] : null; });
check('ride saved with stops in the new order', JSON.stringify(saved) === JSON.stringify(['A Pickup St', 'S2 Second Stop', 'S1 First Stop', 'B Dropoff Ave']), JSON.stringify(saved));
// touch drag (like a finger on a phone), sent as real touch events
{ const tctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}}); const t = await tctx.newPage(); t.on('pageerror', e => errs.push('touch: ' + e.message));
  await t.goto('file:///tmp/demo.html'); await t.fill('#le', 'a@b.c'); await t.fill('#lp', 'x'); await t.tap('#lb'); await t.waitForTimeout(600);
  await t.tap('.tabs [data-k=rides]'); await t.tap('#fab'); await t.waitForTimeout(400);
  await t.fill('#f_from', 'A'); await t.tap('#f_addstop'); await t.fill('#f_s0', 'S1'); await t.tap('#f_addstop'); await t.fill('#f_s1', 'S2'); await t.fill('#f_to', 'B'); await t.waitForTimeout(400);
  await (await t.$$('#f_route .trip'))[2].scrollIntoViewIfNeeded(); await t.waitForTimeout(200);
  const rows = await t.$$('#f_route .trip'); const hb = await (await rows[2].$('.grip')).boundingBox(); const tb = await rows[1].boundingBox();
  const cdp = await tctx.newCDPSession(t); const x = hb.x + hb.width / 2, y0 = hb.y + hb.height / 2, y1 = tb.y + tb.height / 2 - 6;
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y: y0}]});
  for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y0 + (y1 - y0) * k / 8}]});
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await t.waitForTimeout(300);
  const o = await t.$$eval('#f_route input', a => a.map(x => x.value));
  check('finger drag on a phone moves the stop', JSON.stringify(o) === JSON.stringify(['A', 'S2', 'S1', 'B']), o.join(' > ')); await tctx.close(); }

console.log(errs.length ? 'JS errors: ' + errs.join('; ') : 'JS errors: none');
console.log(`\n${pass} of ${pass + fail} drag checks passed`); await b.close(); process.exit(fail || errs.length ? 1 : 0);
