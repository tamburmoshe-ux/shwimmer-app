-- ====== UPDATE v13 (app 1.12): each driver's car type ======
-- Lets you pick a car type on each driver (Car, Midsize SUV, SUV, Large SUV, Minivan, Van)
-- and filter or search the Drivers list and the New Ride driver search by it.
-- Safe to run more than once.
alter table public.drivers add column if not exists car_type text;

-- Done. You should see "Success. No rows returned".
