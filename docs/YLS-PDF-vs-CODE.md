# YLS Chauffeur app: PDF requirements vs. current code

Updated December 1, 2026. GitHub `tamburmoshe-ux/shwimmer-app`, branch `v2-not-deployed`.

**Source.** This version uses the complete PDF requirements you pasted into the thread on December 1 (items 1 to 9). It replaces the earlier version, which was built only from the PDF review summary. Items the PDF marks as suggestions are labeled **(suggestion)**.

**Every row has three separate columns:**
- **Code:** what the code on `v2-not-deployed` does.
- **Test evidence:** only local tests on the sample-data demo build, run in Claude's workspace. They are pure JavaScript plus a headless browser, with no database and no network. **None of these tests ran against the live app.** The commands are at the bottom.
- **Live / deployed:** **nothing here is deployed or verified live.** On GitHub, `main` (what Netlify serves) is unchanged, and no SQL from this work has run on Supabase.

Legend: ✅ in code · 🟡 demo only (by design) · ⛔ the code exists, but saving it live needs `database/update-v2-FOR-REVIEW.sql` · ⚠️ partly met or unverified (explained in the row)

---

## 1. Navigation and clients

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Profile icon at top right | ✅ opens Settings, Back returns | `v2.mjs` | Not deployed, not verified |
| Clients replaces the Settings bottom tab | ✅ tabs: Rides, Drivers, Home, Reports, Clients | `v2.mjs` (tab list) | Not deployed, not verified |
| Riders renamed to Clients throughout | ✅ every screen label, the picker, the login form text. Database table names are unchanged (internal) | `v2.mjs` | Not deployed, not verified |
| **(suggestion)** House icon for Home in the center | ✅ | `v2.mjs` screenshots | Not deployed, not verified |
| **(suggestion)** Pull to refresh | ✅ also refreshes quietly when you reopen the app after more than 60 s | ⚠️ in the demo, checked by hand only; no automated pull-gesture test | Not deployed, not verified |
| **(suggestion)** Hide the New Ride button while scrolling | ✅ | `v2.mjs` (hidden at the end of the list, back at the top) | Not deployed, not verified |

## 2. Client addresses and maps

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Google address dropdown, **demo only, no real API yet** | 🟡 a built-in demo list. No Google calls are made because no key is set | `v2.mjs` (typing "JFK" shows a demo suggestion) | Not deployed. Real Google needs a key, later |
| Saved addresses per client, optional nicknames | ✅ add, edit and remove on the client profile | `v2.mjs` | ⛔ needs SQL (`riders.addresses`). Not verified |
| Show matches while typing | ✅ the client's saved addresses first, then recent ones, then demo suggestions | `v2.mjs` (quick picks Home, Office, Recent) | ⛔ saved ones need SQL. Not verified |
| **(suggestion)** Recent addresses as quick picks; default to the last one used | ✅ a new ride's pickup defaults to the client's last pickup | `v2.mjs` ("pickup defaulted") | Not deployed, not verified |
| Distance in miles and estimated time calculated after addresses are entered | 🟡 a demo estimate that adds up every leg, including stops | `calc.test.mjs` (estimate adds every stop); `v2.mjs` (49 mi, 1 h 31 min) | Not deployed. Real distances need Google |
| Miles and time editable, hours and minutes separate | ✅ | `v2.mjs` | Not deployed, not verified |
| **(suggestion)** Use Maps and Traffic for the suggested price | 🟡 the demo raises time in the 3 to 7 pm rush. The suggested price comes from your price rules. No real traffic data | `calc.test.mjs` (follows the price rules) | Not deployed. Real traffic needs a Google key |

