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
