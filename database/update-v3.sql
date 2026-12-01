-- YL Chauffeur Service: update v3
--   1) an hour rate for the suggested price (settings.per_hour)
--   2) each driver's own pay rate: a percent or a fixed amount per ride (drivers.pay_type, drivers.pay_value)
-- Run once in the Supabase SQL Editor, after update-v2-CORRECTED.sql. Safe to run twice.
-- It only adds columns. It changes no rides, invoices or clients.

alter table public.settings add column if not exists per_hour numeric(10,2);

-- Start the hour rate at your current per-minute rate x 60 (0.60 -> 36.00).
-- Change it afterwards in the app: Settings > Prices.
update public.settings set per_hour = round(per_minute * 60, 2) where id = 1 and per_hour is null;

alter table public.drivers add column if not exists pay_type text not null default 'percent';
alter table public.drivers add column if not exists pay_value numeric(10,2);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'drivers_pay_type_check') then
    alter table public.drivers add constraint drivers_pay_type_check check (pay_type in ('percent', 'amount'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'drivers_pay_value_check') then
    alter table public.drivers add constraint drivers_pay_value_check
      check (pay_value is null or (pay_value >= 0 and (pay_type <> 'percent' or pay_value <= 100)));
  end if;
end $$;

-- Let the app see the new columns right away.
notify pgrst, 'reload schema';

-- Check (read-only): the rates the app will use. pay_value empty = the default % from Settings.
select per_mile, per_hour, driver_percent from public.settings where id = 1;
select name, pay_type, pay_value from public.drivers order by name;
