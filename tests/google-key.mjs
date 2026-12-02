// Google wiring test with a FAKE key and FAKE Google answers (requests are intercepted; nothing reaches Google).
// Also checks the real demo build (no key) makes zero Google requests.
// Run: node google-key.mjs   (needs /tmp/demo.html and /tmp/demo-key.html)
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const b = await chromium.launch();
let pass = 0, fail = 0; const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, '|', got); };
const open = async file => { const ctx = await b.newContext({...devices['iPhone 14'], viewport: {width: 390, height: 844}, deviceScaleFactor: 1}); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const calls = []; await ctx.route(/googleapis\.com/, async (route, req) => { const u = req.url(), body = JSON.parse(req.postData() || '{}'); calls.push({u, body, key: req.headers()['x-goog-api-key']});
    if (u.includes('places:autocomplete')) return route.fulfill({json: {suggestions: [{placePrediction: {placeId: 'P1', text: {text: `${body.input} Real Street, Brooklyn, NY, USA`}, types: []}}]}});
    if (u.includes('computeRoutes')) return route.fulfill({json: {routes: [{distanceMeters: 1609.34 * (12.3 + 5 * (body.intermediates || []).length), duration: `${(37 + 10 * (body.intermediates || []).length) * 60}s`}]}});
    route.abort(); });
  await p.goto('file:///tmp/' + file); await p.fill('#le', 'a@b.c'); await p.fill('#lp', 'x'); await p.click('#lb'); await p.waitForTimeout(600); return {p, calls, errs}; };

// 1. no key (the real build): zero Google requests, demo labels
{ const {p, calls, errs} = await open('demo.html');
  await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
  await p.type('#f_from', 'JFK'); await p.waitForTimeout(400); await p.fill('#f_to', 'Lakewood, NJ'); await p.click('#f_price'); await p.waitForTimeout(500);
  check('without a key: no request goes to Google', calls.length === 0, calls.length + ' requests');
  check('without a key: estimate labeled as demo', (await p.textContent('#f_estnote')).startsWith('Demo estimate'), await p.textContent('#f_estnote'));
  check('no JS errors (no key)', !errs.length, errs.join('; ') || 'none'); await p.context().close(); }

// 2. fake key: suggestions + route with stops come from (fake) Google
{ const {p, calls, errs} = await open('demo-key.html');
  await p.click('.tabs [data-k=rides]'); await p.click('#fab'); await p.waitForTimeout(400);
  await p.type('#f_from', '55 Water'); await p.waitForTimeout(600);
  const sug = await p.$$eval('#f_route ul:not([hidden]) li', l => l.map(x => x.textContent));
  check('with a key: suggestions come from Google Places', sug.some(x => x.includes('Real Street')) && calls.some(c => c.u.includes('places:autocomplete') && c.key === 'TEST-KEY'), sug.join(' | '));
  await p.click('#f_route ul:not([hidden]) li:has-text("Real Street")'); await p.waitForTimeout(300);
  await p.fill('#f_to', 'Lakewood, NJ'); await p.click('#f_price'); await p.waitForTimeout(800);
  check('with a key: miles and time from Google Routes', (await p.inputValue('#f_mi')) === '12.3' && (await p.inputValue('#f_h')) === '0' && (await p.inputValue('#f_m')) === '37', `${await p.inputValue('#f_mi')} mi, ${await p.inputValue('#f_h')} h ${await p.inputValue('#f_m')} min`);
  await p.click('#f_addstop'); await p.fill('#f_s0', 'Penn Station, Manhattan, NY'); await p.click('#f_price'); await p.waitForTimeout(800);
  const rc = calls.filter(c => c.u.includes('computeRoutes')).pop();
  check('stops are sent to Google as waypoints', rc && rc.body.intermediates.length === 1 && rc.body.intermediates[0].address === 'Penn Station, Manhattan, NY' && rc.body.routingPreference === 'TRAFFIC_AWARE', JSON.stringify(rc && rc.body.intermediates));
  check('route with the stop updates miles and time', (await p.inputValue('#f_mi')) === '17.3' && (await p.inputValue('#f_m')) === '47', `${await p.inputValue('#f_mi')} mi, ${await p.inputValue('#f_h')} h ${await p.inputValue('#f_m')} min`);
  check('with a key: note says Google', (await p.textContent('#f_estnote')).includes('Google Maps with traffic'), await p.textContent('#f_estnote'));
  check('no JS errors (key)', !errs.length, errs.join('; ') || 'none'); await p.context().close(); }

console.log(`\n${pass} of ${pass + fail} Google wiring checks passed (fake key, fake answers, nothing sent to Google)`); await b.close(); process.exit(fail ? 1 : 0);
