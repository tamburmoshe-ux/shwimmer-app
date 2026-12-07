// Suggested price by mile or by hour only (no base, minute, minimum or airport fee); rates in Settings;
// company name "YL". Demo build, no network.  Run: node pricing.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const shot = async n => { await p.waitForTimeout(300); await p.screenshot({path: `/tmp/t/v2/r5-${scheme}-${n}.png`}); };
await p.goto('file:///tmp/demo.html');
check('login shows the YL logo, not YLS', /^YL\b/.test(await p.getAttribute('img.logo', 'alt')) && !/YLS/.test(await p.content()), await p.getAttribute('img.logo', 'alt'));
await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600);

// Settings > Prices: only per mile, per hour, driver %
await p.click('[data-act=profile]'); await p.waitForTimeout(300);
await p.click('[data-s=prices], [data-act=sub][data-k=prices], .cell:has-text("Prices")'); await p.waitForTimeout(400);
const labels = await p.$$eval('#sheet .fr > span:first-child, .fr > span:first-child', a => a.map(x => x.textContent.trim()).filter(Boolean));
check('Prices has only Per mile, Per hour, Driver gets', JSON.stringify([...new Set(labels)]) === JSON.stringify(['Per mile', 'Per hour', 'Driver gets']), labels.join(', '));
await p.fill('#s_mile', '4'); await p.dispatchEvent('#s_mile', 'input'); await p.fill('#s_hour', '90'); await p.dispatchEvent('#s_hour', 'input');
check('examples: 20 mi = $80, 2 h = $180', (await p.textContent('#s_ex1')) === '$80' && (await p.textContent('#s_ex2')) === '$180', (await p.textContent('#s_ex1')) + ' / ' + (await p.textContent('#s_ex2')));
await shot('1prices');
await p.click('[data-act=savesettings]'); await p.waitForTimeout(400);
const st = await p.evaluate(() => window.__yls.S.settings);
check('saved rates', st.per_mile === 4 && st.per_hour === 90, JSON.stringify({m: st.per_mile, h: st.per_hour}));
while (await p.$('#sheet .sheet')) { await p.keyboard.press('Escape'); await p.waitForTimeout(250); }

// ride form: By mile / By hour
await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
await p.fill('#f_from', 'JFK Airport, Queens, NY'); await p.fill('#f_to', 'Lakewood, NJ'); await p.focus('#f_to'); await p.click('#f_price'); await p.waitForTimeout(700);
await p.evaluate(() => localStorage.removeItem('yl_pmode'));
// set known distance/time by hand
await p.fill('#f_mi', '25'); await p.dispatchEvent('#f_mi', 'input'); await p.fill('#f_h', '1'); await p.fill('#f_m', '20'); await p.dispatchEvent('#f_m', 'input'); await p.waitForTimeout(150);
await p.click('#f_pmode [data-v=mile]'); await p.waitForTimeout(150);
check('By mile: 25 mi × $4 = $100, no airport extra', (await p.inputValue('#f_price')) === '100' && /25 mi × \$4/.test(await p.textContent('#f_q')) && !/airport|minimum/i.test(await p.textContent('#f_q')), (await p.inputValue('#f_price')) + ' | ' + (await p.textContent('#f_q .sec')));
await p.click('#f_pmode [data-v=hour]'); await p.waitForTimeout(150);
check('By hour: charged to the minute, 1 h 20 min at $90/hr = $120', (await p.inputValue('#f_price')) === '120' && /1 h 20 min at \$90\/hr/.test(await p.textContent('#f_q')), (await p.inputValue('#f_price')) + ' | ' + (await p.textContent('#f_q .sec')));
await shot('2form-hour');
await p.fill('#f_price', '150'); await p.dispatchEvent('#f_price', 'input'); await p.click('#f_pmode [data-v=mile]'); await p.waitForTimeout(150);
check('price stays editable (typed price kept when switching)', (await p.inputValue('#f_price')) === '150', await p.inputValue('#f_price'));
await p.click('#f_use'); await p.waitForTimeout(150);
check('"Use" puts the suggestion back', (await p.inputValue('#f_price')) === '100', await p.inputValue('#f_price'));
check('mode is remembered for the next ride', await p.evaluate(() => localStorage.getItem('yl_pmode')) === 'mile', 'mile');
await p.keyboard.press('Escape'); await p.waitForTimeout(300);

// driver page header aligned with the cards
await p.click('.tabs [data-k=rides]'); await p.click('[data-act=filter][data-k=all]'); await p.waitForTimeout(300);
const rid = await p.evaluate(() => { const y = window.__yls; return y.S.rides.find(r => r.driver_id && r.rider_id).ride_no; });
await p.click(`.ride[data-id="${rid}"] .rl`); await p.waitForTimeout(500);
await p.click('#sheet [data-act=tripl]'); await p.waitForTimeout(700);
const tok = new URL(await p.evaluate(() => (document.querySelector('.linktxt') || {}).textContent || '')).searchParams.get('trip');
{
  const d = await ctx.newPage(); d.on('pageerror', e => errs.push('driver: ' + e.message));
  await d.goto('file:///tmp/demo.html?trip=' + tok); await d.waitForTimeout(600); await d.click('#t_yes'); await d.waitForTimeout(600);
  const xs = await d.evaluate(() => ['.tp-logo', '.grp.tp', '.tp-bar'].map(s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().left) : null; }));
  check('driver page: header, cards and Navigate line up', xs[0] === xs[1] && xs[1] === xs[2], JSON.stringify(xs));
  check('driver page shows the YL logo', /^YL\b/.test(await d.getAttribute('img.tp-logo', 'alt')), await d.getAttribute('img.tp-logo', 'alt'));
  await d.screenshot({path: `/tmp/t/v2/r5-${scheme}-3driver.png`});
}
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} pricing checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
