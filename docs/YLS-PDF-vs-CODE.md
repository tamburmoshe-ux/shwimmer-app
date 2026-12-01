# YLS Chauffeur app: PDF requirements vs. current code

Updated December 1, 2026. GitHub `tamburmoshe-ux/shwimmer-app`, branch `v2-not-deployed`.

Follow-up fix: the header comment of the SQL review file wrongly described the share rule as removed. It now says the database rule stays enforced. The change report was also corrected, in both copies.

## Read this first: what this comparison is based on

**The full PDF text isn't available to me.** It isn't in the project files or the repository. The project history only has a link to it, and you told me not to open external links. So this comparison uses only two sources, and I haven't added requirements of my own:

- **[R]** The earlier PDF review in this project ("Review Shwimmer change list PDF"). It summarized the PDF as "Shwimmer All Changes Updated Apple Style": your 13-point list, a calculation test and design suggestions, in 8 areas.
- **[O]** Exact PDF facts you wrote in this thread:
  - Section 7 says the database rule that a driver's share can't be more than the ride price is checked and correct.
  - Invoices cover one ride, selected rides, or all rides, and the PDF states no exclusion for paid rides.
  - Three clarifications: client outlays go to the driver through the driver link; Google suggestions are demo first; the link expires only after Finish.

The PDF's section numbers other than 7 aren't known to me, so the areas below follow the earlier review's order. Some detailed items in your earlier 9-item request (pull to refresh, Repeat Ride, the New Ride button hiding) aren't in either source, so I left them out of this comparison. They're still in the code and listed in `V2-CHANGES.md`.

**The columns are kept separate:**
- **Code:** what the code on `v2-not-deployed` does.
- **Tests run:** only pure-JavaScript and headless-browser tests against the local demo build (sample data, no database, no network). The commands are at the bottom.
- **Live / deployed:** **Not deployed and not verified.** `main` (what Netlify serves) is unchanged, and no SQL has been run on Supabase. I haven't checked any live behavior.

Legend: ✅ done in code · 🟡 done as a demo only · ⛔ needs the SQL review file before it can save live

---