## 3. Trips and ride entry, driver link

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Add stops | ✅ add and remove stops | `v2.mjs` | ⛔ needs SQL (`stops`). Not verified |
| Trip review before saving | ✅ Review, then Save Ride | `v2.mjs`, `share-limit.mjs` | Not deployed, not verified |
| Opening a trip shows the review, with Edit at the top | ✅ | `v2.mjs` ("view has Edit") | Not deployed, not verified |
| **(suggestion)** Repeat Ride: copies client, addresses and price, with today's time | ✅ | `v2.mjs` (Repeat prefill) | Not deployed, not verified |
| Price above Tolls | ✅ | `v2.mjs` screenshots | Not deployed, not verified |
| Replace the old post-save "Send receipt" suggestion with the driver-link flow | ✅ no Send receipt exists in the code. Saving a ride with a driver opens the link popup | `v2.mjs` (link popup after save) | Not deployed, not verified |
| After saving, a unique one-time link for that ride, to copy or share with the driver, with no login | ✅ Copy Link, Share…, Text to | `v2.mjs` | The link itself already existed from the earlier driver-link SQL. The new version isn't deployed. Not verified |
| "Is this the driver?" prompt | ✅ "Is this <driver name>?" | `v2.mjs` ("confirm: Is this Yossi Levi?") | ⛔ the full driver name needs SQL. Not verified |
| Only the needed details: driver name, client info, pickup, stops, destination | ✅ driver name, client name and phone with a Call button, pickup, stops, drop-off, and the office note. No prices are shown | `v2.mjs` | ⛔ stops and client phone need SQL. Not verified |
| Exact location | ⚠️ each point shows its exact address, with its own "Go" button to open that spot in Google Maps. The driver's own GPS position isn't tracked; I read the PDF as the exact addresses | `v2.mjs` | Not verified |
| Google Maps navigation button | ✅ start to finish, with stops as waypoints | `v2.mjs` (checks the exact Maps URL) | Not verified |
| Driver can add a customer outlay (like food) plus needed details | ✅ "I paid for the client", wait/layover, tolls paid, and notes | `v2.mjs` (Finish) | ⛔ the numbers need SQL. Until then they arrive only as text in the log. Not verified |
| Finish sends the ride log to the admin | ✅ shown under "Driver trip log" on the ride | `v2.mjs` ("Trip finished") | ⛔ needs SQL (`driver_finish_log`). Not verified |
| Link expires **only on Finish**, with no timer | ✅ the token is cleared on Finish. No time limit exists | `v2.mjs`; `sql-static.test.mjs` (token cleared in Finish; no interval or expiry in the SQL) | Not verified |
| Admin-only app; each driver sees only their own ride | ✅ drivers have no accounts. The link opens only that ride, through the database function | Code review only. Access control can only really be proven on the live database | Not verified |

## 4. Driver share, expenses and tolls

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Editable driver-share percent | ✅ the % and the $ share stay in sync | `v2.mjs` (70% and 75%) | ⛔ the saved % needs SQL. Not verified |
| Exact cents: $120.50 at 70% = $84.35 | ✅ | `calc.test.mjs`, `v2.mjs` | Not deployed, not verified |
| Money the driver paid for the client counts toward what the driver receives, not company money | ✅ "Driver gets" = share + outlay (+ tolls the driver paid). An outlay sent through the driver link is added on Finish | `calc.test.mjs`; `figures.mjs`; `sql-static.test.mjs` | ⛔ needs SQL. Not verified |
| Tolls go fully to whoever paid them | ✅ "Tolls paid by: Company / Driver" | `calc.test.mjs` | ⛔ needs SQL (`tolls_paid_by`). Not verified |
| **Keep the database check that stops a driver share above the ride price** (the PDF marks it correct) | ✅ the SQL file keeps `driver_share_not_above_price` and re-adds it only if missing. The app refuses a higher share in the form, on Save, and in the demo data. A share equal to the price is allowed | `calc.test.mjs`; `share-limit.mjs`; `sql-static.test.mjs`; `stale-claims.test.mjs`; `figures.mjs` (every sample ride keeps the rule) | Your Supabase has the check from `setup.sql`. Not verified live |
| Negative price shows the correct error | ✅ "Price can't be negative". The database also blocks it | `v2.mjs` (toast) | Not verified |

## 5. Home and reports

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Investigate the monthly total not loading recent trips, and the missing Home amounts | ✅ possible causes fixed in code: rides now load in pages of 1,000 (the database returns at most 1,000 at a time); data refreshes when the app is reopened; early in a month, Home shows last month's figure | `figures.mjs` (Home matches the rules) | ⚠️ **Not reproduced live and not verified.** I can't reach your Supabase from here, so the real cause is unconfirmed |
| **(suggestion)** Collected next to You kept | ✅ Home and Reports | `figures.mjs` | Not deployed, not verified |
| **(suggestion)** Client debt shown as a positive "owed to you" | ✅ | `figures.mjs` ($276 owed to you) | Not deployed, not verified |
| **(suggestion)** Rename "Paid to drivers" to "Drivers' share", or count only paid amounts | ✅ both: a "Drivers' share" row plus a separate "Paid out to drivers" row | `figures.mjs` | Not deployed, not verified |
| **(suggestion)** Export to Excel | ✅ .xlsx with Summary and Rides sheets, for this month or all | `v2.mjs` (file downloads) | Not deployed, not verified |

## 6. Payments and invoices

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Payments and invoices section on each client profile | ✅ | `v2.mjs`, `share-limit.mjs` | ⛔ the saved invoice list needs SQL (`invoices`). Not verified |
| Invoice one ride | ✅ from the ride view | `v2.mjs` | ⛔ needs SQL. Not verified |
| Invoice selected rides, with a combined total | ✅ | `share-limit.mjs` (a paid and an unpaid ride selected, $203) | ⛔ needs SQL. Not verified |
| Invoice all rides together, **paid ones included** | ✅ "Invoice All Rides" lists every ride, paid ones tagged Paid | `share-limit.mjs` (23 rides, 22 paid, all on the invoice) | ⛔ needs SQL. Not verified |
| Mark rides as invoiced | ✅ an "Invoiced" tag on the ride | `v2.mjs` | ⛔ needs SQL (`invoice_id`). Not verified |
| **(suggestion)** Mark paid from the ride row | ✅ | `v2.mjs` | Not deployed, not verified |
| **(suggestion)** Mark all paid on the client page | ✅ | Code only; no automated test for this button | Not deployed, not verified |
| Invoiced and paid stay separate statuses | ✅ separate tags and fields | `share-limit.mjs` (paid rides can still be invoiced) | ⛔ needs SQL. Not verified |

