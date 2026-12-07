// Driver link: office opens it with no "Is this you?" and can edit/finish/delete; Finish asks about money.
// Demo build, no network.  Run: node trip-office.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const fin = async p => { if (await p.$('#t_start')) { await p.click('#t_start'); await p.waitForTimeout(1500); } await p.click('#t_fin'); };
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const errs = [];
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const page = async () => { const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme}); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); return p; };
const URL = 'file:///tmp/demo.html';
const rideOf = (p, tok) => p.evaluate(async tok => { const all = await window.__yls.api.list('rides'); return all.find(r => r.driver_report && r.driver_finished_at) || null; }, tok);
const login = async p => { await p.goto(URL); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600); };
const txt = async (p, s) => (await p.textContent(s)).replace(/\s+/g, ' ').trim();

/* 1) driver, part of the money */
let p = await page();
await p.goto(URL + '?trip=' + 'ab'.repeat(24)); await p.waitForTimeout(600);
check('driver still gets "Is this …?"', !!(await p.$('#t_yes')), 'asked');
await p.click('#t_yes'); await p.waitForTimeout(700);
await p.reload(); await p.waitForTimeout(800);
check('after a refresh the driver is not asked again', !(await p.$('#t_yes')) && !!(await p.$('#t_fin, #t_start')), 'not asked');
check('driver page has no office tools', !(await p.$('#t_edit')) && !(await p.$('.office-pill')), 'none');
if (await p.$('#t_start')) { await p.click('#t_start'); await p.waitForTimeout(1500); }
const t0 = await p.evaluate(async () => (await window.__yls.api.trip('ab'.repeat(24))));
await fin(p); await p.waitForTimeout(300);
check('Finish asks "Did you get any money from the client?"', /Did you get any money from the client\?/.test(await txt(p, '.money-q')), (await txt(p, '.money-q h2')));
check('shows what the client pays', (await txt(p, '.money-q')).includes('The client pays $' + t0.price), (await txt(p, '.money-q > p')));
await p.click('[data-m=part]'); await p.fill('#m_amt', '50'); await p.dispatchEvent('#m_amt', 'input'); await p.waitForTimeout(150);
const pay = Math.round((t0.driver_share + t0.driver_expenses) * 100) / 100;
const exp1 = Math.round((pay - 50) * 100) / 100;
check('part: shows pay and who owes whom', (await txt(p, '#m_res')).includes(exp1 > 0 ? 'The office owes you $' + exp1 : 'You owe the office $' + (-exp1)), await txt(p, '#m_res'));
check('part: client still owes the rest', /The client still owes \$/.test(await txt(p, '#m_res')), await txt(p, '#m_res .ft'));
await p.waitForTimeout(800); await p.screenshot({path: `/tmp/t/v2/r18-${scheme}-1money.png`});
await p.click('#m_ok'); await p.waitForTimeout(400);
check('finished screen repeats the result', /Trip finished/.test(await txt(p, '.trip-end')) && /owe/.test(await txt(p, '.trip-end')), await txt(p, '.trip-end'));
let r = await rideOf(p);
check('saved: collected $50, client not paid', r && r.driver_collected === 50 && r.rider_paid === false, r && JSON.stringify({c: r.driver_collected, paid: r.rider_paid}));
const m = await p.evaluate(r => window.__yls.rideMath(r), r);
check('money: driverDue = pay - 100, clientDue = price - 100', m.driverDue === Math.round((pay - 50) * 100) / 100 && m.clientDue === Math.round((t0.price - 50) * 100) / 100, JSON.stringify({due: m.driverDue, client: m.clientDue}));
await p.context().close();

/* 2) driver, nothing */
p = await page(); await p.goto(URL + '?trip=' + 'cd'.repeat(24)); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(700);
await fin(p); await p.waitForTimeout(300); await p.click('[data-m=none]'); await p.waitForTimeout(150);
check('none: the office owes the driver their full pay', /The office owes you \$/.test(await txt(p, '#m_res')), await txt(p, '#m_res'));
await p.click('#m_ok'); await p.waitForTimeout(400); r = await rideOf(p);
check('none: saved as not paid, nothing collected', r && !r.driver_collected && r.rider_paid === false, r && JSON.stringify({c: r.driver_collected, paid: r.rider_paid}));
await p.context().close();

