// Driver car model: suggestions from typical US cars, picking one sets the car type, free text still allowed, search by model.
// Demo build, no network.  Run: node car-model.mjs [light|dark]   (needs /tmp/demo.html)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const sugg = () => p.$$eval('.carm .pres:not([hidden]) .cell', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
const drv = n => p.evaluate(n => window.__yls.S.drivers.find(d => d.name === n), n);
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);
check('driver row shows model and type', /Chevrolet Suburban · Large SUV/.test(await p.textContent('#main .grp')), 'shown');
await p.screenshot({path: `/tmp/t/model-${scheme}-1list.png`});
await p.fill('#q', 'pacif'); await p.waitForTimeout(150);
const r = await p.$$eval('#main .av-row .grow > span:first-child', e => e.map(x => x.textContent.trim()));
check('Drivers search finds by model', r.join() === 'Yossi Levi', r.join());
await p.fill('#q', ''); await p.waitForTimeout(100);

/* edit Ahmed: type "sub", pick Suburban → type becomes Large SUV */
await p.click('#main .av-row:has-text("Ahmed Khan")'); await p.waitForTimeout(300);
await p.click('#sv'); await p.waitForTimeout(250); await p.click('text=Edit Contact'); await p.waitForTimeout(400);
await p.click('#p_model'); await p.keyboard.type('escal'); await p.waitForTimeout(150);
const s1 = await sugg();
check('"escal" suggests Escalade models with their type', s1.length >= 2 && s1.every(x => /Escalade.*Large SUV/.test(x)), s1.join(' / '));
await p.screenshot({path: `/tmp/t/model-${scheme}-2suggest.png`});
await p.fill('#p_model', ''); await p.keyboard.type('chev sub'); await p.waitForTimeout(150);
const s2 = await sugg(); check('"chev sub" → Chevrolet Suburban', s2[0] && /^Chevrolet Suburban/.test(s2[0]), s2.join(' / '));
await p.fill('#p_model', ''); await p.keyboard.type('sprin'); await p.waitForTimeout(150);
await p.click('.carm .pres .cell'); await p.waitForTimeout(150);
check('pick fills the model', await p.inputValue('#p_model') === 'Mercedes-Benz Sprinter', await p.inputValue('#p_model'));
check('pick sets the car type', await p.inputValue('#p_car') === 'Van', await p.inputValue('#p_car'));
check('list closes after picking', !(await sugg()).length, 'closed');
await p.screenshot({path: `/tmp/t/model-${scheme}-3picked.png`});
await p.click('.layer [data-ok], [data-ok]'); await p.waitForTimeout(400);
let d = await drv('Ahmed Khan'); check('saved model and type', d.car_model === 'Mercedes-Benz Sprinter' && d.car_type === 'Van', d.car_model + ' / ' + d.car_type);
check('driver page shows model chip', /Mercedes-Benz Sprinter/.test(await p.textContent('.ph-head .chips')), await p.textContent('.ph-head .chips'));
await p.screenshot({path: `/tmp/t/model-${scheme}-4page.png`});

/* free text that is not in the list */
await p.click('#sv'); await p.waitForTimeout(250); await p.click('text=Edit Contact'); await p.waitForTimeout(400);
await p.fill('#p_model', 'Karsan Jest'); await p.waitForTimeout(150);
check('unknown model: no suggestions, text kept', !(await sugg()).length && await p.inputValue('#p_model') === 'Karsan Jest', await p.inputValue('#p_model'));
await p.click('.layer [data-ok], [data-ok]'); await p.waitForTimeout(400);
d = await drv('Ahmed Khan'); check('free text saved, type left as is', d.car_model === 'Karsan Jest' && d.car_type === 'Van', d.car_model + ' / ' + d.car_type);

/* new driver: typed model shows up as a suggestion for others too */
await p.evaluate(() => { document.querySelectorAll('.sheet-bg').forEach(x => x.remove()); });
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(200); await p.click('[data-act=newperson]'); await p.waitForTimeout(400);
await p.click('#p_model'); await p.keyboard.type('kars'); await p.waitForTimeout(150);
const s3 = await sugg(); check('models other drivers have are suggested', s3.some(x => /Karsan Jest/.test(x)), s3.join(' / '));
await p.fill('#p_model', ''); await p.keyboard.type('camry'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
check('Enter picks the first suggestion', await p.inputValue('#p_model') === 'Toyota Camry' && await p.inputValue('#p_car') === 'Car', await p.inputValue('#p_model') + ' / ' + await p.inputValue('#p_car'));

/* New Ride driver search by model */
await p.evaluate(() => { document.querySelectorAll('.sheet-bg').forEach(x => x.remove()); });
await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(200); await p.click('#fab'); await p.waitForTimeout(400);
const dq = await p.$('#f_drv input'); await dq.click(); await dq.fill('suburban'); await p.waitForTimeout(150);
const hits = await p.$$eval('#f_drv .pres .av-row[data-id]:not([data-id=""]) .grow', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check('New Ride: "suburban" finds David', hits.length === 1 && /David Cohen.*Chevrolet Suburban · Large SUV/.test(hits[0]), hits.join(' / '));
await p.screenshot({path: `/tmp/t/model-${scheme}-5newride.png`});
check('no page errors', !errs.length, errs.join(' / '));
console.log(`${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
