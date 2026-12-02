// Checks that Home, Reports and Drivers figures match the money rules, on sample data plus test rides added today.
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch(); const p = await b.newPage({...devices['iPhone 14'], viewport:{width:390,height:844}});
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file:///tmp/demo.html'); await p.fill('#le','a@b.c'); await p.fill('#lp','x'); await p.click('#lb'); await p.waitForTimeout(600);
// add rides this month (today) with tolls, expenses, a share above price, paid and unpaid
await p.evaluate(() => { const {S, render} = window.__yls; const d = S.drivers; const now = new Date().toISOString(); let n = Math.max(...S.rides.map(r => r.ride_no));
  S.rides.unshift(
    {ride_no: ++n, ride_at: now, rider_id: S.riders[0].id, driver_id: d[0].id, price: 120.5, driver_share: 84.35, tolls: 0, tolls_paid_by: 'company', driver_expenses: 0, rider_paid: true, driver_settled: false, stops: []},
    {ride_no: ++n, ride_at: now, rider_id: S.riders[1].id, driver_id: d[1].id, price: 135, driver_share: 84, tolls: 10, tolls_paid_by: 'driver', driver_expenses: 5, rider_paid: false, driver_settled: false, stops: []},
    {ride_no: ++n, ride_at: now, rider_id: S.riders[2].id, driver_id: null, price: 60, driver_share: 0, tolls: 6, tolls_paid_by: 'company', driver_expenses: 0, rider_paid: false, driver_settled: true, stops: []},
    {ride_no: ++n, ride_at: now, rider_id: S.riders[3].id, driver_id: d[2].id, price: 100, driver_share: 70, tolls: 0, tolls_paid_by: 'company', driver_expenses: 50, rider_paid: true, driver_settled: true, stops: []});
  S.rides.sort((a, b) => b.ride_no - a.ride_no); S.tab = 'home'; render(); });
const exp = await p.evaluate(() => { const {S, rideMath} = window.__yls; const mk = d => { d = new Date(d); return d.getFullYear() + '-' + d.getMonth(); };
  const now = new Date(), month = S.rides.filter(r => mk(r.ride_at) === mk(now)), today = S.rides.filter(r => new Date(r.ride_at).toDateString() === now.toDateString());
  const sum = (a, f) => Math.round(a.reduce((s, r) => s + f(r), 0) * 100) / 100;
  return {kept: sum(month, r => rideMath(r).kept), collected: sum(month.filter(r => r.rider_paid), r => +r.price), total: sum(month, r => +r.price), today: sum(today, r => +r.price), rides: month.length,
    clientsOwe: sum(S.rides.filter(r => !r.rider_paid), r => +r.price), driversOwed: sum(S.rides.filter(r => r.driver_id && !r.driver_settled), r => rideMath(r).driverGets),
    drvShare: sum(month, r => rideMath(r).driverGets), monthOwe: sum(month.filter(r => !r.rider_paid), r => +r.price), monthDrvOpen: sum(month.filter(r => r.driver_id && !r.driver_settled), r => rideMath(r).driverGets),
    byDriver: Object.values(month.reduce((a, r) => { const k = r.driver_id || '_me'; const o = a[k] ||= {name: k === '_me' ? 'Me' : (S.drivers.find(d => d.id === k) || {}).name, n: 0, gets: 0, kept: 0}; const x = rideMath(r); o.n++; o.gets += x.driverGets; o.kept += x.kept; return a; }, {})).map(o => ({...o, gets: Math.round(o.gets * 100) / 100, kept: Math.round(o.kept * 100) / 100})),
    perDriver: Object.fromEntries(S.drivers.map(d => [d.name, sum(S.rides.filter(r => r.driver_id === d.id && !r.driver_settled), r => rideMath(r).driverGets)])) }; });