/* 3) office opens the link */
p = await page(); await login(p);
const tok = await p.evaluate(async () => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_id && !r.driver_finished_at && r.pickup); return await y.api.tripLink(r.ride_no); });
const tripTok = 'ef'.repeat(24);
await p.goto(URL + '?trip=' + tripTok); await p.waitForTimeout(1000);
check('office: no "Is this …?" question', !(await p.$('#t_yes')) && !!(await p.$('#t_fin')), 'straight in');
check('office: shows who the driver is, with an Office view tag', /Office view/.test(await txt(p, '.tp-who')) && (await txt(p, '.tp-who span')).length > 1, await txt(p, '.tp-who'));
check('office: does not share its own location', !(await p.$('#t_locbtn')) && /Driver's location/.test(await txt(p, '.tpage')), 'no Turn On');
check('office: Edit Ride, Open the App, Delete Ride', !!(await p.$('#t_edit')) && !!(await p.$('#t_del')) && /Open the App/.test(await txt(p, '.tpage')), 'tools');
await p.screenshot({path: `/tmp/t/v2/r18-${scheme}-2office.png`, fullPage: true});
await p.click('#t_edit'); await p.waitForTimeout(500);
check('Edit Ride opens the ride form', !!(await p.$('#f_to')), 'form');
await p.fill('#f_to', 'Newark Airport, NJ'); await p.click('#f_price'); await p.waitForTimeout(600);
await p.click('#sv'); await p.waitForTimeout(400); await p.click('[data-ok]'); await p.waitForTimeout(900);
check('after saving, the trip page shows the new drop-off', /Newark Airport, NJ/.test(await txt(p, '#t_route')) && !(await p.$('#sheet')), await txt(p, '#t_route'));
check('no "send the link" popup after the edit', !/Send this trip to/.test(await p.innerText('body')), 'none');
const t1 = await p.evaluate(async t => (await window.__yls.api.trip(t)), tripTok);
await fin(p); await p.waitForTimeout(300);
check('office wording: "Did the driver get any money…"', /Did the driver get any money from the client\?/.test(await txt(p, '.money-q h2')), await txt(p, '.money-q h2'));
await p.click('[data-m=all]'); await p.waitForTimeout(150);
const pay1 = Math.round((t1.driver_share + t1.driver_expenses) * 100) / 100, owes = Math.round((t1.price - pay1) * 100) / 100;
check('all: the driver owes the office price - pay', (await txt(p, '#m_res')).includes('The driver owes the office $' + owes), await txt(p, '#m_res'));
await p.waitForTimeout(800); await p.screenshot({path: `/tmp/t/v2/r18-${scheme}-3all.png`});
await p.click('#m_ok'); await p.waitForTimeout(500);
r = await rideOf(p);
check('all: saved as client paid, collected = price', r && r.rider_paid === true && r.driver_collected === t1.price && /Finished by the office/.test(r.driver_report), r && JSON.stringify({c: r.driver_collected, paid: r.rider_paid}));
check('finished screen has Open the App', /Open the App/.test(await txt(p, '.trip-end')), await txt(p, '.trip-end'));
/* the app shows the result on the ride */
await p.evaluate(async () => { const y = window.__yls; y.S.rides = await y.api.list('rides'); });
const view = await p.evaluate(() => { const y = window.__yls; const r = y.S.rides.find(r => /Finished by the office/.test(r.driver_report || '')); return y.rideMath(r); });
check('in the app: driver owes you (negative driverDue), client owes nothing', view.driverDue === -owes && view.clientDue === 0, JSON.stringify({due: view.driverDue, client: view.clientDue}));
await p.context().close();

/* 4) office deletes from the link */
p = await page(); await login(p); await p.goto(URL + '?trip=' + '12'.repeat(24)); await p.waitForTimeout(1000);
await p.click('#t_del'); await p.waitForTimeout(300);
await p.click('.as .dz');
await p.waitForTimeout(500);
check('Delete Ride removes it and closes the link', /Ride deleted/.test(await txt(p, '.trip-end')), (await txt(p, '.tpage')).slice(0, 80));
await p.context().close();

console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} office-link checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
