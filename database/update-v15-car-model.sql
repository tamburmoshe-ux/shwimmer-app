-- ====== UPDATE v15 (app 1.14): each driver's car model ======
-- Keeps the car model you pick or type on each driver (like "Chevrolet Suburban"),
-- next to the car type from update v13. Searching drivers finds them by model too.
-- Safe to run more than once.
alter table public.drivers add column if not exists car_model text;

-- Done. You should see "Success. No rows returned".