## 7. Calculation-test notes (earlier PDF tests are historical snapshots, not current proof)

| Note to preserve or check | Code | Current test evidence (local demo) | Live / deployed |
|---|---|---|---|
| Per ride: price, driver share, You kept | ✅ | `calc.test.mjs` (12 checks, including $120.50 → $84.35 / $36.15 kept) | Not verified live |
| Home: kept this month, total, today, clients owe, amount owed to drivers | ✅ | `figures.mjs` (7 Home checks) | Not verified live |
| Reports: summary, still open, by driver, six-month chart | ✅ | `figures.mjs` (summary, still open, the chart's latest month, and new **by-driver** checks of rides, driver gets and kept for each driver) | Not verified live |
| Amount still owed on the Drivers page | ✅ | `figures.mjs` (each driver) | Not verified live |
| Database check that stops a share above the price | ✅ kept | `sql-static.test.mjs` reads the file; no SQL was executed | Not verified live |

## 8. Performance and other notes

| Note | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Earlier report: save/load 0.2–0.4 s, sign-in about 2.4 s | No change aimed at sign-in | ⚠️ **Not measured again.** Those figures are a historical snapshot | Not measured live; I can't reach Supabase from here |
| Reloading every ride after a save could slow down at thousands of rides | ✅ saving a ride now updates it in place. Client and driver saves still reload | `figures.mjs` timing, 5,000 sample rides: All rides list about 1.1–1.4 s, Home about 0.06 s (local, not live) | Not verified live |
| Dark mode is saved per phone; no change requested | ✅ unchanged (stored on each phone) | `v2.mjs` runs light and dark | — |
| Ride numbers #0002/#0003 and next #0004 were only true at that test time | ✅ the app shows the number the database gives each ride and never assumes the next one | Code check. **I don't state the current next number,** because I haven't checked it live | Not checked |

## 9. App-wide UI and UX

| Requirement | Code | Test evidence | Live / deployed |
|---|---|---|---|
| Group screens with many fields or actions into clear sections, like Settings | ✅ ride form, ride review, client profile, driver page, Reports | `v2.mjs` screenshots, light and dark | Not deployed, not verified |
| Consistent Apple-style buttons | ✅ the same pill, cell and big-button styles everywhere | `v2.mjs` screenshots (visual check only) | Not deployed, not verified |

---

## Still missing or unverified

- **Nothing is live.** The branch isn't merged, so Netlify still serves the old app. Every row above is unverified live.
- **The ⛔ items need `database/update-v2-FOR-REVIEW.sql`,** which you plan to run. It keeps the share rule.
- **Google is demo only:** the address dropdown, miles and time, and traffic-based pricing need a Google Maps key later.
- **Monthly total and Home amounts:** likely causes are fixed in code, but your live problem wasn't reproduced.
- **Speed:** sign-in and save times weren't measured again.
- **Exact location:** read as exact addresses with map buttons; the driver's live GPS isn't tracked.
- **No automated test** for pull to refresh or Mark all paid. Both are in the code.

## Tests run for this commit (local, demo build, no database, no network)

| Command (from `tests/`; the demo is built from the branch's code) | Result |
|---|---|
| `node calc.test.mjs` | 12 of 12 passed |
| `node figures.mjs` | 30 of 30 passed, plus a check that every sample ride keeps share ≤ price |
| `node share-limit.mjs` | 9 of 9 passed, 0 JavaScript errors |
| `node sql-static.test.mjs ../database/update-v2-FOR-REVIEW.sql` | 7 of 7 passed. Reads text only |
| `node stale-claims.test.mjs <SQL and report files>` | Passed. Reads text only; flags wording claiming the share limit was lifted |
| `node v2.mjs light` / `node v2.mjs dark` | All flows ran, `ERRORS []` |
| `node lg.mjs demo` / `node inv.mjs` | Logins and invites passed, 0 errors |

**Database tests not run:** `tests/sql-local-only-not-run/*.sql`, as you asked. They must never be run on Supabase.

**Disclosure.** Earlier today, before your stop instruction, I ran SQL on a throwaway local Postgres in Claude's workspace (never on Supabase):
- the corrected review file, twice
- the share-limit test, which showed share above price rejected, equal allowed, an outlay of $84.35 + $18.75 = $103.10, and the link closed and not reusable

Those results aren't counted above. That local database is stopped.

## Next steps (your call)

1. Review `database/update-v2-FOR-REVIEW.sql`, then run it yourself in the Supabase SQL Editor.
2. Tell me when it's done. Then I can merge `v2-not-deployed` into `main`, which deploys it, and check the live app with you.
