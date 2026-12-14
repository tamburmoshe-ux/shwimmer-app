-- YL Chauffeur Service: update v14 (app 1.13): flight number and flight status on airport rides
-- Run once in the Supabase SQL Editor. Safe to run again. Changes no existing rides.
--
--   * rides.flight_no : the flight the office typed (for example "B6 1124")
--   * ride_flights    : the last flight status the server got from SerpApi, one row per ride
--                       (only the "flight" edge function writes it, so status checks don't fill the activity log)
--   * driver_trip     : the driver link also gets the flight number and its last status

alter table public.rides add column if not exists flight_no text;
create table if not exists public.ride_flights (
  ride_no bigint primary key references public.rides(ride_no) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.ride_flights enable row level security;   -- no policies: only the server function reads and writes it

-- Same as update-v8, plus flight_no and flight.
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
    'driver_expenses', coalesce(r.driver_expenses, 0),
    'flight_no', r.flight_no,
    'flight', f.data)
  from public.rides r
  left join public.riders rd on rd.id = r.rider_id
  left join public.drivers d on d.id = r.driver_id
  left join public.ride_flights f on f.ride_no = r.ride_no
  where length(coalesce(p_token, '')) >= 40
    and r.driver_token = p_token
    and r.driver_finished_at is null;
$$;

revoke execute on function public.driver_trip(text) from public;
grant execute on function public.driver_trip(text) to anon, authenticated;

-- the "flight" server function reads logins and rides, and keeps the last status
grant usage on schema public to service_role;
grant select on public.profiles to service_role;
grant select on public.rides to service_role;
grant select, insert, update on public.ride_flights to service_role;

notify pgrst, 'reload schema';

-- Check (read-only): should show flight_no and ride_flights.
select 'flight_no' as added from information_schema.columns where table_schema = 'public' and table_name = 'rides' and column_name = 'flight_no'
union all select 'ride_flights' where to_regclass('public.ride_flights') is not null;
