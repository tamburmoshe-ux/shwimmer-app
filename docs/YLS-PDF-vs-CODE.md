# YLS Chauffeur app: requested items vs. current code

Prepared on December 1, 2026. Branch `v2-not-deployed` on GitHub, `tamburmoshe-ux/shwimmer-app`.

**How to read this.** Each item has three separate columns:
- **Code:** what exists in the app's code now.
- **Tested:** what was actually run, all locally. App tests used the *demo build*, which has sample data and no Supabase. SQL was tested on a *throwaway local Postgres*, not your Supabase.
- **Live:** your real Netlify site and Supabase. **Nothing in this version is live.** It hasn't been deployed, and no SQL has run on Supabase. I couldn't reach your Supabase from my environment, so I verified nothing live.

**Source note.** The PDF file itself isn't in the project files. I could only find screenshots. The item list below comes from the request that listed the PDF's outstanding items (9 groups).

**Legend**
- ✅ Done in code
- 🟡 Done as a demo only
- ⛔ Waits on the SQL file
- ❌ Not done

---

## Three clarifications from the owner

| Clarification | Code | Tested | Live |
|---|---|---|---|
| **Customer outlays on the driver link.** The driver enters what they spent for the client, such as food, in "I paid for the client". The amount is **added to what the driver receives** automatically when they tap Finish. | ✅ The driver page has the field, labeled "Food, supplies… added to your pay". The SQL function `driver_finish_log` sets `driver_expenses` to that amount, and "Driver gets" = share + expenses (+ tolls if the driver paid them). If you had already entered a larger expense, it is kept, so nothing is counted twice. The ride's trip log says the amount is included. | ✅ Local Postgres: share $84.35 + outlay $18.75 = **driver gets $103.10**, the link closed, and a second Finish was rejected. ✅ The calculation test also confirms expenses go to the driver. | ⛔ Not live. Needs `update-v2-FOR-REVIEW.sql`. Until it runs, Finish still works, but the outlay only reaches you as text in the trip log, and you add it by hand. |
| **Google suggestions are demo first.** | 🟡 Address dropdown, miles, time and suggested price use built-in demo data. The app makes no Google calls (no key is set). | ✅ The demo suggestions appear; a ride with stops estimates 49 mi, 1 h 31 min. | Not live. Real Google results need a Google Maps key with billing, which you'd add later. |
| **The driver link expires only when the trip is finished.** | ✅ There's no timer. The link closes when the driver taps Finish. | ✅ Demo Finish works. ✅ Local Postgres: the token is cleared and reuse fails. | The previous driver-link SQL (which you said you ran) already closes on Finish. The new version isn't deployed. |

## 1. Navigation and clients

| Item | Code | Tested | Live |
|---|---|---|---|
| Profile icon at top right opens Settings | ✅ | ✅ opens, Back works | Not deployed |
| Settings removed from bottom bar; Clients in its place | ✅ | ✅ tabs: Rides, Drivers, Home, Reports, Clients | Not deployed |
| "Riders" renamed "Clients" everywhere | ✅ (database names unchanged) | ✅ | Not deployed |
| House icon in the center | ✅ | ✅ | Not deployed |
| Pull to refresh, plus refresh when the app is reopened | ✅ | ✅ in the demo | Not deployed |
| New Ride button hides while scrolling | ✅ | ✅ | Not deployed |

## 2. Client addresses and maps

| Item | Code | Tested | Live |
|---|---|---|---|
| Address dropdown (demo, no Google calls) | 🟡 | ✅ | Not deployed |
| Several saved addresses per client, optional nicknames | ✅ | ✅ | ⛔ needs SQL (`riders.addresses`) |
| Client's saved addresses shown as you type | ✅ | ✅ Home and Office picks appear | ⛔ needs SQL |
| Recent addresses as quick picks; pickup defaults to last used | ✅ | ✅ | Not deployed |
| Editable miles; hours and minutes in separate fields | ✅ | ✅ | Not deployed |
| Suggested price | 🟡 demo estimate; needs a Google key | ✅ | Not deployed |

## 3. Trips and ride entry

| Item | Code | Tested | Live |
|---|---|---|---|
| Multiple stops | ✅ | ✅ | ⛔ needs SQL (`stops`) |
| Review before saving | ✅ | ✅ | Not deployed |
| Opening a trip shows the review, with Edit at the top | ✅ | ✅ | Not deployed |
| Repeat Ride: same client, addresses and price, today's time | ✅ | ✅ | Not deployed |
| Price on top, Tolls underneath | ✅ | ✅ | Not deployed |
| Driver-link popup after saving | ✅ | ✅ | Not deployed |
| Driver page: "Is this the driver?" check, name, client info and phone, pickup, stops, drop-off, Google Maps navigation | ✅ | ✅ navigation link checked | ⛔ stops and client phone need SQL |
| Driver page: layover, tolls, customer outlay, notes; Finish sends the log | ✅ | ✅ demo; ✅ local Postgres | ⛔ numbers need SQL |
| Link expires on Finish, not on a timer | ✅ | ✅ | See clarifications above |

