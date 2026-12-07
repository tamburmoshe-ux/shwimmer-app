// Live rides on the dashboard + driver link shares live location (fake GPS). Demo build; the map tiles
// (openstreetmap.org) and Google are blocked, so nothing leaves this machine.  Run: node live.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch();
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const errs = [];
const mk = async (perm) => {
  const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme,
    permissions: perm ? ['geolocation'] : [], geolocation: {latitude: 40.7128, longitude: -74.006, accuracy: 9}});
  const frames = []; await ctx.route(/openstreetmap|googleapis|google\.com/, r => { frames.push(r.request().url()); r.fulfill({status: 200, contentType: 'text/html', body: '<body style="background:#cde">map</body>'}); });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); return {ctx, p, frames};
};

// --- admin dashboard ---
{ const {p, frames} = await mk(false);
  await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(700);
  const hd = await p.textContent('#livebox .hd');
  check('dashboard shows "Live now" with the live ride', /Live now · 1/.test(hd), hd.trim());
  const row = await p.textContent('#livebox [data-act=live]');
  check('live row: driver, client, started, last location', /Yossi Levi/.test(row) && /Brian Murphy/.test(row) && /On the way to stop 1 · wait 12 min · paid \$8 · seen just now/.test(row), row.replace(/\s+/g, ' ').trim());
  const fit = await p.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
  check('dashboard still fits the screen', fit[0] <= fit[1] + 1, fit.join(' vs '));
  await p.waitForTimeout(200); await p.screenshot({path: `/tmp/t/v2/r7-${scheme}-1home.png`});
  // a driver opens a link with location off: shows right away, with the open time
  await p.evaluate(async () => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_id && !r.driver_token && r.ride_no < 40); const tok = await y.api.tripLink(r.ride_no); await y.api.tripOpened(tok); });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500);
  const rows2 = await p.$$eval('#livebox [data-act=live]', a => a.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  check('opened link with location off shows on Live now', rows2.length === 2 && rows2.some(t => /Opened \d{1,2}:\d\d [AP]M, not started · location off/.test(t)), rows2.join(' || '));
  await p.screenshot({path: `/tmp/t/v2/r9-${scheme}-home.png`});
  await p.click('#livebox [data-act=live]:has-text("Yossi Levi")'); await p.waitForTimeout(600);
  const src = await p.getAttribute('#lv_map', 'src');
  check('live view shows the driver on a map', /marker=40\.6215,-74\.0712/.test(src || ''), (src || '').slice(0, 120));
  const gm = await p.getAttribute('.sheet-bg a.tp-nav', 'href');
  check('"Open in Google Maps" points at the driver', /query=40\.6215%2C-74\.0712/.test(gm || ''), gm);
  check('call and text the driver', !!(await p.$('.sheet-bg a[href^="tel:"]')) && !!(await p.$('.sheet-bg a[href^="sms:"]')), 'tel + sms');
  await p.screenshot({path: `/tmp/t/v2/r7-${scheme}-2live.png`});
  // driver moves: map follows on the next refresh, without reloading when nothing changed
  const n0 = frames.filter(u => /openstreetmap/.test(u)).length;
  await p.evaluate(() => window.__yls.api.liveRides && 0);
  await p.evaluate(async () => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_token); await y.api.tripLocation(r.driver_token, {lat: 40.65, lng: -74.1, acc: 8}); });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500);
  check('map moves when the driver moves', /marker=40\.65,-74\.1/.test(await p.getAttribute('#lv_map', 'src')), (await p.getAttribute('#lv_map', 'src')).slice(-40));
  const n1 = frames.filter(u => /openstreetmap/.test(u)).length;
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500);
  const n2 = frames.filter(u => /openstreetmap/.test(u)).length;
  check('map does not reload when the location is the same', n2 === n1 && n1 > n0, `${n0} → ${n1} → ${n2}`);
  // the driver finishes: the live view says so and the dashboard empties
  await p.evaluate(async () => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_token); await y.api.tripFinish(r.driver_token, '', {wait: null, tolls: null, paid: null}); });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(600);
  check('live view shows "Trip finished" once the driver finishes', /Trip finished/.test(await p.textContent('#lv')), (await p.textContent('#lv')).trim().slice(0, 60));
  const fin = await p.evaluate(() => window.__yls.S.rides.find(r => r.driver_finished_at));
  check('finished ride keeps no location', fin && fin.driver_lat == null && fin.driver_lng == null, JSON.stringify(fin && [fin.driver_lat, fin.driver_lng]));
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  check('dashboard: finished ride gone, opened one stays', (await p.$$('#livebox [data-act=live]')).length === 1 && /Opened /.test(await p.textContent('#livebox')), (await p.textContent('#livebox')).replace(/\s+/g, ' ').trim());
}