| # | Requirement (source) | Code | Tests run | Live / deployed |
|---|---|---|---|---|
| 1 | Profile icon at top right; Clients in Settings' place on the bottom bar; "Riders" renamed "Clients" **[R]** | ✅ | ✅ `v2.mjs` (tab names, profile opens Settings) | Not deployed, not verified |
| 2a | Google address suggestions as a **demo first**; real setup later **[R][O]** | 🟡 demo list, no Google calls, no key | ✅ `v2.mjs` (demo suggestion appears) | Not deployed. Real Google needs a key |
| 2b | Saved client addresses with nicknames **[R]** | ✅ | ✅ `v2.mjs` | ⛔ needs SQL (`riders.addresses`). Not verified |
| 2c | Miles and drive time can be edited **[R]** | ✅ hours and minutes are separate fields | ✅ `v2.mjs` | Not deployed, not verified |
| 3 | Stops; review before saving; saved trips open in review with Edit **[R]** | ✅ | ✅ `v2.mjs` | ⛔ stops need SQL. Not verified |
| 4a | One-time driver link, no login, only that ride, navigation button, Finish sends the log **[R]** | ✅ | ✅ `v2.mjs` (driver check, Google Maps link, Finish) | ⛔ new fields need SQL. Not verified |
| 4b | Link expires **only after Finish**, with no timer **[O]** | ✅ the app clears the link on Finish. The SQL file clears the token in `driver_finish_log` and has no time-based expiry | ✅ `v2.mjs` (Finish closes it in the demo). ✅ `sql-static.test.mjs` reads the SQL file: token cleared on Finish, no interval or expiry | Not verified live |
| 4c | Driver's **client outlays** (like food) entered on the link are added to what the driver receives **[O]** | ✅ the "I paid for the client" field. In the SQL file, Finish sets `driver_expenses`, and "Driver gets" = share + expenses (+ tolls the driver paid) | ✅ `calc.test.mjs` (expenses count toward driver pay). ✅ `sql-static.test.mjs` (Finish writes the outlay into `driver_expenses`) | ⛔ needs SQL. Before that, the outlay only reaches you as trip-log text. Not verified |
| 5a | Driver % editable, exact to the cent ($120.50 at 70% = $84.35) **[R]** | ✅ | ✅ `calc.test.mjs`, `v2.mjs` | Not deployed, not verified |
| 5b | Driver expenses count toward driver pay; tolls go to whoever paid them **[R]** | ✅ | ✅ `calc.test.mjs`, `figures.mjs` | ⛔ needs SQL. Not verified |
| **5c** | **Section 7: the rule that a driver's share can't be more than the ride price is checked and correct [O]** | ✅ **Fixed in this pass.** The SQL review file no longer drops the constraint `driver_share_not_above_price`. It re-adds `check (driver_share <= price)` only if missing. The app refuses a share above the price in the form, in Review and Save, and in the demo save, with the message "Driver share can't be more than the ride price". A share equal to the price is allowed | ✅ `calc.test.mjs` (rule plus every % from 0 to 100). ✅ `share-limit.mjs` (warning, Save refused, 120% refused, equal allowed, demo save rejected). ✅ `v2.mjs`. ✅ `sql-static.test.mjs` (no DROP CONSTRAINT; constraint present) | Your Supabase already has this constraint from `setup.sql`, per the project files. Not verified live |
| 6 | Fix the monthly total and dashboard amounts; Collected, "owed to you" shown positive, Excel export **[R]** | ✅ | ✅ `figures.mjs` (18 checks), `v2.mjs` (Excel downloads) | Not deployed. I couldn't reproduce your live dashboard problem from here |
| **7** | **Invoices: one ride, selected rides, or all rides; invoiced and paid tracked separately. No paid-rides exclusion [R][O]** | ✅ **Fixed in this pass.** Before, the client profile listed only unpaid rides and the button was "Invoice All Unpaid Rides". Now it lists **every ride, paid ones included, with a Paid tag**, and the button is "Invoice All Rides". One ride is invoiced from the ride view | ✅ `share-limit.mjs`: all 23 rides listed, 22 of them paid; selected rides (one paid, one unpaid) total $203; Invoice All covers all 23. ✅ `v2.mjs` (invoice total) | ⛔ the saved invoice list needs SQL (`invoices` table). Not verified |
| 8 | Group busy screens into sections; same Apple-style buttons **[R]** | ✅ | ✅ `v2.mjs` screenshots in light and dark, 0 JavaScript errors | Not deployed |

The earlier review also flagged two concerns **[R]**:
- **Reloading every ride after each save.** Ride saves now update in place. The `figures.mjs` timing with 5,000 sample rides: All rides list about 1.1 s, Home about 0.06 s.
- **The driver link showing client phone numbers or prices.** The driver page shows the client's name and phone, which your request asked for. It shows no prices.

---

## Tests run in this pass (pure JavaScript or headless browser, local only, no database, no network)

| Command (from `tests/`, after building `/tmp/demo.html`) | Result |
|---|---|
| `node calc.test.mjs` | 12 of 12 passed |
| `node figures.mjs` | 18 of 18 passed |
| `node share-limit.mjs` | 9 of 9 passed, 0 JavaScript errors |
| `node sql-static.test.mjs /tmp/sql/v2.sql` | 7 of 7 passed. It only reads the file text; no SQL was executed |
| `node stale-claims.test.mjs <SQL file> <report files>` | Passed. It reads the files as text and flags any wording claiming the share limit was lifted |
| `node v2.mjs light` / `node v2.mjs dark` | All flows ran, `ERRORS []` |
| `node lg.mjs demo` / `node inv.mjs` | Logins and invites passed, 0 errors |

**Database tests skipped, as you asked:** `tests/sql-local-only-not-run/outlay-sql-test.sql` and `share-limit-sql-test.sql`. They weren't run in this pass and must not be run on Supabase.

**Disclosure.** Before your stop instruction, I ran SQL on a throwaway local Postgres in this container (never on Supabase):
- the corrected review file, twice
- the share-limit test, which showed share above price rejected, equal allowed, an outlay of $84.35 + $18.75 = $103.10, and the link closed and not reusable

Those results aren't counted above. I've stopped that local database.

## What you'd do next (your call)

1. Review `database/update-v2-FOR-REVIEW.sql`, then run it yourself in the Supabase SQL Editor. It doesn't drop the share rule.
2. Tell me when it's done. Then I can merge `v2-not-deployed` into `main`, which deploys it.
