-- =====================================================
-- DRIVER TRIP LINK
-- Safe to run once (or again). Supabase > SQL Editor > paste all > Run
--
-- * Each ride can get one secret link for its driver. No login needed.
-- * The link shows only that ride: time, pickup, drop-off, the rider's
--   first name and your note for the driver. No phone numbers, no prices.
-- * The link closes the moment the driver taps Finish, or if you change
--   the ride's driver.
-- =====================================================

-- 1. NEW RIDE COLUMNS
alter table public.rides add column if not exists driver_instructions text;
alter table public.rides add column if not exists driver_token text;
alter table public.rides add column if not exists driver_started_at timestamptz;
alter table public.rides add column if not exists driver_finished_at timestamptz;
alter table public.rides add column if not exists driver_report text;
create unique index if not exists rides_driver_token_idx on public.rides (driver_token) where driver_token is not null;

-- 2. CHANGING THE DRIVER CLOSES THE OLD LINK
create or replace function public.close_link_on_new_driver() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.driver_id is distinct from old.driver_id then new.driver_token := null; end if;
  return new;
end; $$;
drop trigger if exists close_link_on_new_driver on public.rides;
create trigger close_link_on_new_driver before update on public.rides
  for each row execute function public.close_link_on_new_driver();

-- 3. OFFICE: get (or make) the link code for a ride
create or replace function public.driver_link(p_ride bigint) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare r public.rides;
begin
  if not public.can_see('rides') then raise exception 'You are not allowed to send trip links'; end if;
  select * into r from public.rides where ride_no = p_ride;
  if not found then raise exception 'Ride not found'; end if;
  if r.driver_id is null then raise exception 'Pick a driver for this ride first'; end if;
  if r.driver_finished_at is not null then raise exception 'The driver already finished this trip'; end if;
  if r.driver_token is null then
    update public.rides set driver_token = encode(gen_random_bytes(24), 'hex')
    where ride_no = p_ride returning driver_token into r.driver_token;
  end if;
  return r.driver_token;
end; $$;

-- 4. DRIVER (no login): see the trip, start it, finish it
create or replace function public.driver_trip(p_token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'code', r.ride_code, 'at', r.ride_at, 'pickup', r.pickup, 'dropoff', r.dropoff,
    'rider', split_part(coalesce(rd.name, ''), ' ', 1), 'driver', split_part(coalesce(d.name, ''), ' ', 1),
    'note', r.driver_instructions, 'miles', r.miles, 'minutes', r.minutes, 'started', r.driver_started_at)
  from public.rides r
  left join public.riders rd on rd.id = r.rider_id
  left join public.drivers d on d.id = r.driver_id
  where length(coalesce(p_token, '')) >= 40 and r.driver_token = p_token and r.driver_finished_at is null;
$$;

create or replace function public.driver_start(p_token text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare t timestamptz;
begin
  update public.rides set driver_started_at = coalesce(driver_started_at, now())
  where length(coalesce(p_token, '')) >= 40 and driver_token = p_token and driver_finished_at is null
  returning driver_started_at into t;
  if t is null then raise exception 'This trip link is no longer active'; end if;
  return t;
end; $$;

create or replace function public.driver_finish(p_token text, p_report text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.rides set driver_finished_at = now(), driver_report = nullif(left(trim(coalesce(p_report, '')), 2000), ''),
    driver_token = null
  where length(coalesce(p_token, '')) >= 40 and driver_token = p_token and driver_finished_at is null;
  if not found then raise exception 'This trip link is no longer active'; end if;
end; $$;

revoke execute on function public.driver_link(bigint), public.driver_trip(text), public.driver_start(text),
  public.driver_finish(text,text), public.close_link_on_new_driver() from public;
grant execute on function public.driver_link(bigint) to authenticated;
grant execute on function public.driver_trip(text), public.driver_start(text), public.driver_finish(text,text) to anon, authenticated;

-- Done. You should see "Success. No rows returned".