const fixtureOk = await p.evaluate(() => window.__yls.S.rides.every(r => !(+r.driver_share > +r.price)));
console.log(fixtureOk ? 'ok  ' : 'FAIL', 'every sample/test ride keeps driver share <= price (PDF section 7)'); if (!fixtureOk) process.exitCode = 1;
const m = s => +String(s).replace(/[^0-9.-]/g, '');
const results = []; const check = (name, got, want) => { const ok = Math.abs(m(got) - want) < 0.005; results.push(ok); console.log(ok ? 'ok  ' : 'FAIL', name, '| screen:', String(got).trim(), '| expected:', want); };
const homeCards = await p.$$eval('#main .hero', e => e.length); check('Home: month card moved off the dashboard', homeCards, 0);
check('Home: Needs attention moved off the dashboard', await p.$$eval('#main [data-act=unpaid]', e => e.length), 0);
await p.click('.tabs [data-k=reports]'); await p.waitForTimeout(300);
const att = await p.$$eval('[data-act=unpaid] .money', e => e.map(x => x.textContent));
check('Reports: clients owe you (positive)', att[0], exp.clientsOwe); check('Reports: you owe drivers', att[1], exp.driversOwed);
console.log('     owed label:', await p.$eval('[data-act=unpaid][data-k=rowes] .owe-r', e => e.innerText.replace(/\n/g, ' ')));
const rep = await p.$$eval('#main .grp .cell', e => Object.fromEntries(e.map(c => { const s = c.querySelectorAll(':scope > span'); return [s[0]?.childNodes[0]?.textContent?.trim(), s[s.length - 1]?.textContent]; })));
const rh = await p.$$eval('.hero.two .n', e => e.map(x => x.textContent)); const stats = await p.$$eval('.stats.in b', e => e.map(x => x.textContent));
check('Reports: rides this month', stats[0], exp.rides); check('Reports: total this month', stats[1], exp.total); check('Reports: today', stats[2], exp.today);
check('Reports: you kept', rh[0], exp.kept); check('Reports: collected', rh[1], exp.collected);
check('Reports: total from rides', rep['Total from rides'], exp.total); check('Reports: drivers’ share', rep['Drivers’ share'], exp.drvShare);
check('Reports: still open, clients', rep['Clients'], exp.monthOwe); check('Reports: still open, you owe drivers', rep['You owe drivers'], exp.monthDrvOpen);
const byDrv = await p.$$eval('.hd', h => { const x = h.find(e => e.textContent === 'By driver'); return [...x.nextElementSibling.querySelectorAll('.cell')].map(c => c.textContent); });
console.log('     by driver rows:', byDrv.length);
const byCells = await p.$$eval('.hd', h => { const x = h.find(e => e.textContent === 'By driver'); return [...x.nextElementSibling.querySelectorAll('.cell')].map(c => ({name: c.querySelector('.grow span')?.textContent, sub: c.querySelector('.f15')?.textContent || '', kept: c.querySelector('.money')?.textContent})); });
check('Reports: by driver, row count', byCells.length, exp.byDriver.length);
for (const o of exp.byDriver) { const c = byCells.find(x => x.name === o.name) || {sub: '', kept: 'missing'};
  check(`Reports: by driver, ${o.name} rides`, (c.sub.match(/^(\d+)/) || [, 'missing'])[1], o.n);
  if (o.name !== 'Me') check(`Reports: by driver, ${o.name} driver gets`, (c.sub.match(/driver gets (.+)$/) || [, 'missing'])[1], o.gets);
  check(`Reports: by driver, ${o.name} you kept`, c.kept, o.kept); }
const chart = await p.$$eval('.bars .r', e => e.map(x => x.lastElementChild.textContent)); check('Reports: 6-month chart, this month', chart[chart.length - 1], exp.kept);
await p.click('.tabs [data-k=drivers]'); await p.waitForTimeout(300);
const drv = await p.$$eval('[data-act=person][data-t=drivers]', e => e.map(c => [c.querySelector('.grow span').textContent.trim(), c.querySelector('.owe-r .money')?.textContent || '$0']));
for (const [name, owed] of drv) check(`Drivers page: still owed to ${name}`, owed, exp.perDriver[name]);
// speed: render the rides list with 5,000 rides
const t = await p.evaluate(() => { const {S, render} = window.__yls; const base = [...S.rides]; while (S.rides.length < 5000) S.rides.push(...base.map((r, i) => ({...r, ride_no: S.rides.length + i + 1000}))); S.rides.length = 5000; S.tab = 'rides'; S.filter = 'all'; const a = performance.now(); render(); return Math.round(performance.now() - a); });
console.log(`     render All rides with 5,000 rides: ${t} ms`);
const t2 = await p.evaluate(() => { const {S, render} = window.__yls; S.tab = 'home'; const a = performance.now(); render(); return Math.round(performance.now() - a); });
console.log(`     render Home with 5,000 rides: ${t2} ms`);
console.log(`\n${results.filter(Boolean).length} of ${results.length} figure checks passed`, errs.length ? errs : '');
await b.close();
