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
