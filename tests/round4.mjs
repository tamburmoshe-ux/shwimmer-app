// Driver page (Call/WhatsApp/Text, no tolls, fits screen), no tolls on ride form, X on every address,
// contact view with ••• menu to edit. Demo build, no network.  Run: node round4.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const shot = async (pg, n) => { await pg.waitForTimeout(300); await pg.screenshot({path: `/tmp/t/v2/r4-${scheme}-${n}.png`}); };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);

// ride form: no tolls, X on every address row
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
check('ride form has no tolls', !(await p.$('#f_tolls')) && !(await p.$('#f_tby')) && !/toll/i.test(await p.textContent('#sheet')), 'no toll text');
await p.click('#f_addstop'); await p.waitForTimeout(150);
const rows = await p.$$eval('#f_route .trip', r => r.map(x => !!x.querySelector('.rmstop')));
check('every address row has an X', rows.length === 3 && rows.every(Boolean), JSON.stringify(rows));
await p.fill('#f_from', 'JFK Airport, Queens, NY'); await p.fill('#f_to', 'Lakewood, NJ'); await p.fill('#f_s0', 'Penn Station, Manhattan, NY');
await p.click('[data-clr=f_from]'); await p.waitForTimeout(150);
check('X on pickup clears only the pickup', (await p.inputValue('#f_from')) === '' && (await p.inputValue('#f_to')) === 'Lakewood, NJ' && (await p.$$('#f_route .trip')).length === 3, `pickup "${await p.inputValue('#f_from')}", rows ${(await p.$$('#f_route .trip')).length}`);
await p.click('[data-clr=f_to]'); await p.waitForTimeout(150);
check('X on drop-off clears it', (await p.inputValue('#f_to')) === '', `"${await p.inputValue('#f_to')}"`);
await p.click('[data-rm="0"]'); await p.waitForTimeout(150);
check('X on a stop still removes the stop', (await p.$$('#f_route .trip')).length === 2, (await p.$$('#f_route .trip')).length + ' rows');
await shot(p, '1form');
await p.keyboard.press('Escape'); await p.waitForTimeout(400);

// contact: view only, ••• to edit
await p.click('.tabs [data-k=riders]'); await p.waitForTimeout(300); await p.click('[data-act=person][data-t=riders]:has-text("Sarah Goldberg")'); await p.waitForTimeout(500); await shot(p, '2contact');
check('contact opens as a view (no edit fields)', !(await p.$('#sheet #p_name')) && (await p.textContent('#sheet #sv')).trim() === '•••', 'button: ' + (await p.textContent('#sheet #sv')).trim());
const fits = await p.evaluate(() => { const s = document.querySelector('#sheet .sheet'); return [s.scrollHeight, s.clientHeight]; });
check('contact view fits the screen without scrolling', fits[0] <= fits[1] + 1, fits.join(' vs '));
const acts = await p.$$eval('#sheet .call a', a => a.map(x => x.textContent.trim()));
check('Call, WhatsApp and Text on the contact', JSON.stringify(acts) === JSON.stringify(['Call', 'WhatsApp', 'Text']), acts.join(', '));
await p.click('#sheet #sv'); await p.waitForTimeout(300);
const menu = await p.$$eval('.as button', a => a.map(x => x.textContent));
check('••• opens a menu with Edit and Delete', menu.includes('Edit Contact') && menu.includes('Delete Client'), menu.join(', '));
await p.click('.as button:has-text("Edit Contact")'); await p.waitForTimeout(500); await shot(p, '3edit');
check('Edit page has the contact fields', !!(await p.$('.sheet-bg:last-child #p_name')) && !!(await p.$('.sheet-bg:last-child #p_phone')), 'ok');
await p.fill('.sheet-bg:last-child #p_name', 'Sarah Goldberg-Katz'); await p.click('.sheet-bg:last-child [data-ok]'); await p.waitForTimeout(700);
check('saving returns to the updated view', (await p.textContent('#sheet .ph-name')) === 'Sarah Goldberg-Katz' && !(await p.$('#p_name')), await p.textContent('#sheet .ph-name'));
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
check('Back from the contact closes it (history in step)', !(await p.$('#sheet')), 'sheet closed: ' + !(await p.$('#sheet')));

// driver page
await p.click('.tabs [data-k=rides]'); await p.click('[data-act=filter][data-k=all]'); await p.waitForTimeout(300);
const rid = await p.evaluate(() => { const y = window.__yls; const r = y.S.rides.find(r => r.driver_id && r.rider_id && y.S.riders.find(c => c.id === r.rider_id && c.phone)); return r.ride_no; });
await p.click(`.ride[data-id="${rid}"] .rl`); await p.waitForTimeout(500);
await p.click('#sheet [data-act=tripl]'); await p.waitForTimeout(700);
const link = await p.evaluate(() => (document.querySelector('.linktxt') || {}).textContent || '');
const tok = new URL(link).searchParams.get('trip');
const d = await ctx.newPage(); d.on('pageerror', e => errs.push('driver: ' + e.message));
await d.goto('file:///tmp/demo.html?trip=' + tok); await d.waitForTimeout(600); await d.click('#t_yes'); await d.waitForTimeout(600); await shot(d, '4driver');
const dacts = await d.$$eval('.tp-client a.tp-cbtn', a => a.map(x => x.getAttribute('aria-label') + '=' + x.getAttribute('href').split(':')[0]));
check('driver page: Call, WhatsApp, Text for the client', JSON.stringify(dacts) === JSON.stringify(['Call=tel', 'WhatsApp=https', 'Text=sms']), dacts.join(', '));
check('driver page shows the client name', (await d.textContent('.tp-client .b')).length > 1, await d.textContent('.tp-client .b'));
check('driver page has no tolls', !(await d.$('#t_tolls')) && !/toll/i.test(await d.textContent('#root')), 'no toll text');
const dfit = await d.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
check('driver page fits one phone screen', dfit[0] <= dfit[1] + 1, dfit.join(' vs '));
console.log(errs.length ? 'JS errors: ' + errs.join('; ') : 'JS errors: none');
console.log(`\n${pass} of ${pass + fail} checks passed (${scheme})`); await b.close(); process.exit(fail || errs.length ? 1 : 0);