// --- driver link: allowed ---
const tok = 'ab'.repeat(24);
{ const {p} = await mk(true);
  await p.goto('file:///tmp/demo.html?trip=' + tok); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(900);
  const sub = await p.textContent('#t_locsub');
  check('driver link asks and then shares location', /^Location shared with the office/.test(sub), sub);
  const sent = await p.evaluate(() => window.__yls.api && 1);
  const fit = await p.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
  check('driver page still fits one screen', fit[0] <= fit[1] + 1, fit.join(' vs '));
  await p.screenshot({path: `/tmp/t/v2/r7-${scheme}-3driver.png`});
  await p.click('#t_main'); await p.waitForTimeout(900);
  check('location keeps going after Drive to Pickup', /^Location shared/.test(await p.textContent('#t_locsub')), await p.textContent('#t_locsub'));
}
// --- driver link: Go only opens the map; the main button steps through the trip ---
{ const {p} = await mk(false);
  await p.goto('file:///tmp/demo.html?trip=' + 'ef'.repeat(24)); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(900);
  const sub = async i => (await p.textContent(`.tp-step[data-leg="${i}"] .sec`)).trim();
  const lbl = async () => (await p.innerText('#t_main')).trim();
  const main = async () => { const [x] = await Promise.all([p.waitForEvent('popup', {timeout: 1500}).catch(() => null), p.click('#t_main')]); if (x) await x.close(); await p.waitForTimeout(300); };
  const last = (await p.$$('.tp-step')).length - 1;
  const [pop] = await Promise.all([p.waitForEvent('popup', {timeout: 3000}).catch(() => null), p.click('.tp-step[data-leg="0"] [data-go]')]); if (pop) await pop.close(); await p.waitForTimeout(300);
  check('Go does not start the trip or change the status', !/On the way/.test(await sub(0)) && await lbl() === 'Drive to Pickup', (await sub(0)) + ' | ' + (await lbl()));
  await main();
  check('Drive to Pickup: "On the way", started, button says Arrived at Pickup', /Pickup · On the way/.test(await sub(0)) && /Started\s*\d{1,2}:\d\d/.test(await p.textContent('.tp-who')) && await lbl() === 'Arrived at Pickup', await sub(0));
  await main();
  check('Arrived: shows arrival time and waiting', /Pickup · Arrived \d{1,2}:\d\d [AP]M, waiting 0 min/.test(await sub(0)), await sub(0));
  await p.fill('#t_wm', '15'); await p.dispatchEvent('#t_wm', 'input');
  check('waiting at pickup: button says Picked Up', await lbl() === 'Picked Up', await lbl());
  await main();
  check('Picked up: pickup shows the time', /Pickup · Picked up \d{1,2}:\d\d [AP]M/.test(await sub(0)), await sub(0));
  for (let k = 0; k < 8 && !/Drive to Drop-off/.test(await lbl()); k++) await main();
  await main();
  check('Drive to Drop-off: on the way to drop-off', /Drop-off · On the way/.test(await sub(last)) && await lbl() === 'Dropped Off', (await sub(last)) + ' | ' + (await lbl()));
  await main();
  check('Dropped off: shows the time, pickup keeps its time, Finish shows', /Drop-off · Dropped off \d{1,2}:\d\d [AP]M/.test(await sub(last)) && /Picked up/.test(await sub(0)) && await p.isVisible('#t_fin'), (await sub(0)) + ' | ' + (await sub(last)));
  const fit = await p.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
  check('driver page with status still fits one screen', fit[0] <= fit[1] + 1, fit.join(' vs '));
  await p.screenshot({path: `/tmp/t/v2/r11-${scheme}-driver.png`});
}
// --- office: Picked up / Dropped off on the dashboard ---
{ const {p} = await mk(false);
  await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(700);
  const t0 = new Date(Date.now() - 9 * 60000).toISOString();
  await p.evaluate(async t0 => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_token); await y.api.tripStatus(r.driver_token, {leg: 1, phase: 'to', at: t0, picked: t0, wait: 0, paid: 0}); }, t0);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500);
  check('dashboard: "Picked up 3:05 PM · On the way to stop 1"', /Picked up \d{1,2}:\d\d [AP]M · On the way to stop 1/.test(await p.textContent('#livebox')), (await p.textContent('#livebox')).replace(/\s+/g, ' ').slice(0, 110));
  await p.evaluate(async t0 => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_token); await y.api.tripStatus(r.driver_token, {leg: 2, phase: 'done', at: new Date().toISOString(), picked: t0, wait: 0, paid: 0}); }, t0);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500);
  check('dashboard: "Dropped off …"', /Dropped off \d{1,2}:\d\d [AP]M/.test(await p.textContent('#livebox')), (await p.textContent('#livebox')).replace(/\s+/g, ' ').slice(0, 110));
  await p.click('#livebox [data-act=live]:has-text("Yossi Levi")'); await p.waitForTimeout(500);
  const steps = await p.$$eval('.lv-step .sec', a => a.map(x => x.textContent.trim()));
  check('live view: each address with its time', /Pickup · Picked up/.test(steps[0]) && /Drop-off · Dropped off/.test(steps[steps.length - 1]), steps.join(' | '));
  await p.screenshot({path: `/tmp/t/v2/r14-${scheme}-office.png`});
}
// --- driver link: denied ---
{ const {p} = await mk(false);
  await p.goto('file:///tmp/demo.html?trip=' + tok); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(1500);
  const sub = await p.textContent('#t_locsub');
  check('denied: says Off and offers Turn On', /^Location off/.test(sub) && await p.isVisible('#t_locbtn'), sub);
  await p.screenshot({path: `/tmp/t/v2/r7-${scheme}-4denied.png`});
}
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} live checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
