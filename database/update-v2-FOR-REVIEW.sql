-- FOR REVIEW ONLY. NOT RUN on Supabase. Keeps the rule that a driver share can't exceed the ride price.
-- Run once in Supabase > SQL Editor after reviewing it. Safe to run twice.

-- =====================================================
-- SHWIMMER UPDATE V2  (FOR REVIEW. NOT RUN.)
-- Safe to run once (or again). Supabase > SQL Editor > paste all > Run
-- Needs the earlier files already run (head admin, invites, driver link).
--
-- What it adds:
--  1. Rides: stops, driver %, money the driver paid for the client,
--     who paid the tolls, invoice link, driver's reported numbers.
--  2. Keeps the existing database rule: a driver share can never be more than
--     the ride price (driver_share_not_above_price stays enforced; re-added only
--     if missing, never dropped). A negative price is still blocked.
--  3. Clients: several saved addresses with nicknames.
--  4. Invoices table.
--  5. Driver link page: shows stops, client name and phone, driver name.
--  6. Driver "Finish" also saves wait time, tolls and money paid as numbers.
-- =====================================================

-- 1. RIDES: NEW COLUMNS
alter table public.rides add column if not exists stops jsonb not null default '[]'::jsonb;
alter table public.rides add column if not exists driver_percent numeric(6,2);
alter table public.rides add column if not exists driver_expenses numeric(10,2) not null default 0;
alter table public.rides add column if not exists tolls_paid_by text not null default 'company';
alter table public.rides add column if not exists invoice_id uuid;
alter table public.rides add column if not exists driver_wait_minutes int;
alter table public.rides add column if not exists driver_tolls numeric(10,2);
alter table public.rides add column if not exists driver_paid_out numeric(10,2);
alter table public.rides add column if not exists tolls numeric(10,2) not null default 0;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'rides_tolls_paid_by_check') then
    alter table public.rides add constraint rides_tolls_paid_by_check check (tolls_paid_by in ('company', 'driver'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rides_driver_expenses_check') then
    alter table public.rides add constraint rides_driver_expenses_check check (driver_expenses >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rides_stops_is_list') then
    alter table public.rides add constraint rides_stops_is_list check (jsonb_typeof(stops) = 'array');
  end if;
end $$;

-- 2. KEEP THE RULE: A DRIVER SHARE CAN NEVER BE MORE THAN THE RIDE PRICE
--    (already in your database from setup.sql; this only re-adds it if it is ever missing, it never drops it)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'driver_share_not_above_price' and conrelid = 'public.rides'::regclass) then
    alter table public.rides add constraint driver_share_not_above_price check (driver_share <= price);
  end if;
end $$;

-- 3. CLIENTS: SAVED ADDRESSES  [{"label": "Home", "address": "..."}]
alter table public.riders add column if not exists addresses jsonb not null default '[]'::jsonb;

-- 4. INVOICES
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no bigint generated always as identity,
  rider_id uuid references public.riders(id) on delete set null,
  ride_nos bigint[] not null default '{}',
  total numeric(10,2) not null default 0 check (total >= 0),
  created_at timestamptz not null default now()
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'rides_invoice_id_fkey') then
    alter table public.rides add constraint rides_invoice_id_fkey foreign key (invoice_id) references public.invoices(id) on delete set null;
  end if;
end $$;
alter table public.invoices enable row level security;
drop policy if exists "rides or clients section manages invoices" on public.invoices;
create policy "rides or clients section manages invoices" on public.invoices
  for all to authenticated
  using ((select public.can_see('rides')) or (select public.can_see('riders')))
  with check ((select public.can_see('rides')) or (select public.can_see('riders')));
revoke all on public.invoices from anon;
grant select, insert, update, delete on public.invoices to authenticated;

-- 5. DRIVER LINK PAGE: stops, client name and phone, driver name (still no prices)
create or replace function public.driver_trip(p_token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'code', r.ride_code, 'at', r.ride_at, 'pickup', r.pickup, 'dropoff', r.dropoff,
    'stops', coalesce(r.stops, '[]'::jsonb),
    'rider', coalesce(rd.name, ''), 'rider_phone', coalesce(rd.phone, ''),
    'driver', coalesce(d.name, ''),
    'note', r.driver_instructions, 'miles', r.miles, 'minutes', r.minutes, 'started', r.driver_started_at)
  from public.rides r
  left join public.riders rd on rd.id = r.rider_id
  left join public.drivers d on d.id = r.driver_id
  where length(coalesce(p_token, '')) >= 40 and r.driver_token = p_token and r.driver_finished_at is null;
$$;

-- 6. DRIVER FINISH WITH NUMBERS (the link closes the same way as before)
create or replace function public.driver_finish_log(p_token text, p_report text, p_wait int, p_tolls numeric, p_paid numeric)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.rides set driver_finished_at = now(),
    driver_report = nullif(left(trim(coalesce(p_report, '')), 2000), ''),
    driver_wait_minutes = case when p_wait between 0 and 10000 then p_wait end,
    driver_tolls = case when p_tolls between 0 and 100000 then round(p_tolls, 2) end,
    driver_paid_out = case when p_paid between 0 and 100000 then round(p_paid, 2) end,
    -- money the driver spent for the client (food etc.) goes into what the driver receives
    driver_expenses = case when p_paid > 0 and p_paid <= 100000 then greatest(coalesce(driver_expenses, 0), round(p_paid, 2)) else driver_expenses end,
    driver_token = null
  where length(coalesce(p_token, '')) >= 40 and driver_token = p_token and driver_finished_at is null;
  if not found then raise exception 'This trip link is no longer active'; end if;
end; $$;

revoke execute on function public.driver_trip(text), public.driver_finish_log(text,text,int,numeric,numeric) from public;
grant execute on function public.driver_trip(text), public.driver_finish_log(text,text,int,numeric,numeric) to anon, authenticated;

-- Done. You should see "Success. No rows returned".
