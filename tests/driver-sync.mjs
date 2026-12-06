// Driver link: wait, money paid for the client and the note reach the office right away, and the driver sees "Updated".
// Demo build, no network.  Run: node driver-sync.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const errs = [];
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
const TOK = 'cd'.repeat(24);
const T = async s => (await p.textContent(s)).replace(/\s+/g, ' ').trim();
const status = () => p.evaluate(async t => { const all = await window.__yls.api.list('rides'); const r = all.find(r => r.driver_token === t); return r ? r.driver_status : null; }, TOK);
await p.goto('file:///tmp/demo.html?trip=' + TOK); await p.waitForTimeout(600); await p.click('#t_yes'); await p.waitForTimeout(700);
check('says changes go to the office right away', /Changes go to the office right away/.test(await T('#t_sync')), await T('#t_sync'));
await p.fill('#t_wait', '15'); await p.waitForTimeout(150);
check('while sending: "Sending to the office…"', /Sending to the office/.test(await T('#t_sync')), await T('#t_sync'));
await p.waitForTimeout(1000);
check('then "Updated · the office can see it" with the time', /Updated · the office can see it \d{1,2}:\d{2}/.test(await T('#t_sync')), await T('#t_sync'));
check('office has the wait', (await status()).wait === 15, JSON.stringify(await status()));
await p.fill('#t_paid', '12.50'); await p.fill('#t_rep', 'Client asked for a stop at the pharmacy'); await p.waitForTimeout(1200);
const s = await status();
check('office has the outlay and the note', s.paid === 12.5 && s.note === 'Client asked for a stop at the pharmacy', JSON.stringify(s));
await p.screenshot({path: `/tmp/t/v2/r22-${scheme}-driver.png`, fullPage: true});
/* office side shows it */
const view = await p.evaluate(async t => { const y = window.__yls; const all = await y.api.list('rides'); const r = all.find(r => r.driver_token === t); return y.statusExtras(r); }, TOK).catch(e => 'ERR ' + e.message);
check('office line shows wait, paid and the note', /wait 15 min · paid \$12\.50 · note: “Client asked for a stop at the pharmacy”/.test(view), view);
/* reopening keeps the note */
await p.evaluate(t => window.__yls.renderTrip(t), TOK); await p.waitForTimeout(900);
check('reopened link still has the note and numbers', await p.inputValue('#t_rep') === 'Client asked for a stop at the pharmacy' && await p.inputValue('#t_wait') === '15', await p.inputValue('#t_rep'));
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none');
console.log(`\n${pass} of ${pass + fail} driver-sync checks passed (${scheme})`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
