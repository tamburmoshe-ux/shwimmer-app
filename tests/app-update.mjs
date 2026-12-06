// App update flow: run a local server on :8765 serving /tmp/srv (python3 -m http.server 8765), then: node app-update.mjs [light|dark]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const scheme = process.argv[2] || 'light';
const b = await chromium.launch(); const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: scheme});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
let pass = 0, fail = 0; const check = (n, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', n, '|', got); };
const html0 = fs.readFileSync('/tmp/demo.html', 'utf8');
const CUR = html0.match(/const APP_VERSION = '([\d.]+)'/)[1], NEXT = (+CUR + 0.1).toFixed(1), rx = v => new RegExp(v.replace('.', '\\.'));
fs.writeFileSync('/tmp/srv/index.html', html0); fs.writeFileSync('/tmp/srv/version.json', JSON.stringify({version: CUR, notes: []}));
const login = async () => { if (!(await p.$('#le'))) { await p.waitForTimeout(2200); return; } await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(2200); };
await p.goto('http://localhost:8765/'); await login();
check('same version: no prompt', !(await p.$('#upd')), 'none');
await p.click('[data-act=profile]'); await p.waitForTimeout(300);
check('Settings footer shows version', rx('Version ' + CUR).test(await p.textContent('#main')), 'footer');
await p.click('button:has-text("About")'); await p.waitForTimeout(300);
await p.click('[data-act=checkupdate]'); await p.waitForTimeout(800);
check('Check for Updates says latest', /latest version/.test(await p.textContent('body')), 'toast');
// release the next version
fs.writeFileSync('/tmp/srv/index.html', html0.replace(`const APP_VERSION = '${CUR}'`, `const APP_VERSION = '${NEXT}'`));
fs.writeFileSync('/tmp/srv/version.json', JSON.stringify({version: NEXT, size: '0.2 MB', notes: ['New Ride page opens faster', 'Clearer driver pay on the ride page']}));
await p.click('[data-act=checkupdate]'); await p.waitForTimeout(800);
check('new version: prompt shows', !!(await p.$('#upd')) && rx('Version ' + NEXT).test(await p.textContent('#upd')), 'prompt');
await p.screenshot({path: `/tmp/t/shots/upd-${scheme}-1prompt.png`});
await p.click('#upd_later'); await p.waitForTimeout(400);
check('Later closes it and About offers the download', !(await p.$('#upd')) && rx('Download version ' + NEXT).test(await p.textContent('#main')), 'about');
await p.screenshot({path: `/tmp/t/shots/upd-${scheme}-2about.png`});
await p.click('[data-act=getupdate]'); await p.waitForTimeout(200);
await p.click('#upd_go'); await p.waitForTimeout(1300);
check('progress bar moving', /Downloading/.test(await p.textContent('#upd')), await p.textContent('#upd_ph'));
await p.screenshot({path: `/tmp/t/shots/upd-${scheme}-3downloading.png`});
await p.waitForSelector('text=Installing', {timeout: 5000}); await p.screenshot({path: `/tmp/t/shots/upd-${scheme}-4installing.png`});
await p.waitForEvent('load', {timeout: 8000}); await p.waitForTimeout(300);
if (await p.$('#le')) { await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); }
const t = await p.waitForSelector(`.toast:has-text("Updated to version ${NEXT}")`, {timeout: 6000}).catch(() => null);
check('after restart it runs the new version and says so', !!t && !(await p.$('#upd')), 'toast');
await p.screenshot({path: `/tmp/t/shots/upd-${scheme}-5done.png`});
console.log('JS errors:', errs.join(' | ') || 'none'); console.log(`${pass} of ${pass + fail} passed`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
