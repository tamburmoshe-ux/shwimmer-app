// Face ID / Windows Hello sign-in (passkeys), against a fake Supabase and a simulated fingerprint/face sensor.
// Main thing it checks: Face ID is asked exactly once each time, never twice, and the password always still works.
// Run: node tests/faceid.mjs   (needs: npm i @supabase/supabase-js@2.45.4 in /tmp/sb245)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const dir = new URL('..', import.meta.url).pathname;
const html = fs.readFileSync(dir + 'index.html', 'utf8');
const umd = fs.readFileSync('/tmp/sb245/node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'utf8');
const SB = 'https://ucbqjokzvtihcywqgdkb.supabase.co', APP = 'http://localhost:8766/';

let pass = 0, fail = 0; const check = (n, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', n, got !== undefined ? '| ' + got : ''); };

/* ---- fake Supabase ---- */
const srv = {passkeys: {}, disabled: false, calls: []};
const b64 = s => Buffer.from(s).toString('base64url');
const jwt = () => b64(JSON.stringify({alg: 'HS256', typ: 'JWT'})) + '.' + b64(JSON.stringify({sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated', email: 'moshe@test.com'})) + '.sig';
const user = {id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'moshe@test.com', email_confirmed_at: '2026-01-01T00:00:00Z'};
const session = () => ({access_token: jwt(), refresh_token: 'r' + Date.now(), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user});
const profile = {id: 'u1', email: 'moshe@test.com', full_name: 'Moshe T', is_admin: true, is_owner: true, see_rides: true, see_drivers: true, see_riders: true, see_reports: true, can_add_logins: true, needs_password: false};
const json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
async function supa(route) {
  const req = route.request(), u = new URL(req.url()), path = u.pathname, m = req.method();
  srv.calls.push(m + ' ' + path);
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  const signed = /^Bearer ey/.test(req.headers()['authorization'] || '');
  if (path === '/auth/v1/token') return body.password === 'right' ? json(route, session()) : json(route, {error: 'invalid_grant', error_description: 'Invalid login credentials'}, 400);
  if (path === '/auth/v1/user') return json(route, user);
  if (path === '/auth/v1/logout') return route.fulfill({status: 204});
  if (path.startsWith('/auth/v1/passkeys')) {
    if (srv.disabled) return json(route, {code: 422, error_code: 'passkey_disabled', msg: 'Passkeys are disabled'}, 422);
    if (path === '/auth/v1/passkeys/authentication/options') return json(route, {challenge_id: 'c' + Math.random(), options: {challenge: b64('chal' + Math.random()), rpId: 'localhost', timeout: 60000, userVerification: 'required'}});
    if (path === '/auth/v1/passkeys/authentication/verify') return srv.passkeys[body.credential.id] ? json(route, session()) : json(route, {code: 404, error_code: 'webauthn_credential_not_found', msg: 'Passkey not found'}, 404);
    if (!signed) return json(route, {msg: 'no session'}, 401);
    if (path === '/auth/v1/passkeys/registration/options') return json(route, {challenge_id: 'r' + Math.random(), options: {challenge: b64('reg' + Math.random()), rp: {id: 'localhost', name: 'YL'}, user: {id: b64('u1'), name: 'moshe@test.com', displayName: 'Moshe'}, pubKeyCredParams: [{type: 'public-key', alg: -7}], timeout: 60000, authenticatorSelection: {residentKey: 'required', userVerification: 'required'}, excludeCredentials: Object.keys(srv.passkeys).map(id => ({id, type: 'public-key'}))}});
    if (path === '/auth/v1/passkeys/registration/verify') { const id = body.credential.id; srv.passkeys[id] = 1; return json(route, {id, friendly_name: 'Test', created_at: new Date().toISOString()}); }
    if (m === 'DELETE') { delete srv.passkeys[path.split('/').pop()]; return route.fulfill({status: 204}); }
  }
  if (path.startsWith('/rest/v1/')) {
    const single = /object/.test(req.headers()['accept'] || '');
    if (path.endsWith('/profiles') && single) return json(route, profile);
    if (path.endsWith('/settings')) return json(route, single ? {id: 1, per_mile: 3, per_hour: 75, driver_percent: 70} : [{id: 1}]);
    return json(route, path.endsWith('/profiles') ? [profile] : []);
  }
  return json(route, {});
}

const b = await chromium.launch();
const UA = {iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'}[process.argv[2]];
const shot = n => process.argv[2] && p.screenshot({path: `/tmp/t/shots/faceid-${process.argv[2]}-${n}.png`});
const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, ...(UA ? {userAgent: UA} : {})});
await ctx.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(SB)) return supa(route);
  if (url.startsWith(APP)) return url.includes('version.json') ? json(route, {version: '1.5', notes: []}) : route.fulfill({contentType: 'text/html', body: html});
  if (url.includes('supabase-js')) return route.fulfill({contentType: 'text/javascript', body: umd});
  return route.abort();
});
/* count every Face ID prompt the app opens */
await ctx.addInitScript(() => {
  window.__pk = {get: 0, create: 0};
  const g = navigator.credentials.get.bind(navigator.credentials), c = navigator.credentials.create.bind(navigator.credentials);
  navigator.credentials.get = o => { if (o && o.publicKey) window.__pk.get++; return g(o); };
  navigator.credentials.create = o => { if (o && o.publicKey) window.__pk.create++; return c(o); };
});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
const cdp = await ctx.newCDPSession(p);
await cdp.send('WebAuthn.enable');
const {authenticatorId} = await cdp.send('WebAuthn.addVirtualAuthenticator', {options: {protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true}});
const faceOK = v => cdp.send('WebAuthn.setUserVerified', {authenticatorId, isUserVerified: v});  /* false = the person cancels / face not recognised */
const pk = () => p.evaluate(() => ({...window.__pk}));
const main = () => p.waitForSelector('#main', {timeout: 6000}).then(() => true, () => false);
const signOut = async () => { if (!(await p.$('[data-act=out]'))) await p.click('[data-act=profile]'); await p.waitForTimeout(300); await p.click('[data-act=out]'); await p.click('.as button.dz'); await p.waitForSelector('#lf'); };
const pwLogin = async (pw = 'right') => { await p.fill('#le', 'moshe@test.com'); await p.fill('#lp', pw); await p.click('#lb'); };

// 1. first visit: nothing about Face ID yet
await p.goto(APP); await p.waitForSelector('#lf');
await p.waitForTimeout(800);
check('first visit: no Face ID button, no prompt', !(await p.$('#pkb')) && (await pk()).get === 0, JSON.stringify(await pk()));

// 2. password sign-in, then the offer comes once
await pwLogin(); check('password sign-in works', await main());
const offer = await p.waitForSelector('.as .msg:has-text("next time")', {timeout: 5000}).catch(() => null);
check('offer "Sign in with ... next time?" shows', !!offer, offer && await offer.textContent());
await shot('1offer'); check('offer has Not Now', /Not Now/.test(await p.textContent('.as')));
check('only one offer on screen', (await p.$$('.as')).length === 1);
await p.click('.as button[data-i="0"]'); await p.waitForTimeout(1200);
check('turning on asks Face ID exactly once', (await pk()).create === 1, JSON.stringify(await pk()));
check('saved on server and on the phone', Object.keys(srv.passkeys).length === 1 && !!(await p.evaluate(() => localStorage.getItem('yl_pk'))));
check('toast says it is on', /is on/.test(await p.textContent('body')));

// 3. reopen the app while signed in (also what the version update restart does): no prompt at all
await p.reload(); check('reopen while signed in: straight in', await main());
await p.waitForTimeout(1500);
check('reopen while signed in: no Face ID prompt, no second offer', (await pk()).get === 0 && !(await p.$('.as')), JSON.stringify(await pk()));

// 4. Sign Out: Face ID button, but it does NOT pop up by itself
await signOut(); await p.waitForTimeout(1000);
check('after Sign Out: Face ID button shows', /Sign in with/.test(await p.textContent('#pkb')), await p.textContent('#pkb'));
check('after Sign Out: no automatic prompt', (await pk()).get === 0); await shot('2signin');

// 5. tap it fast three times: one prompt, signed in
await p.evaluate(() => { const b = document.querySelector('#pkb'); b.click(); b.click(); b.click(); });
check('three quick taps: signed in', await main());
check('three quick taps: Face ID asked once', (await pk()).get === 1, JSON.stringify(await pk()));

// 6. open the app signed out (the normal "open and look at the phone" case): asks by itself, once
await signOut(); await p.reload(); check('app start: signed in with only Face ID', await main());
await p.waitForTimeout(1500);
check('app start: asked exactly once', (await pk()).get === 1, JSON.stringify(await pk()));

// 7. cancel / face not recognised: no second prompt, no scary error, password still works
await signOut(); await faceOK(false); await p.reload(); await p.waitForTimeout(2500);
check('cancel: asked once', (await pk()).get === 1, JSON.stringify(await pk()));
check('cancel: still on sign-in screen with the button', !!(await p.$('#pkb')) && !(await p.$('#main')));
check('cancel: no error message', await p.$eval('#pkerr', e => e.hidden));
await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('pageshow')); });
await p.waitForTimeout(1500);
check('cancel: switching apps/focus does not ask again', (await pk()).get === 1, JSON.stringify(await pk()));
await pwLogin('wrong'); await p.waitForTimeout(800);
check('wrong password: normal error', /don't match/.test(await p.textContent('.login')));
await pwLogin(); check('password still works after cancel', await main());
await p.waitForTimeout(1500);
check('no offer again (already on)', !(await p.$('.as')));
await faceOK(true);

// 8. tap again after a cancel works
await signOut(); const g0 = (await pk()).get; await faceOK(false); await p.click('#pkb'); await p.waitForTimeout(1200);
await faceOK(true); await p.click('#pkb');
check('try again after a cancel: works', await main());
check('two taps = two prompts, no extra', (await pk()).get === g0 + 2, JSON.stringify(await pk()));

// 9. Settings shows it, turn off, turn on again
await p.click('[data-act=profile]'); await p.waitForTimeout(300);
const row = await p.$('[data-act=faceid]');
await shot('3settings'); check('Settings row shows On', !!row && /On/.test(await row.textContent()), row && await row.textContent());
await row.click(); await p.click('.as button.dz'); await p.waitForTimeout(800);
check('turn off: removed from server and phone', Object.keys(srv.passkeys).length === 0 && !(await p.evaluate(() => localStorage.getItem('yl_pk'))));
check('Settings row shows Off', /Off/.test(await p.textContent('[data-act=faceid]')));
await p.click('[data-act=faceid]'); await p.waitForTimeout(500);
const before = (await pk()).create; await p.click('.as button[data-i="0"]'); await p.waitForTimeout(1200);
check('turn on from Settings: asked once', (await pk()).create === before + 1, JSON.stringify(await pk()));
check('Settings row back to On', /On/.test(await p.textContent('[data-act=faceid]')));

// 10. passkey removed on the server: clear message, button goes, password works
srv.passkeys = {};
await signOut(); await p.click('#pkb'); await p.waitForTimeout(1500);
check('removed passkey: clear message', /not set up for this account anymore/.test(await p.textContent('.login')));
check('removed passkey: button gone', !(await p.$('#pkb')));
await pwLogin(); check('removed passkey: password works', await main());

// 11. passkeys switched off in Supabase: no offer, no errors, nothing breaks
await signOut(); await p.evaluate(() => localStorage.clear()); srv.disabled = true;
await p.reload(); await p.waitForSelector('#lf'); await pwLogin(); check('passkeys off in Supabase: sign-in fine', await main());
await p.waitForTimeout(1500);
check('passkeys off in Supabase: no offer shown', !(await p.$('.as')));

// 12. "Not Now" is final
srv.disabled = false; await signOut(); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('#lf');
await pwLogin(); await main(); await p.waitForSelector('.as', {timeout: 5000}).catch(() => {});
await p.click('.as .cx'); await p.waitForTimeout(300);
await signOut(); await pwLogin(); await main(); await p.waitForTimeout(1500);
check('after Not Now: never asked again', !(await p.$('.as')));
check('no passkey made', (await pk()).create === 0);

console.log('JS errors:', errs.join(' | ') || 'none'); console.log(`${pass} of ${pass + fail} passed`);
await b.close(); process.exit(fail || errs.length ? 1 : 0);
