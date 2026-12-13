// Drivers by car type: pick it on the driver, filter the Drivers list by it, find drivers by it in New Ride.
// Demo build, no network.  Run: node car-type.mjs [light|dark]   (needs /tmp/demo.html)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const rows = () => p.$$eval('#main .av-row .grow > span:first-child', e => e.map(x => x.textContent.trim()));
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);

const chipsTxt = await p.$$eval('.cars button', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('car type bar: All cars, then types in size order', chipsTxt.join('|') === 'All cars|Car 1|SUV 1|Large SUV 1|Minivan 1', chipsTxt.join('|'));
check('each driver row shows the car type', /Large SUV/.test(await p.textContent('#main .grp')), 'shown');
await p.screenshot({path: `/tmp/t/car-${scheme}-1list.png`});
await p.$eval('.cars', e => e.scrollLeft = 400); await p.click('.cars [data-car="Minivan"]'); await p.waitForTimeout(150);
check('the bar stays scrolled where it was', await p.$eval('.cars', e => e.scrollLeft) > 0, await p.$eval('.cars', e => e.scrollLeft));
check('tap Minivan: only the minivan driver', (await rows()).join() === 'Yossi Levi', (await rows()).join());
await p.screenshot({path: `/tmp/t/car-${scheme}-2minivan.png`});
await p.click('.cars [data-car=""]'); await p.waitForTimeout(150);
check('All cars: everyone again', (await rows()).length === 4, (await rows()).join());
await p.fill('#q', 'suv'); await p.waitForTimeout(150);
check('typing "suv" finds SUV and Large SUV drivers', (await rows()).sort().join() === 'David Cohen,Marcus Reed', (await rows()).join());
await p.fill('#q', ''); await p.waitForTimeout(100);

/* set a car type on a driver */
await p.click('#main .av-row:has-text("Ahmed Khan")'); await p.waitForTimeout(300);
check('driver page shows the car type', /Car/.test(await p.textContent('.ph-head .chips')), await p.textContent('.ph-head .chips'));
await p.click('#sv'); await p.waitForTimeout(250); await p.click('text=Edit Contact'); await p.waitForTimeout(400);
await p.selectOption('#p_car', 'Van'); await p.screenshot({path: `/tmp/t/car-${scheme}-3edit.png`});
await p.click('.layer [data-ok], [data-ok]'); await p.waitForTimeout(400);
const saved = await p.evaluate(() => window.__yls.S.drivers.find(d => d.name === 'Ahmed Khan').car_type);
check('Edit: car type saved', saved === 'Van', saved);

/* New Ride driver search */
await p.evaluate(() => { document.querySelectorAll('.sheet-bg').forEach(x => x.remove()); });
await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(200); await p.click('#fab'); await p.waitForTimeout(400);
const dq = await p.$('#f_drv input'); await dq.click(); await dq.fill('minivan'); await p.waitForTimeout(150);
const hits = await p.$$eval('#f_drv .pres .av-row[data-id]:not([data-id=""]) .grow', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('New Ride: "minivan" finds Yossi and shows his car', hits.length === 1 && /Yossi Levi.*Minivan/.test(hits[0]), hits.join(' / '));
await p.screenshot({path: `/tmp/t/car-${scheme}-4newride.png`});
check('no page errors', !errs.length, errs.join(' / '));
console.log(`${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
