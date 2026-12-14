# YL Chauffeur Service

Phone app for the car service: rides, drivers, riders, prices and reports.

- `index.html` is the whole app. Netlify publishes it straight from this repository.
- `database/setup.sql` is the first database setup (already run).
- `database/all-updates.sql` holds every later database change (already run). Safe to run again.
- `database/update-v12-activity.sql`: Activity & Locations for the head admin only (who is signed in, where, IP, and a log of who did what).
- `database/update-v13-car-type.sql`: a car type on each driver (app 1.12), so drivers can be filtered and searched by car.
- `database/update-v14-flight.sql`: flight number and flight status on airport rides (app 1.13). Also needs the `flight` server function, see `docs/FLIGHT-SETUP.md`.
- `database/update-v15-car-model.sql`: a car model on each driver (app 1.14), picked from typical US cars or typed in.
- `database/update-v16-hourly-pay.sql`: lets a driver be paid a fixed amount per hour (app 1.15). Run once in the Supabase SQL Editor.
- Face ID / Windows Hello sign-in: one-time Supabase switch, see `docs/FACE-ID-SETUP.md`.

## Releasing a new version

1. In `index.html`, raise `APP_VERSION` (for example `'1.2'` to `'1.3'`).
2. In `version.json`, set `"version"` to the same number and list what's new under `"notes"`.
3. Push to main. Phones with the app open see "New version available" and tap **Download new version**.
