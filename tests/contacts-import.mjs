// Import a new client from phone contacts (1.10). Demo build, no network.
// Android: navigator.contacts is mocked like Chrome's picker. iPhone: no picker, so the help page and a .vcf contact card.
// Run: node contacts-import.mjs [light|dark]   (needs /tmp/demo.html)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const scheme = process.argv[2] || 'light', dir = '/tmp/t/r28'; fs.mkdirSync(dir, {recursive: true});
const b = await chromium.launch();
let pass = 0, n = 0; const check = (name, ok, info = '') => { n++; if (ok) pass++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? ' | ' + info : '')); };
const open = async (dev, mock, tab = 'riders') => {
  const ctx = await b.newContext({...devices[dev], colorScheme: scheme}); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  if (mock) await p.addInitScript(c => { navigator.contacts = {getProperties: async () => ['name', 'email', 'tel', 'address'], select: async () => { window.__asked = (window.__asked || 0) + 1; return [c]; }}; }, mock);
  await p.goto('file:///tmp/demo.html'); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);
  await p.click(`.tabs [data-k=${tab}]`); await p.waitForTimeout(300); await p.click('.nbr button:not(.prof-btn)'); await p.waitForTimeout(500);
  return {ctx, p, errs};
};
const shot = (p, name) => p.screenshot({path: `${dir}/${scheme}-${name}.png`});

/* ---- Android: the phone's own picker ---- */
{ const {ctx, p, errs} = await open('Pixel 7', {name: ['Rivka Stern'], tel: ['+1 718-555-0199', '(917) 555 0142', '17185550199'], email: ['rivka@example.com'],
    address: [{addressLine: ['22 Lee Ave', 'Apt 3'], city: 'Brooklyn', region: 'NY', postalCode: '11211', country: 'US'}]});
  check('new client form shows Import from Phone Contacts', !!(await p.$('#p_import')), await p.innerText('#p_import'));
  check('new client form has an Email box', !!(await p.$('#p_email')));
  await shot(p, '1form');
  await p.click('#p_import'); await p.waitForTimeout(400);
  check('tapping Import opens the phone picker', await p.evaluate(() => window.__asked) === 1);
  const opts = await p.$$eval('.as [data-i]', a => a.map(x => x.textContent));
  check('2 different numbers: asks which one (same number twice counted once)', opts.length === 2 && opts[0] === '(718) 555-0199' && opts[1] === '(917) 555-0142', opts.join(' / '));
  await shot(p, '2which');
  await p.click('.as [data-i="1"]'); await p.waitForTimeout(400);
  check('name filled', await p.inputValue('#p_name') === 'Rivka Stern');
  check('chosen phone filled', await p.inputValue('#p_phone') === '(917) 555-0142', await p.inputValue('#p_phone'));
  check('email filled', await p.inputValue('#p_email') === 'rivka@example.com');
  const ad = await p.innerText('#p_addr'); check('address added as a saved address', ad.includes('22 Lee Ave, Apt 3, Brooklyn, NY 11211'), ad.replace(/\n/g, ' '));
  await shot(p, '3filled');
  await p.click('#sv'); await p.waitForTimeout(600);
  const saved = await p.evaluate(() => window.__yls.S.riders.find(r => r.name === 'Rivka Stern'));
  check('Add saves phone, email and address', saved && saved.phone === '(917) 555-0142' && saved.email === 'rivka@example.com' && saved.addresses.length === 1, JSON.stringify(saved && {phone: saved.phone, email: saved.email, addresses: saved.addresses}));
  // quick add inside New Ride
  await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(300); await p.click('#fab'); await p.waitForTimeout(600);
  await p.fill('#f_rq', 'Zelda'); await p.waitForTimeout(300); await p.click('.pres [data-add]'); await p.waitForTimeout(300);
  check('New Ride quick add has From Contacts', !!(await p.$('.pres [data-imp]')));
  await p.click('.pres [data-imp]'); await p.waitForTimeout(400); await p.click('.as [data-i="0"]'); await p.waitForTimeout(300);
  check('quick add filled name and phone', await p.inputValue('#pk_nm') === 'Rivka Stern' && await p.inputValue('#pk_ph') === '(718) 555-0199');
  await shot(p, '4quickadd');
  await p.fill('#pk_nm', 'Rivka Stern 2'); await p.click('.pres [data-save]'); await p.waitForTimeout(600);
  const s2 = await p.evaluate(() => window.__yls.S.riders.find(r => r.name === 'Rivka Stern 2'));
  check('quick add keeps the email and address too', s2 && s2.email === 'rivka@example.com' && s2.addresses.length === 1, JSON.stringify(s2 && s2.addresses));
  check('no JS errors (Android)', !errs.length, errs.join(' | ')); await ctx.close(); }

