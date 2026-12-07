// Adding a stop mid-trip: "Drive there now" or "After the current drive"; the Drive button follows the route.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch();
let pass = 0, n = 0; const check = (name, ok, info = '') => { n++; if (ok) pass++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? ' | ' + info : '')); };
const run = async (tok, fn) => { const ctx = await b.newContext({viewport: {width: 390, height: 664}}); const p = await ctx.newPage(); const pops = []; ctx.on('page', x => { if (x !== p) { pops.push(1); x.close().catch(() => {}); } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file:///tmp/demo.html?trip=' + tok); await p.waitForTimeout(600); if (await p.$('#t_yes')) await p.click('#t_yes'); await p.waitForTimeout(900);
  await fn(p, pops); check('no JS errors', !errs.length, errs.join(' | ')); await ctx.close(); };
const lbl = async p => (await p.innerText('#t_main')).trim();
const main = async (p, k = 1) => { for (let i = 0; i < k; i++) { await p.click('#t_main'); await p.waitForTimeout(350); } };
const stops = (p, tok) => p.evaluate(t => window.__yls.api.trip(t).then(x => x.stops), tok);
const add = async (p, addr) => { await p.click('#t_addstop'); await p.waitForTimeout(300); await p.fill('#ts_addr', addr); await p.click('[data-ok]'); await p.waitForTimeout(700); };

/* 1) before pickup: just added, no question */
await run('cd'.repeat(24), async p => {
  await add(p, 'Early Stop, NY');
  check('before pickup: no question, stop added', !(await p.$('.as')) && JSON.stringify(await stops(p, 'cd'.repeat(24))) === '["Early Stop, NY"]');
});
/* 2) client in the car, one stop, driving to it: "After the current drive" */
await run('ef'.repeat(24), async (p, pops) => {
  const T = 'ef'.repeat(24);
  await p.evaluate(t => window.__yls.api.tripStops(t, ['Stop A, Brooklyn']), T); await p.evaluate(t => window.__yls.renderTrip(t), T); await p.waitForTimeout(800);
  await main(p, 4); // Drive to Pickup, Arrived, Picked Up, Drive to Stop 1
  check('driving to Stop 1', await lbl(p) === 'Arrived at Stop 1', await lbl(p));
  await add(p, 'Pharmacy, NY');
  const q = await p.$eval('.as', e => e.innerText).catch(() => '');
  check('asks: now or after the current drive', /now, or after the current drive/.test(q) && /Drive there now/.test(q) && /After the current drive/.test(q), q.replace(/\n/g, ' / '));
  await p.click('.as button:has-text("After the current drive")'); await p.waitForTimeout(700);
  check('later: new stop goes right after Stop A', JSON.stringify(await stops(p, T)) === '["Stop A, Brooklyn","Pharmacy, NY"]', JSON.stringify(await stops(p, T)));
  check('still driving to Stop 1', await lbl(p) === 'Arrived at Stop 1', await lbl(p));
  await main(p, 1); check('after arriving: Drive to Stop 2 (the new stop)', await lbl(p) === 'Drive to Stop 2', await lbl(p));
  const r = await p.locator('#t_route .tp-step[data-leg="2"]').innerText(); check('Stop 2 is the pharmacy', /Pharmacy/.test(r), r.replace(/\n/g, ' '));
  const st = await p.evaluate(t => window.__yls.api.trip(t).then(x => x.status), T); check('office gets the route-changed mark', !!st.route_at);
});
/* 3) driving to the drop-off: only "Drive there now"; it opens the map and becomes the target */
await run('ab'.repeat(24), async (p, pops) => {
  const T = 'ab'.repeat(24);
  await p.evaluate(t => window.__yls.api.tripStops(t, []), T); await p.evaluate(t => window.__yls.renderTrip(t), T); await p.waitForTimeout(800);
  await main(p, 4); // Drive to Pickup, Arrived, Picked Up, Drive to Drop-off
  check('driving to the drop-off', await lbl(p) === 'Dropped Off', await lbl(p));
  const before = pops.length;
  await add(p, 'Gas Station, NJ');
  const q = await p.$eval('.as', e => e.innerText).catch(() => '');
  check('heading to drop-off: only "Drive there now"', /now\? It goes before the drop-off/.test(q) && /Drive there now/.test(q) && !/After the current drive/.test(q), q.replace(/\n/g, ' / '));
  await p.click('.as button:has-text("Drive there now")'); await p.waitForTimeout(800);
  check('now: opens the map', pops.length === before + 1);
  check('now: stop is before the drop-off', JSON.stringify(await stops(p, T)) === '["Gas Station, NJ"]');
  check('now: driving to Stop 1', await lbl(p) === 'Arrived at Stop 1', await lbl(p));
  await main(p, 1); check('then: Drive to Drop-off', await lbl(p) === 'Drive to Drop-off', await lbl(p));
});
/* 4) waiting at a stop: "Drive there now" goes to the new stop next */
await run('ef'.repeat(24), async (p, pops) => {
  const T = 'ef'.repeat(24);
  await p.evaluate(t => window.__yls.api.tripStops(t, ['Stop A, Brooklyn']), T); await p.evaluate(t => window.__yls.renderTrip(t), T); await p.waitForTimeout(800);
  const lab = await lbl(p); if (lab !== 'Drive to Pickup') console.log('(state carried over:', lab, ')');
});
console.log(`\n${pass} of ${n} add-midtrip checks passed`);
await b.close();
