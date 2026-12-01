-- Local-only test (throwaway Postgres with update-v2 applied). Do NOT run on Supabase.
-- Expected: share 84.35 + client outlay 18.75 = driver gets 103.10; link closes; reuse fails.
update rides set driver_token = repeat('a',65), driver_finished_at = null, driver_expenses = 0, driver_share = 84.35, price = 120.50, tolls = 0 where ride_no = 1;
set role anon;
select public.driver_finish_log(repeat('a',65), 'Bought lunch', 30, null, 18.75);
reset role;
select driver_share, driver_expenses, driver_paid_out, driver_token is null as link_closed, driver_share + driver_expenses as driver_gets from rides where ride_no = 1;
