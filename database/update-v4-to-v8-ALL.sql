-- YL Chauffeur Service: updates v4 to v8 in one go (live location, link opened, live status, outlay, cash collected)
-- Run this whole file once in the Supabase SQL Editor. Safe to run twice: every step checks before it changes anything.
-- Changes no existing rides. It only adds columns and replaces the driver-link functions.

-- columns from update-v2 (skipped if they are already there)
alter table public.rides add column if not exists driver_wait_minutes int;
alter table public.rides add column if not exists driver_tolls numeric(10,2);
alter table public.rides add column if not exists driver_paid_out numeric(10,2);


-- =================== update-v4-live.sql ===================
-- YL Chauffeur Service: update v4 (live rides and the driver's live location)
-- Run once in the Supabase SQL Editor, after update-v3.sql. Safe to run twice.
-- Adds 4 columns to rides and 1 function the driver link calls. Changes no existing data.

alter table public.rides add column if not exists driver_lat double precision;
alter table public.rides add column if not exists driver_lng double precision;
alter table public.rides add column if not exists driver_loc_acc real;
alter table public.rides add column if not exists driver_loc_at timestamptz;

-- The driver link sends its position here. Only works while the link is open (not finished),
-- only with the ride's own link, and at most once every 5 seconds.
create or replace function public.driver_location(p_token text, p_lat double precision, p_lng double precision, p_acc double precision)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Bad location';
  end if;
  update public.rides
  set driver_lat = p_lat,
      driver_lng = p_lng,
      driver_loc_acc = case when p_acc between 0 and 100000 then p_acc end,
      driver_loc_at = now()
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null
    and (driver_loc_at is null or driver_loc_at < now() - interval '5 seconds');
end;
$$;

revoke execute on function public.driver_location(text, double precision, double precision, double precision) from public;
grant execute on function public.driver_location(text, double precision, double precision, double precision) to anon, authenticated;

-- Privacy: the location is wiped when the trip is finished.
create or replace function public.clear_location_on_finish() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.driver_finished_at is not null and old.driver_finished_at is null then
    new.driver_lat := null; new.driver_lng := null; new.driver_loc_acc := null;
  end if;
  return new;
end;
$$;
drop trigger if exists clear_location_on_finish on public.rides;
create trigger clear_location_on_finish before update on public.rides
  for each row execute function public.clear_location_on_finish();

notify pgrst, 'reload schema';

-- Check (read-only): rides with a link open right now and their last location.
select ride_no, driver_started_at, driver_loc_at, driver_lat, driver_lng
from public.rides where driver_finished_at is null and driver_token is not null order by ride_no desc;

-- =================== update-v5-opened.sql ===================
-- YL Chauffeur Service: update v5 (show a ride as live as soon as the driver opens the link)
-- Run once in the Supabase SQL Editor, after update-v4-live.sql. Safe to run twice.
-- Adds 1 column to rides and 1 function the driver link calls. Changes no existing data.

alter table public.rides add column if not exists driver_opened_at timestamptz;

-- The driver link calls this once the driver confirms it's them. Keeps the first time only.
create or replace function public.driver_opened(p_token text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare t timestamptz;
begin
  update public.rides
  set driver_opened_at = coalesce(driver_opened_at, now())
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null
  returning driver_opened_at into t;
  return t;
end;
$$;

revoke execute on function public.driver_opened(text) from public;
grant execute on function public.driver_opened(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- Check (read-only): open driver links, when they were opened and started.
select ride_no, driver_opened_at, driver_started_at, driver_loc_at
from public.rides where driver_finished_at is null and driver_token is not null order by ride_no desc;

-- =================== update-v6-status.sql ===================
-- YL Chauffeur Service: update v6 (live trip status: which address the driver is going to, waiting, wait time)
-- Run once in the Supabase SQL Editor, after update-v5-opened.sql. Safe to run twice.
-- Adds 1 column to rides, 1 new function, and updates driver_trip so the link remembers its status.
-- Changes no existing data.

alter table public.rides add column if not exists driver_status jsonb;

-- The driver link saves its status here: which address (leg), on the way or arrived (phase),
-- since when (at), wait minutes and money the driver paid so far. Small JSON only.
create or replace function public.driver_status(p_token text, p_status jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status is null or jsonb_typeof(p_status) <> 'object' or length(p_status::text) > 2000 then
    raise exception 'Bad status';
  end if;
  update public.rides
  set driver_status = p_status
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null;
end;
$$;

revoke execute on function public.driver_status(text, jsonb) from public;
grant execute on function public.driver_status(text, jsonb) to anon, authenticated;

-- Same as before, plus 'status' so a reopened link picks up where the driver left off.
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
    'status', r.driver_status)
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

-- Check (read-only): open driver links and their live status.
select ride_no, driver_started_at, driver_status
from public.rides where driver_finished_at is null and driver_token is not null order by ride_no desc;

-- =================== update-v7-outlay.sql ===================
-- YL Chauffeur Service: update v7 (money the driver paid for the client is added on top of the price)
-- Run once in the Supabase SQL Editor, after update-v6-status.sql. Safe to run twice.
-- Only replaces the function the driver link calls on Finish Trip. Changes no existing rides.
--
-- Before: the driver's outlay was taken out of the price, so you kept less.
-- Now: the outlay is added to the price the client pays, the driver gets all of it back,
-- and nobody takes a percent of it.

drop function if exists public.driver_finish_log(text, text, int, numeric, numeric);
create function public.driver_finish_log(p_token text, p_report text, p_wait int, p_tolls numeric, p_paid numeric)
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
      -- add only what is new on top of the price, then record it as the driver's outlay
      price = price + case when p_paid > 0 and p_paid <= 100000
                           then greatest(0, round(p_paid, 2) - coalesce(driver_expenses, 0)) else 0 end,
      driver_expenses = case when p_paid > 0 and p_paid <= 100000
                             then greatest(coalesce(driver_expenses, 0), round(p_paid, 2)) else driver_expenses end,
      driver_token = null
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null;
  if not found then
    raise exception 'This trip link is no longer active';
  end if;
end;
$$;

revoke execute on function public.driver_finish_log(text, text, int, numeric, numeric) from public;
grant execute on function public.driver_finish_log(text, text, int, numeric, numeric) to anon, authenticated;

notify pgrst, 'reload schema';

-- =================== update-v8-collected.sql ===================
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