## 4. Driver share, expenses, tolls

| Item | Code | Tested | Live |
|---|---|---|---|
| Editable % | ✅ | ✅ 70% and 75% | ⛔ the stored % needs SQL |
| To the cent: $120.50 at 70% = $84.35 | ✅ | ✅ calculation test and form | Not deployed |
| Money the driver paid for the client goes to the driver | ✅ | ✅ | ⛔ needs SQL |
| Tolls go to whoever paid them | ✅ | ✅ | ⛔ needs SQL (`tolls_paid_by`) |
| Driver share may be larger than the price (shows a loss) | ✅ | ✅ in the demo; ✅ local Postgres | ⛔ your current database **blocks** it until the SQL runs |
| Error for a negative price | ✅ | ✅ | The current database already blocks it |

## 5. Home and Reports

| Item | Code | Tested | Live |
|---|---|---|---|
| Monthly total and missing Home amounts fixed | ✅ Rides load in pages of 1,000, data refreshes on return, and the first days of a month show "last month" | ✅ figure checks | Not checked live; I couldn't reproduce your live problem from here |
| Collected next to You kept | ✅ | ✅ | Not deployed |
| Client debt shown positive, "owed to you" | ✅ | ✅ "$276 owed to you" | Not deployed |
| "Paid to drivers" renamed "Drivers' share" | ✅ | ✅ | Not deployed |
| Export to Excel | ✅ .xlsx with Summary and Rides sheets | ✅ file downloaded | Not deployed |

## 6. Payments and invoices (client profile)

| Item | Code | Tested | Live |
|---|---|---|---|
| Invoice one ride, selected rides, or all, with a combined total | ✅ | ✅ total $81 | ⛔ needs SQL (`invoices` table) |
| Rides marked "Invoiced" | ✅ | ✅ | ⛔ needs SQL |
| Mark paid from a ride row; Mark all paid | ✅ | ✅ | Not deployed |
| Invoiced and Paid are separate statuses | ✅ | ✅ | ⛔ needs SQL |

## 7. Calculation tests

| Item | Code | Tested | Live |
|---|---|---|---|
| All figures rechecked | ✅ | ✅ 11 of 11 calculation tests, 18 of 18 figure checks | — |
| $120.50 × 70% = $84.35 | ✅ | ✅ | — |
| Database rule blocking share above price | ✅ the SQL drops it | ✅ local Postgres | ⛔ still active on Supabase until you run the SQL |

## 8. Performance

| Item | Code | Tested | Live |
|---|---|---|---|
| Timings measured | — | With 5,000 rides: All rides list 1.1–1.4 s; Home about 0.06 s (local, demo) | Live sign-in and save not measured; Supabase unreachable from here |
| "Every save reloads every ride" | ✅ ride saves now update locally (client and driver saves still reload) | ✅ | Not deployed |
| Per-phone dark mode left alone | ✅ unchanged | ✅ light and dark both pass | — |
| Ride numbers not assumed | ✅ uses the number the database returns | ✅ | — |

## 9. Sections and Apple-style buttons

| Item | Code | Tested | Live |
|---|---|---|---|
| Screens grouped into sections, consistent buttons | ✅ ride form, ride review, client profile, driver page, reports | ✅ screenshots in light and dark | Not deployed |

---

## Tests run (December 1, 2026, all local)

| Test | Result |
|---|---|
| `tests/calc.test.mjs`: money rules | 11 of 11 passed |
| `tests/figures.mjs`: Home, Reports and Drivers figures | 18 of 18 passed |
| `tests/v2.mjs`: every flow, light and dark (demo build) | Passed, 0 JavaScript errors |
| `tests/lg.mjs` and `tests/inv.mjs`: logins and invites | Passed, 0 errors |
| `update-v2-FOR-REVIEW.sql` on local Postgres 16 | Applied twice with no errors |
| `tests/outlay-sql-test.sql`: customer outlay | $84.35 + $18.75 = $103.10, link closed, reuse rejected |

These tests weren't run against your live site or Supabase.

## Live and deployed state

- **GitHub:** pushed to branch `v2-not-deployed` only. `main` is unchanged, and no pull request was opened.
- **Netlify:** it deploys from `main`, so it still serves the previous version. I can't see your Netlify settings. If "branch deploys" is on, Netlify could build a preview of this branch, but that wouldn't change your main site.
- **Supabase:** no SQL was run by me. `update-v2-FOR-REVIEW.sql` is waiting for you.

## What you need to do, in order

1. Run `database/update-v2-FOR-REVIEW.sql` in Supabase → SQL Editor. You should see "Success. No rows returned".
2. Tell me when it's done, and I'll merge the branch into `main`, which deploys it.
3. Later: add a Google Maps key for real address suggestions and distances.