/* ---- New Driver: same import (name, phone, email; no addresses) ---- */
{ const {ctx, p, errs} = await open('Pixel 7', {name: ['Yossi Driver'], tel: ['347-555-0101', '646-555-0102'], email: ['yossi@example.com'], address: []}, 'drivers');
  check('new driver form shows Import from Phone Contacts', !!(await p.$('#p_import')), (await p.innerText('#p_import')).replace(/\n/g, ' '));
  await p.click('#p_import'); await p.waitForTimeout(400); await p.click('.as [data-i="1"]'); await p.waitForTimeout(400);
  check('driver name, chosen phone and email filled', await p.inputValue('#p_name') === 'Yossi Driver' && await p.inputValue('#p_phone') === '(646) 555-0102' && await p.inputValue('#p_email') === 'yossi@example.com');
  await shot(p, '8driver');
  await p.click('#sv'); await p.waitForTimeout(600);
  const d = await p.evaluate(() => window.__yls.S.drivers.find(r => r.name === 'Yossi Driver'));
  check('Add saves the driver with phone and email', d && d.phone === '(646) 555-0102' && d.email === 'yossi@example.com', JSON.stringify(d && {phone: d.phone, email: d.email}));
  await p.click('.tabs [data-k=rides]'); await p.waitForTimeout(300); await p.click('#fab'); await p.waitForTimeout(600);
  await p.fill('#f_dq', 'Zed'); await p.waitForTimeout(300); await p.click('#f_dq ~ * [data-add], .pres:not([hidden]) [data-add]'); await p.waitForTimeout(300);
  check('New Ride quick New driver has From Contacts', !!(await p.$('.pres:not([hidden]) [data-imp]')));
  check('no JS errors (driver)', !errs.length, errs.join(' | ')); await ctx.close(); }

/* ---- iPhone without the picker: help page, then a contact card file ---- */
{ const {ctx, p, errs} = await open('iPhone 14');
  await p.click('#p_import'); await p.waitForTimeout(500);
  const txt = await p.innerText('.sheet-bg:last-child');
  check('iPhone shows how to turn the picker on', txt.includes('Feature Flags') && txt.includes('Contact Picker API'), '');
  await shot(p, '5iphone');
  const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'N:Katz;Moshe;;;', 'FN:Moshe Katz', 'item1.TEL;type=pref:(845) 555-0120', 'item1.X-ABLabel:_$!<Mobile>!$_', 'TEL;type=WORK;type=VOICE:+1 212 555 0177',
    'EMAIL;type=INTERNET;type=HOME:moshe.k@example.com', 'item2.ADR;type=HOME;type=pref:;;12 Main St\\nUnit 4;Monsey;NY;10952;United States', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'FN:Leah Brown', 'TEL;type=CELL:2125550001', 'END:VCARD'].join('\r\n');
  await p.setInputFiles('#ct_file', {name: 'contacts.vcf', mimeType: 'text/vcard', buffer: Buffer.from(vcf)}); await p.waitForTimeout(500);
  check('file with 2 contacts opens a search list', (await p.$$('#ct_list [data-i]')).length === 2);
  await p.fill('#ct_q', 'katz'); await p.waitForTimeout(200); await p.fill('#ct_q', 'mosh'); await p.waitForTimeout(200);
  const rows = await p.$$eval('#ct_list [data-i]', a => a.map(x => x.textContent)); check('search narrows the list', rows.length === 1 && rows[0].includes('Moshe Katz'), rows.join(' / '));
  await shot(p, '6search');
  await p.click('#ct_list [data-i]'); await p.waitForTimeout(400);
  const opts = await p.$$eval('.as [data-i]', a => a.map(x => x.textContent)); check('asks which number, with labels', opts.join('|') === 'Mobile: (845) 555-0120|Work: (212) 555-0177', opts.join(' / '));
  await p.click('.as [data-i="0"]'); await p.waitForTimeout(400);
  check('card fills name, phone, email', await p.inputValue('#p_name') === 'Moshe Katz' && await p.inputValue('#p_phone') === '(845) 555-0120' && await p.inputValue('#p_email') === 'moshe.k@example.com');
  const ad = await p.innerText('#p_addr'); check('card address saved, US left off', ad.includes('12 Main St, Unit 4, Monsey, NY 10952') && !ad.includes('United States') && ad.includes('Home'), ad.replace(/\n/g, ' '));
  await shot(p, '7filled');
  check('no JS errors (iPhone)', !errs.length, errs.join(' | ')); await ctx.close(); }

console.log(`\n${pass} of ${n} contacts-import checks passed (${scheme})`); await b.close(); process.exit(pass === n ? 0 : 1);
