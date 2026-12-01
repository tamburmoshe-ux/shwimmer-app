-- =====================================================
-- Car service accounting: database setup
-- Paste this whole file into Supabase > SQL Editor > Run
-- =====================================================

-- 1. LOGINS (one row per person who can sign in)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  is_admin boolean not null default false,
  see_rides boolean not null default true,
  see_drivers boolean not null default true,
  see_riders boolean not null default true,
  see_reports boolean not null default false,
  created_at timestamptz not null default now()
);

-- Helper checks used by the security rules
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.can_see(section text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select is_admin or case section
      when 'rides'   then see_rides
      when 'drivers' then see_drivers
      when 'riders'  then see_riders
      when 'reports' then see_reports
      else false end
    from public.profiles where id = auth.uid()), false);
$$;

-- New login gets a profile automatically. The very first login becomes admin.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, is_admin, see_reports)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    not exists (select 1 from public.profiles),
    not exists (select 1 from public.profiles)
  );
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. DRIVERS BOOK
create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. RIDERS BOOK
create table public.riders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

-- 4. RIDES
create table public.rides (
  ride_no bigint generated always as identity (start with 1) primary key,
  ride_code text generated always as ('#' || lpad(ride_no::text, 4, '0')) stored,
  ride_at timestamptz not null default now(),
  rider_id uuid references public.riders(id) on delete set null,
  driver_id uuid references public.drivers(id) on delete set null, -- empty = I took it myself
  pickup text,
  dropoff text,
  price numeric(10,2) not null default 0 check (price >= 0),
  driver_share numeric(10,2) not null default 0 check (driver_share >= 0),
  owner_share numeric(10,2) generated always as (price - driver_share) stored,
  rider_paid boolean not null default false,
  driver_settled boolean not null default false,
  notes text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint driver_share_not_above_price check (driver_share <= price)
);

create index rides_ride_at_idx on public.rides (ride_at);
create index rides_driver_idx on public.rides (driver_id);
create index rides_rider_idx on public.rides (rider_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

create trigger rides_touch before update on public.rides
  for each row execute function public.touch_updated_at();

-- 5. MONTHLY REPORT (for the dashboard)
create view public.monthly_report with (security_invoker = true) as
select
  date_trunc('month', ride_at)::date as month,
  count(*)                            as rides,
  sum(price)                          as total_income,
  sum(driver_share)                   as paid_to_drivers,
  sum(owner_share)                    as my_income,
  sum(price) filter (where not rider_paid)          as riders_still_owe,
  sum(driver_share) filter (where not driver_settled) as drivers_not_settled
from public.rides
group by 1
order by 1 desc;

-- 6. SECURITY RULES (who can see and change what)
alter table public.profiles enable row level security;
alter table public.drivers  enable row level security;
alter table public.riders   enable row level security;
alter table public.rides    enable row level security;

create policy "see own profile or admin sees all" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));
create policy "admin manages logins" on public.profiles
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "drivers section" on public.drivers
  for all to authenticated using ((select public.can_see('drivers'))) with check ((select public.can_see('drivers')));
create policy "riders section" on public.riders
  for all to authenticated using ((select public.can_see('riders'))) with check ((select public.can_see('riders')));
create policy "rides or reports section can read rides" on public.rides
  for select to authenticated using ((select public.can_see('rides')) or (select public.can_see('reports')));
create policy "rides section can add" on public.rides
  for insert to authenticated with check ((select public.can_see('rides')));
create policy "rides section can edit" on public.rides
  for update to authenticated using ((select public.can_see('rides'))) with check ((select public.can_see('rides')));
create policy "rides section can delete" on public.rides
  for delete to authenticated using ((select public.can_see('rides')));

-- Nobody signed out can reach anything
revoke all on public.profiles, public.drivers, public.riders, public.rides, public.monthly_report from anon;
revoke execute on function public.is_admin(), public.can_see(text), public.handle_new_user() from anon, public;
grant execute on function public.is_admin(), public.can_see(text) to authenticated;
