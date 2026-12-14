-- ====== UPDATE v16 (app 1.15): pay a driver a fixed amount per hour ======
-- Adds a third pay rule on each driver: 'hour' (a fixed $ per hour of the ride),
-- next to 'percent' and 'amount' (a fixed $ per ride).
-- It only widens the allowed values. It changes no drivers, rides or prices.
-- Safe to run more than once.
alter table public.drivers drop constraint if exists drivers_pay_type_check;
alter table public.drivers add constraint drivers_pay_type_check check (pay_type in ('percent', 'amount', 'hour'));

-- Let the app see it right away.
notify pgrst, 'reload schema';

-- Done. You should see "Success. No rows returned".
