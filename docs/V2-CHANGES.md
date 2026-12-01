# YLS app v2: change report

Status: saved in project files and pushed to GitHub branch `v2-not-deployed` only (main unchanged). **Not deployed. No SQL was run on Supabase.** During development, SQL was run on a throwaway local Postgres in Claude's workspace only (see the disclosure in `YLS-PDF-vs-CODE.md`).

This file exists in two places with the same text: `docs/V2-CHANGES.md` in the GitHub repo (the tracked copy) and `app/V2-CHANGES.md` in the project files.

## Files touched
- `app/index.html`: demo build (sample data, no login needed)
- `app/live/index.html`: live build (your Supabase URL and public key)
- `app/previous-driver-link/`: backup of the version that was there before
- `database/update-v2-FOR-REVIEW.sql`: new migration, **for review, not run**
- `tests/`: v2.mjs (end-to-end), calc.test.mjs, figures.mjs, share-limit.mjs, sql-static.test.mjs, stale-claims.test.mjs, lg.mjs (logins), inv.mjs (invites)
- `tests/sql-local-only-not-run/`: SQL tests for a throwaway local database only; never run on Supabase

## What changed
1. **Navigation.** Bottom bar: Rides, Drivers, Home (house, center), Reports, Clients. A profile icon at the top right opens Settings. "Riders" is now "Clients" everywhere. Pull to refresh still works, and the app also refreshes when you come back to it after a minute. The New Ride button hides while you scroll.
2. **Addresses.** Each client can have several saved addresses with optional nicknames. Typing shows the client's saved addresses first, then recent ones, then the demo suggestions. A new ride starts from the client's last pickup. Miles, hours and minutes can be edited. The suggested price is a demo estimate.
3. **Rides.** You can add multiple stops. Saving shows a review first. Opening a ride shows the review, with Edit at the top. Repeat Ride copies the ride with today's time. Price sits above Tolls. After you save, a popup offers the driver link.
4. **Driver page.** It starts with "Is this <driver>?" and then shows the driver's name, the client's name and phone with a Call button, and pickup, stops and drop-off. It has a Google Maps navigation button and fields for wait/layover, tolls and money paid for the client, plus notes. Finish sends the log and closes the link (no timer).
5. **Money.** The % can be edited and amounts are exact to the cent ($120.50 at 70% is $84.35). Money the driver paid for the client goes to the driver. Tolls go to whoever paid them. A driver share can never be more than the ride price (PDF section 7); the app refuses it, and the database rule stays. A negative price is blocked.
6. **Home and Reports.** Both show You kept next to Collected. Client debt shows as a positive amount labeled "owed to you". "Paid to drivers" is now "Drivers' share". Export to Excel offers this month or everything.
7. **Client profile.** You can invoice one ride, selected rides, or all rides (paid ones included, tagged Paid), with a combined total and a printable invoice. Invoiced and Paid are separate statuses. Rides can be marked paid one at a time from their row, or several at once.
8. **Speed.** Saving a ride no longer reloads every ride. Rides load in pages of 1,000, so none are cut off.
9. **Screens.** Forms are grouped into sections and buttons are consistent.

## Tests (run locally on the demo build)
- Calculations (`node calc.test.mjs`): 12 of 12 passed.
- Figure checks on Home, Reports (including By driver) and Drivers (`node figures.mjs`): 30 of 30 passed, and every sample ride keeps share ≤ price.
- Share limit and invoices (`node share-limit.mjs`): 9 of 9 passed.
- SQL file text, read only (`node sql-static.test.mjs`): 7 of 7 passed.
- No stale "share above price" wording in the SQL and report files (`node stale-claims.test.mjs`): passed.
- End-to-end in light and dark mode: every flow passed with 0 JavaScript errors.
- Logins and invites (regression): passed.
- SQL: earlier in development it was run on a throwaway local Postgres only, never on Supabase. The latest checks only read the SQL file's text.
- Timing with 5,000 rides: All rides list about 1.1 s, Home about 0.05 s. Live sign-in and save times were not measured because Supabase can't be reached from here.

## Blockers and what is demo-only or code-only
- **SQL not run.** Until `update-v2-FOR-REVIEW.sql` runs, the live app saves rides without the following fields and shows a notice: stops, expenses, who paid tolls, the driver %, saved addresses, invoices, the richer driver page, and the finish log.
- **Maps are demo only.** The address dropdown, miles, time and suggested price are estimates. Real results need a Google Maps key and billing.
- **Live behavior not verified.** This environment can't reach Supabase.
- **Not deployed.** main is unchanged, so Netlify still serves the previous version.
- **"Kept" now subtracts tolls and expenses.** Past rides that had tolls will show a lower "kept" than before.
- **"Send receipt."** No such button exists in the code, so there was nothing to replace.
