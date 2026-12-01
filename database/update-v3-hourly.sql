-- YL Chauffeur Service: update v3 (hour rate for the suggested price)
-- Run once in the Supabase SQL Editor, after update-v2-CORRECTED.sql.
-- Safe to run twice. It only adds one column to the settings table.
-- It changes no rides, invoices, drivers or clients.

alter table public.settings add column if not exists per_hour numeric(10,2);

-- Start the hour rate at your current per-minute rate x 60 (0.60 -> 36.00).
-- Change it afterwards in the app: Settings > Prices.
update public.settings set per_hour = round(per_minute * 60, 2) where id = 1 and per_hour is null;

-- Let the app see the new column right away.
notify pgrst, 'reload schema';

-- Check (read-only): shows the mile and hour rates the app will use.
select per_mile, per_hour, driver_percent from public.settings where id = 1;
