-- LOCAL-ONLY regression test (throwaway Postgres with setup.sql + update-v2-FOR-REVIEW.sql). Do NOT run on Supabase.
-- PDF section 7: a driver's share can never be more than the ride price.
\set ON_ERROR_STOP 0
select 'constraint: ' || pg_get_constraintdef(oid) from pg_constraint where conname = 'driver_share_not_above_price';
-- 1. above price must FAIL
update rides set price = 100, tolls = 0, driver_share = 100.01 where ride_no = 1;
-- 2. equal to price must pass
update rides set price = 100, tolls = 0, driver_share = 100 where ride_no = 1;
select '2. equal ok: share=' || driver_share || ' price=' || price from rides where ride_no = 1;
-- 3. customer outlay through the driver link still adds to driver pay (share stays <= price)
update rides set price = 120.50, driver_share = 84.35, driver_expenses = 0, driver_token = repeat('b', 65), driver_finished_at = null where ride_no = 1;
set role anon;
select public.driver_finish_log(repeat('b', 65), 'Bought lunch', 30, null, 18.75);
reset role;
select '3. after Finish: share=' || driver_share || ' outlay=' || driver_expenses || ' driver gets=' || (driver_share + driver_expenses) || ' link closed=' || (driver_token is null) from rides where ride_no = 1;
-- 4. link cannot be reused after Finish (no timer involved)
set role anon;
select public.driver_finish_log(repeat('b', 65), 'again', null, null, 1);
reset role;
