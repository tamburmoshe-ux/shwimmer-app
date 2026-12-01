// Unit tests for the money rules in core.js (runs core.js in a sandbox, no browser)
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const src = fs.readFileSync('/tmp/core.js', 'utf8') + '\n;({rideMath, shareFor, quote, money, r2, Maps, shareTooHigh, SHARE_MSG});';
const ctx = vm.createContext({window: {CONFIG: {SUPABASE_URL: '', SUPABASE_KEY: '', GOOGLE_KEY: ''}}, document: {}, crypto, structuredClone, setTimeout, console, TextEncoder});
const {rideMath, shareFor, quote, money, Maps, shareTooHigh, SHARE_MSG} = vm.runInContext(src, ctx);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', n, name); };

t('PDF example: $120.50 at 70% = $84.35 (not $84)', () => assert.equal(shareFor(120.50, 70), 84.35));
t('money shows cents', () => { assert.equal(money(84.35), '$84.35'); assert.equal(money(84), '$84'); assert.equal(money(-20), '-$20'); });
t('basic ride: kept = price - share', () => { const x = rideMath({price: 120.5, driver_id: 'd', driver_share: 84.35}); assert.equal(x.kept, 36.15); assert.equal(x.driverGets, 84.35); });
t('ride I drove myself: I keep everything except tolls', () => { const x = rideMath({price: 100, tolls: 10, driver_id: null, driver_share: 50}); assert.equal(x.driverGets, 0); assert.equal(x.kept, 90); });
t('tolls paid by company: not driver money, not profit', () => { const x = rideMath({price: 130, tolls: 10, tolls_paid_by: 'company', driver_id: 'd', driver_share: 84}); assert.equal(x.driverGets, 84); assert.equal(x.kept, 36); assert.equal(x.fare, 120); });
t('tolls paid by driver: go fully to the driver', () => { const x = rideMath({price: 130, tolls: 10, tolls_paid_by: 'driver', driver_id: 'd', driver_share: 84}); assert.equal(x.driverGets, 94); assert.equal(x.kept, 36); });
t('money the driver paid for the client goes to the driver', () => { const x = rideMath({price: 135, driver_expenses: 15, driver_id: 'd', driver_share: 84}); assert.equal(x.fare, 120); assert.equal(x.driverGets, 99); assert.equal(x.kept, 36); });
t('% is taken from the fare (price without tolls and expenses)', () => assert.equal(shareFor(rideMath({price: 135, tolls: 10, driver_expenses: 5, driver_id: 'd'}).fare, 70), 84));
t('PDF section 7: driver share can never be more than the price', () => { assert.equal(shareTooHigh({price: 100, driver_share: 100.01}), true); assert.equal(shareTooHigh({price: 100, driver_share: 100}), false); assert.equal(shareTooHigh({price: 120.5, driver_share: 84.35}), false); assert.match(SHARE_MSG, /can't be more than the ride price/); });
t('every % from 0 to 100 keeps the share at or below the price', () => { for (const price of [0, 1, 19.99, 120.5, 999.99]) for (const tolls of [0, 5]) for (let pct = 0; pct <= 100; pct += 0.5) { const fare = rideMath({price, tolls, driver_id: 'd'}).fare; assert.equal(shareTooHigh({price, driver_share: shareFor(fare, pct)}), false, `${price} ${tolls} ${pct}`); } });
t('suggested price: by mile or by hour only', () => { const s = {per_mile: 3, per_hour: 80, base_fee: 15, minimum_fare: 35, airport_fee: 10}; assert.equal(quote(s, 'mile', 20, 35), 60); assert.equal(quote(s, 'mile', 1, 2), 3); assert.equal(quote(s, 'hour', 0, 60), 80); assert.equal(quote(s, 'hour', 0, 70), 93); assert.equal(quote({per_hour: 100}, 'hour', 0, 70), 117); assert.equal(quote({per_hour: 60}, 'hour', 0, 70), 70); assert.equal(quote({per_minute: 0.6}, 'hour', 0, 120), 72); });
t('demo distance estimate adds up every stop', () => { const a = Maps.estimate(['A', 'B'], '2026-12-01T10:00'), b = Maps.estimate(['A', 'C', 'B'], '2026-12-01T10:00'); assert.ok(a.miles > 0 && a.minutes > 0); assert.equal(b.miles, Maps.demoLeg('A', 'C', '2026-12-01T10:00').miles + Maps.demoLeg('C', 'B', '2026-12-01T10:00').miles); });
console.log(`\n${n} calculation tests passed`);
