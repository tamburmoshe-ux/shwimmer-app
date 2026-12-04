-- YL Chauffeur Service: update v8 (on Finish, the driver says how much cash they took from the client)
-- Run once in the Supabase SQL Editor, after update-v7-outlay.sql. Safe to run twice.
-- Adds 1 column to rides, 1 new function, and updates driver_trip so the link can show the price.
-- Changes no existing rides.
--
-- How the money works:
--   driver_collected = cash the driver took from the client.
--   What you owe the driver = driver share + what they paid for the client - driver_collected.
--   A negative number means the driver owes you (for example they took the full price).
--   "Yes, all of it" also marks the client as paid. "Part" or "No" leaves the client as not paid.
--
-- Until this is run, the app still works: Finish uses the old function, and the cash answer
-- is written into the trip log text instead of being saved as a number.

alter table public.rides add column if not exists driver_collected numeric;

drop function if exists public.driver_finish_money(text, text, int, numeric, numeric, numeric, boolean);
create function public.driver_finish_money(p_token text, p_report text, p_wait int, p_tolls numeric, p_paid numeric, p_collected numeric, p_full boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.rides
  set driver_finished_at = now(),
      driver_report = nullif(left(trim(coalesce(p_report, '')), 2000), ''),
      driver_wait_minutes = case when p_wait between 0 and 10000 then p_wait end,
      driver_tolls = case when p_tolls between 0 and 100000 then round(p_tolls, 2) end,
      driver_paid_out = case when p_paid between 0 and 100000 then round(p_paid, 2) end,
      -- same as update-v7: what the driver paid for the client goes on top of the price
      price = price + case when p_paid > 0 and p_paid <= 100000
                           then greatest(0, round(p_paid, 2) - coalesce(driver_expenses, 0)) else 0 end,
      driver_expenses = case when p_paid > 0 and p_paid <= 100000
                             then greatest(coalesce(driver_expenses, 0), round(p_paid, 2)) else driver_expenses end,
      -- new: the cash the driver took, and whether the client paid all of it
      driver_collected = case when p_collected > 0 and p_collected <= 100000 then round(p_collected, 2) end,
      rider_paid = coalesce(p_full, false),
      driver_token = null
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null;
  if not found then
    raise exception 'This trip link is no longer active';
  end if;
end;
$$;

revoke execute on function public.driver_finish_money(text, text, int, numeric, numeric, numeric, boolean) from public;
grant execute on function public.driver_finish_money(text, text, int, numeric, numeric, numeric, boolean) to anon, authenticated;

-- Same as update-v6, plus price, driver_share and driver_expenses so the link can say
-- "The client pays $X" and work out who owes whom.
drop function if exists public.driver_trip(text);
create function public.driver_trip(p_token text)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'code', r.ride_code,
    'at', r.ride_at,
    'pickup', r.pickup,
    'dropoff', r.dropoff,
    'stops', coalesce(r.stops, '[]'::jsonb),
    'rider', coalesce(rd.name, ''),
    'rider_phone', coalesce(rd.phone, ''),
    'driver', coalesce(d.name, ''),
    'note', r.driver_instructions,
    'miles', r.miles,
    'minutes', r.minutes,
    'started', r.driver_started_at,
    'status', r.driver_status,
    'price', r.price,
    'driver_share', coalesce(r.driver_share, 0),
    'driver_expenses', coalesce(r.driver_expenses, 0))
  from public.rides r
  left join public.riders rd on rd.id = r.rider_id
  left join public.drivers d on d.id = r.driver_id
  where length(coalesce(p_token, '')) >= 40
    and r.driver_token = p_token
    and r.driver_finished_at is null;
$$;

revoke execute on function public.driver_trip(text) from public;
grant execute on function public.driver_trip(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- Check (read-only): the new column exists.
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'rides' and column_name = 'driver_collected';
