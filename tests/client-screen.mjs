// Client screen in Settings style + saved address suggested by nickname on a new ride. Demo build, no network.
// Run: node client-screen.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const shot = async n => { await p.waitForTimeout(300); await p.screenshot({path: `/tmp/t/v2/client-${scheme}-${n}.png`}); };
await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);

await p.click('.tabs [data-k=riders]'); await p.waitForTimeout(300);
await p.click('[data-act=person][data-t=riders]:has-text("Sarah Goldberg")'); await p.waitForTimeout(600); await shot('1main');
const heads = await p.$$eval('#sheet .hd', h => h.map(x => x.textContent.trim()));
check('main screen is grouped into sections', JSON.stringify(heads) === JSON.stringify(['Billing', 'Rides and addresses', 'Contact details', 'Notes']), heads.join(' / '));
const acts = await p.$$eval('#sheet .call a', a => a.map(x => x.textContent.trim() + '=' + x.getAttribute('href')));
check('Call and WhatsApp buttons under the name', acts.some(a => a.startsWith('Call=tel:')) && acts.some(a => /^WhatsApp=https:\/\/wa\.me\/\d{11,}$/.test(a)), acts.join(' , '));
check('long invoice list no longer on the main screen', !(await p.$('#sheet #p_inv')), 'p_inv on main: ' + !!(await p.$('#sheet #p_inv')));

await p.click('#p_billing'); await p.waitForTimeout(500); await shot('2billing');
check('Billing opens its own page with the invoice options', !!(await p.$('#p_inv')) && !!(await p.$('#p_invall')) && !!(await p.$('#p_invsel')), await p.textContent('#p_invall'));
await p.click('.sheet-bg:last-child [data-x]'); await p.waitForTimeout(400);
check('Back returns to the client', !(await p.$('#p_inv')) && !!(await p.$('#sheet #p_billing')), 'ok');

await p.click('#p_hist'); await p.waitForTimeout(500); await shot('3history');
const hist = await p.$$eval('.sheet-bg:last-child [data-act=ride]', a => a.length);
check('Ride History lists the rides', hist > 0, hist + ' rides');
await p.click('.sheet-bg:last-child [data-x]'); await p.waitForTimeout(400);

// add an address with a nickname and leave WITHOUT tapping Save
await p.click('#p_addrs'); await p.waitForTimeout(500); await shot('4addresses');
await p.click('.sheet-bg:last-child [data-add]'); await p.waitForTimeout(400);
await p.fill('#a_label', 'Shul'); await p.fill('#a_addr', '1520 Ocean Pkwy, Brooklyn, NY');
await p.click('.sheet-bg:last-child [data-ok]'); await p.waitForTimeout(600);
const listed = await p.$$eval('#la_list .cell', c => c.map(x => x.textContent).join(' | '));
check('new address shows in the list', listed.includes('Shul') && listed.includes('1520 Ocean Pkwy'), listed.slice(0, 120));
const stored = await p.evaluate(() => (window.__yls.S.riders.find(r => r.name === 'Sarah Goldberg').addresses || []).map(a => a.label + ':' + a.address));
check('address is saved right away (no Save tap needed)', stored.includes('Shul:1520 Ocean Pkwy, Brooklyn, NY'), stored.join(', '));
await p.click('.sheet-bg:last-child [data-x]'); await p.waitForTimeout(300);
check('summary row shows the nickname', (await p.textContent('#p_addrsub')).includes('Shul'), await p.textContent('#p_addrsub'));
await p.keyboard.press('Escape'); await p.waitForTimeout(500);

// new ride for that client: typing the nickname suggests the saved address
await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(300); await p.click('#fab'); await p.waitForTimeout(500);
await p.click('#f_rider'); await p.waitForTimeout(300); await p.click('#picker .cell:has-text("Sarah Goldberg")'); await p.waitForTimeout(300);
await p.fill('#f_to', ''); await p.click('#f_to'); await p.type('#f_to', 'Sh'); await p.waitForTimeout(500); await shot('5suggest');
const sug = await p.$$eval('#f_route ul:not([hidden]) li', l => l.map(x => x.textContent));
check('typing "Sh" suggests the saved "Shul" address first', (sug[0] || '').includes('1520 Ocean Pkwy') && (sug[0] || '').includes('Shul'), sug.slice(0, 3).join(' | '));
await p.fill('#f_to', ''); await p.type('#f_to', 'Ocean'); await p.waitForTimeout(500);
const sug2 = await p.$$eval('#f_route ul:not([hidden]) li', l => l.map(x => x.textContent));
check('typing part of the address also suggests it', sug2.some(x => x.includes('1520 Ocean Pkwy')), sug2.slice(0, 3).join(' | '));
await p.click('#f_route ul:not([hidden]) li:has-text("1520 Ocean Pkwy")'); await p.waitForTimeout(300);
check('tapping the suggestion fills the address', (await p.inputValue('#f_to')) === '1520 Ocean Pkwy, Brooklyn, NY', await p.inputValue('#f_to'));

// new client: addresses kept until Add
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
await p.click('.tabs [data-k=riders]'); await p.waitForTimeout(300); await p.click('.nbr button:not(.prof-btn)'); await p.waitForTimeout(500); await shot('6new');
check('new client form has details and addresses', !!(await p.$('#p_name')) && !!(await p.$('#p_addr')), 'ok');

console.log(errs.length ? 'JS errors: ' + errs.join('; ') : 'JS errors: none');
console.log(`\n${pass} of ${pass + fail} client-screen checks passed (${scheme})`); await b.close(); process.exit(fail || errs.length ? 1 : 0);
