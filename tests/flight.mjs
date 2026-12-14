// Flight status on airport rides (1.13): New Ride asks for the flight with suggestions; the card shows on the ride and the driver link.
// Demo build, no network.  Run: node flight.mjs [light|dark]   (needs /tmp/demo.html)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const txt = async s => ((await p.textContent(s)) || '').replace(/\s+/g, ' ').trim();
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);

/* New Ride: no flight box until an airport is in the route */
await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(200); await p.click('#fab'); await p.waitForTimeout(500);
check('no flight box for a normal ride', await p.$eval('#f_fltbox', e => e.hidden), 'hidden');
await p.fill('#f_from', 'JFK Airport, Queens, NY'); await p.fill('#f_to', '120 Lee Ave, Brooklyn, NY'); await p.waitForTimeout(400);
check('pickup at JFK: flight box shows', !(await p.$eval('#f_fltbox', e => e.hidden)), await txt('#f_fltwhy'));
check('it says the flight lands at JFK', (await txt('#f_fltwhy')) === 'Pickup at JFK: landing time', await txt('#f_fltwhy'));
await p.click('#f_flt'); await p.type('#f_flt', 'b'); await p.waitForTimeout(500);
let sug = await p.$$eval('#f_fltbox li', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('one letter: airlines and live flights', sug.some(x => /B6 · JetBlue/.test(x)) && sug.some(x => /BA 117/.test(x)), sug.join(' / '));
await p.type('#f_flt', '611'); await p.waitForTimeout(300);
sug = await p.$$eval('#f_fltbox li', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('"B611": only matching JetBlue flights', sug.length === 3 && sug.every(x => /^B6 11/.test(x)), sug.join(' / '));
await p.screenshot({path: `/tmp/t/flt-${scheme}-1suggest.png`});
await p.click('#f_fltbox li:first-child'); await p.waitForTimeout(800);
check('picked: field shows the flight', (await p.inputValue('#f_flt')) === 'B6 1124', await p.inputValue('#f_flt'));
check('picked: where it comes from and when it lands', /JetBlue.*Lands/.test(await txt('#f_fltprev')), await txt('#f_fltprev'));
await p.screenshot({path: `/tmp/t/flt-${scheme}-2picked.png`});
/* typing the airline name finds the code */
await p.fill('#f_flt', ''); await p.type('#f_flt', 'el al'); await p.waitForTimeout(300);
sug = await p.$$eval('#f_fltbox li', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('"el al" suggests LY', sug.some(x => /^LY · El Al/.test(x)), sug.join(' / '));
await p.click('#f_fltbox li:has-text("El Al")'); await p.waitForTimeout(200);
check('airline picked: code filled, waits for the number', (await p.inputValue('#f_flt')) === 'LY ', JSON.stringify(await p.inputValue('#f_flt')));
await p.type('#f_flt', '1'); await p.waitForTimeout(200);
sug = await p.$$eval('#f_fltbox li', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('"LY 1": live El Al flights', sug.some(x => /^LY 1 /.test(x)), sug.join(' / '));
await p.keyboard.press('Enter'); await p.waitForTimeout(700);
check('Enter keeps the typed number and checks it', (await p.inputValue('#f_flt')) === 'LY 1' && /El Al/.test(await txt('#f_fltprev')), await txt('#f_fltprev'));
/* drop-off at the airport */
await p.fill('#f_from', '1 Main St, Monsey, NY'); await p.fill('#f_to', 'Newark Liberty Airport, NJ'); await p.waitForTimeout(400);
check('drop-off at Newark: leaving from EWR', (await txt('#f_fltwhy')) === 'Drop-off at EWR: departure time', await txt('#f_fltwhy'));
const row = await p.evaluate(() => { const s = document.querySelector('#f_flt'); return s.value; });
check('flight number kept', row === 'LY 1', row);
/* drop-off at JFK but the flight lands at JFK: the flight decides, codes not cities */
await p.fill('#f_to', 'JFK Airport, Queens, NY'); await p.waitForTimeout(400);
await p.fill('#f_flt', 'B6 1002'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
check('drop-off at JFK: departure time', (await txt('#f_fltwhy')) === 'Drop-off at JFK: departure time', await txt('#f_fltwhy'));
check('airport codes, and a warning when the flight leaves from elsewhere', /· [A-Z]{3} → JFK/.test(await txt('#f_fltprev')) && /leaves from [A-Z]{3}, not JFK/.test(await txt('#f_fltprev')), await txt('#f_fltprev'));
await p.evaluate(() => { document.querySelectorAll('.sheet-bg').forEach(x => x.remove()); });

/* the office ride view: the JFK ride in the demo has flight B6 1124 */
await p.goto('file:///tmp/demo.html'); await p.waitForTimeout(700);
const no = await p.evaluate(() => window.__yls.S.rides.find(r => r.flight_no).ride_no);
await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(200);
await p.evaluate(no => { const r = window.__yls.S.rides.find(x => x.ride_no === no); window.__yls.rideView ? window.__yls.rideView(r) : null; }, no);
if (!(await p.$('#rv_flt'))) { await p.click(`text=Lakewood`); await p.waitForTimeout(500); }
await p.waitForSelector('#rv_flt .flt-eta', {timeout: 4000}).catch(() => {});
check('ride view: flight card', /B6 1124 lands at JFK.*Terminal 5/.test(await txt('#rv_flt')), await txt('#rv_flt'));
check('card: late badge and time left', /28 min late/.test(await txt('#rv_flt')) && /left/.test(await txt('#rv_flt')), await txt('#rv_flt .flt-ends'));
await p.$eval('#rv_flt', e => e.scrollIntoView({block: 'center'})); await p.waitForTimeout(1200);
await p.screenshot({path: `/tmp/t/flt-${scheme}-3office.png`});
await p.click('#rv_flt .flt-rl'); await p.waitForTimeout(450);
check('reload: busy with the running line', await p.$eval('#rv_flt', e => e.classList.contains('busy') && e.querySelector('.tp-rim').style.display !== 'none'), 'busy');
await p.screenshot({path: `/tmp/t/flt-${scheme}-4reload.png`});
await p.waitForTimeout(1500);
check('reload done: back to normal', await p.$eval('#rv_flt', e => !e.classList.contains('busy')), 'done');

/* driver link */
const d = await ctx.newPage(); d.on('pageerror', e => errs.push(e.message));
await d.goto('file:///tmp/demo.html?flight=1&trip=' + 'cd'.repeat(24)); await d.waitForTimeout(700);
if (await d.$('#t_yes')) { await d.click('#t_yes'); await d.waitForTimeout(900); }
await d.waitForTimeout(500);
await d.screenshot({path: `/tmp/t/flt-${scheme}-5driver-loading.png`});
await d.waitForTimeout(1400);
const dt = ((await d.textContent('#t_flt')) || '').replace(/\s+/g, ' ');
check('driver link: flight card', /B6 1124 lands at JFK/.test(dt), dt);
check('driver screen still fits (no scroll)', await d.evaluate(() => { const pg = document.querySelector('.tpage.tp-fix'); return pg.scrollHeight <= pg.clientHeight + 1; }), 'fits');
await d.waitForTimeout(800); await d.screenshot({path: `/tmp/t/flt-${scheme}-6driver.png`});
check('no page errors', !errs.length, errs.join(' / '));
console.log(`${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
