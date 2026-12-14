-- =====================================================
-- ALL DATABASE UPDATES IN ONE FILE
-- Safe to run once (or again): it skips anything already done.
-- Supabase > SQL Editor > New query > paste this whole file > Run
-- (Needs the first setup.sql, which you already ran.)
-- =====================================================

-- 1. PRICES (one row, edited on the Admin page)
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  base_fee numeric(10,2) not null default 15,
  per_mile numeric(10,2) not null default 3,
  per_minute numeric(10,2) not null default 0.60,
  minimum_fare numeric(10,2) not null default 35,
  airport_fee numeric(10,2) not null default 10,
  driver_percent numeric(5,2) not null default 70,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

alter table public.settings enable row level security;
drop policy if exists "everyone signed in reads prices" on public.settings;
create policy "everyone signed in reads prices" on public.settings
  for select to authenticated using (true);
drop policy if exists "admin edits prices" on public.settings;
create policy "admin edits prices" on public.settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.settings from anon;

-- 2. TRIP DETAILS ON EACH RIDE
alter table public.rides add column if not exists miles numeric(8,1);
alter table public.rides add column if not exists minutes int;
alter table public.rides add column if not exists tolls numeric(10,2) not null default 0;

-- 3. SHOW EMAIL ON THE LOGINS LIST
alter table public.profiles add column if not exists email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, is_admin, see_reports)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    new.email,
    not exists (select 1 from public.profiles),
    not exists (select 1 from public.profiles)
  );
  return new;
end; $$;

-- 4. ADMIN TOOLS FOR LOGINS (only an admin can use these)
create or replace function public.admin_create_user(p_email text, p_password text, p_name text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := gen_random_uuid();
begin
  if not public.is_admin() then raise exception 'Only an admin can add logins'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then
    raise exception 'That email already has a login';
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', lower(p_email),
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), now(), now(),
    '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true),
    'email', now(), now(), now());
  return uid;
end; $$;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can change passwords'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
  where id = p_user;
end; $$;

create or replace function public.admin_delete_user(p_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can delete logins'; end if;
  if p_user = auth.uid() then raise exception 'You cannot delete your own login'; end if;
  delete from auth.users where id = p_user;
end; $$;

revoke execute on function public.admin_create_user(text,text,text), public.admin_set_password(uuid,text), public.admin_delete_user(uuid) from anon, public;
grant execute on function public.admin_create_user(text,text,text), public.admin_set_password(uuid,text), public.admin_delete_user(uuid) to authenticated;

-- 5. LET SIGNED-IN PEOPLE USE THE TABLES
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.drivers, public.riders, public.rides to authenticated;
grant select on public.monthly_report to authenticated;
grant usage, select on all sequences in schema public to authenticated;

do $$ begin
  if to_regclass('public.settings') is not null then
    execute 'grant select, update on public.settings to authenticated';
  end if;
end $$;

-- 6. ACTIVE SWITCH FOR RIDERS
alter table public.riders add column if not exists active boolean not null default true;


-- H1. NEW COLUMNS
alter table public.profiles add column if not exists is_owner boolean not null default false;
alter table public.profiles add column if not exists can_add_logins boolean not null default false;
alter table public.profiles add column if not exists created_by uuid references public.profiles(id) on delete set null;

-- H2. MAKE YOUR ACCOUNT (the first admin) THE HEAD ADMIN, only if none is set yet
update public.profiles set is_owner = true, is_admin = true
where id = (select id from public.profiles where is_admin order by created_at limit 1)
  and not exists (select 1 from public.profiles where is_owner);
create unique index if not exists only_one_head_admin on public.profiles (is_owner) where is_owner;

-- H3. HELPER CHECKS
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_owner from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.can_add_logins() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or can_add_logins from public.profiles where id = auth.uid()), false);
$$;

-- Can the signed-in person see and manage this login?
-- Head admin: everyone. Admin: everyone except the head admin.
-- "Can add logins": only the logins they added themselves.
create or replace function public.may_manage(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles t, public.profiles me
    where t.id = p_user and me.id = auth.uid()
      and (not t.is_owner or me.is_owner)
      and (me.is_admin or (me.can_add_logins and not t.is_admin and t.created_by = me.id)));
$$;

-- Are these switches allowed for the signed-in person to set?
create or replace function public.flags_allowed(p_admin boolean, p_owner boolean, p_rides boolean,
  p_drivers boolean, p_riders boolean, p_reports boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when me.is_owner then (not p_owner or p_admin)
      when me.is_admin then not p_owner
      else not p_admin and not p_owner
        and (not p_rides or me.see_rides) and (not p_drivers or me.see_drivers)
        and (not p_riders or me.see_riders) and (not p_reports or me.see_reports)
    end
    from public.profiles me where me.id = auth.uid()), false);
$$;

revoke execute on function public.is_owner(), public.can_add_logins(), public.may_manage(uuid),
  public.flags_allowed(boolean,boolean,boolean,boolean,boolean,boolean) from anon, public;
grant execute on function public.is_owner(), public.can_add_logins(), public.may_manage(uuid),
  public.flags_allowed(boolean,boolean,boolean,boolean,boolean,boolean) to authenticated;

-- H4. WHO SEES AND CHANGES LOGINS
drop policy if exists "see own profile or admin sees all" on public.profiles;
drop policy if exists "admin manages logins" on public.profiles;
drop policy if exists "see own login and the logins you manage" on public.profiles;
drop policy if exists "change the logins you manage" on public.profiles;

create policy "see own login and the logins you manage" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.may_manage(id));

create policy "change the logins you manage" on public.profiles
  for update to authenticated
  using (public.may_manage(id) and (id <> (select auth.uid()) or (select public.is_admin())))
  with check (public.flags_allowed(is_admin, is_owner, see_rides, see_drivers, see_riders, see_reports));

-- H5. ADD / PASSWORD / DELETE LOGINS
create or replace function public.admin_create_user(p_email text, p_password text, p_name text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := gen_random_uuid();
begin
  if not public.can_add_logins() then raise exception 'You are not allowed to add logins'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then
    raise exception 'Could not create this login. Try a different email.';
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', lower(p_email),
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), now(), now(),
    '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true),
    'email', now(), now(), now());
  -- a new login starts with nothing turned on; the app then sets what it can see
  update public.profiles set is_admin = false, see_rides = false, see_drivers = false,
    see_riders = false, see_reports = false, created_by = auth.uid() where id = uid;
  return uid;
end; $$;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not (p_user = auth.uid() or public.may_manage(p_user)) then raise exception 'You are not allowed to change this password'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
  where id = p_user;
end; $$;

create or replace function public.admin_delete_user(p_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user = auth.uid() then raise exception 'You cannot delete your own login'; end if;
  if not public.may_manage(p_user) then raise exception 'You are not allowed to delete this login'; end if;
  delete from auth.users where id = p_user;
end; $$;

revoke execute on function public.admin_create_user(text,text,text), public.admin_set_password(uuid,text), public.admin_delete_user(uuid) from anon, public;
grant execute on function public.admin_create_user(text,text,text), public.admin_set_password(uuid,text), public.admin_delete_user(uuid) to authenticated;


-- I1. WAITING INVITES
create table if not exists public.invites (
  email text primary key,
  full_name text,
  is_admin boolean not null default false,
  can_add_logins boolean not null default false,
  see_rides boolean not null default false,
  see_drivers boolean not null default false,
  see_riders boolean not null default false,
  see_reports boolean not null default false,
  invited_by uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

alter table public.profiles add column if not exists needs_password boolean not null default false;

-- I2. NEW ACCOUNTS: only the very first one, invited people, or logins an admin creates
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invites;
begin
  select * into inv from public.invites where email = lower(new.email);
  if found then
    insert into public.profiles (id, full_name, email, is_admin, can_add_logins, see_rides, see_drivers,
      see_riders, see_reports, created_by, needs_password)
    values (new.id, coalesce(inv.full_name, new.email), lower(new.email), inv.is_admin, inv.can_add_logins,
      inv.see_rides, inv.see_drivers, inv.see_riders, inv.see_reports, inv.invited_by, true);
    delete from public.invites where email = inv.email;
  elsif not exists (select 1 from public.profiles) then
    insert into public.profiles (id, full_name, email, is_admin, see_reports)
    values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), new.email, true, true);
  elsif coalesce(current_setting('app.creating_login', true), '') = 'on' then
    insert into public.profiles (id, full_name, email)
    values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), new.email);
  else
    raise exception 'This app is by invitation only';
  end if;
  return new;
end; $$;

-- I3. SEND / LIST / CANCEL INVITES
create or replace function public.invite_login(p_email text, p_name text, p_admin boolean, p_add_logins boolean,
  p_rides boolean, p_drivers boolean, p_riders boolean, p_reports boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_add_logins() then raise exception 'You are not allowed to invite people'; end if;
  if coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email'; end if;
  if not public.flags_allowed(p_admin, false, p_rides, p_drivers, p_riders, p_reports) then
    raise exception 'You can only give access that you have yourself';
  end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then
    raise exception 'Could not invite this email. Try a different email.';
  end if;
  insert into public.invites (email, full_name, is_admin, can_add_logins, see_rides, see_drivers, see_riders, see_reports, invited_by)
  values (lower(p_email), p_name, p_admin, p_add_logins, p_rides, p_drivers, p_riders, p_reports, auth.uid())
  on conflict (email) do update set full_name = excluded.full_name, is_admin = excluded.is_admin,
    can_add_logins = excluded.can_add_logins, see_rides = excluded.see_rides, see_drivers = excluded.see_drivers,
    see_riders = excluded.see_riders, see_reports = excluded.see_reports, invited_by = excluded.invited_by, created_at = now();
end; $$;

create or replace function public.my_invites()
returns setof public.invites
language sql stable security definer set search_path = public as $$
  select i.* from public.invites i left join public.profiles b on b.id = i.invited_by
  where public.is_owner() or i.invited_by = auth.uid()
     or (public.is_admin() and not coalesce(b.is_owner, false))
  order by i.created_at desc;
$$;

create or replace function public.cancel_invite(p_email text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.invites i using public.my_invites() m where i.email = m.email and i.email = lower(p_email);
end; $$;

-- after an invited person picks their password
create or replace function public.password_is_set()
returns void
language sql security definer set search_path = public as $$
  update public.profiles set needs_password = false where id = auth.uid();
$$;

-- I4. "ADD LOGIN WITH PASSWORD" STILL WORKS
create or replace function public.admin_create_user(p_email text, p_password text, p_name text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := gen_random_uuid();
begin
  if not public.can_add_logins() then raise exception 'You are not allowed to add logins'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then
    raise exception 'Could not create this login. Try a different email.';
  end if;
  delete from public.invites where email = lower(p_email);
  perform set_config('app.creating_login', 'on', true);
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', lower(p_email),
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), now(), now(),
    '', '', '', '');
  perform set_config('app.creating_login', '', true);
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true),
    'email', now(), now(), now());
  update public.profiles set is_admin = false, see_rides = false, see_drivers = false,
    see_riders = false, see_reports = false, created_by = auth.uid() where id = uid;
  return uid;
end; $$;

revoke execute on function public.invite_login(text,text,boolean,boolean,boolean,boolean,boolean,boolean),
  public.my_invites(), public.cancel_invite(text), public.password_is_set(),
  public.admin_create_user(text,text,text) from anon, public;
grant execute on function public.invite_login(text,text,boolean,boolean,boolean,boolean,boolean,boolean),
  public.my_invites(), public.cancel_invite(text), public.password_is_set(),
  public.admin_create_user(text,text,text) to authenticated;


-- P1. Rides the head admin adds don't record who added them
create or replace function public.hide_head_admin_on_rides() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_owner() or exists (select 1 from public.profiles where id = new.created_by and is_owner) then
    new.created_by := null;
  end if;
  return new;
end; $$;
drop trigger if exists hide_head_admin_on_rides on public.rides;
create trigger hide_head_admin_on_rides before insert or update on public.rides
  for each row execute function public.hide_head_admin_on_rides();
revoke execute on function public.hide_head_admin_on_rides() from anon, public;

-- P2. Logins added by an admin (including the head admin) don't record who added them
create or replace function public.hide_admin_creator() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.created_by and (is_admin or is_owner)) then
    new.created_by := null;
  end if;
  return new;
end; $$;
drop trigger if exists hide_admin_creator on public.profiles;
create trigger hide_admin_creator before insert or update of created_by on public.profiles
  for each row execute function public.hide_admin_creator();
revoke execute on function public.hide_admin_creator() from anon, public;

-- P3. Clean up anything already saved
update public.rides set created_by = null
  where created_by in (select id from public.profiles where is_owner);
update public.profiles set created_by = null
  where created_by in (select id from public.profiles where is_admin or is_owner);


-- D1. NEW RIDE COLUMNS
alter table public.rides add column if not exists driver_instructions text;
alter table public.rides add column if not exists driver_token text;
alter table public.rides add column if not exists driver_started_at timestamptz;
alter table public.rides add column if not exists driver_finished_at timestamptz;
alter table public.rides add column if not exists driver_report text;
create unique index if not exists rides_driver_token_idx on public.rides (driver_token) where driver_token is not null;

-- D2. CHANGING THE DRIVER CLOSES THE OLD LINK
create or replace function public.close_link_on_new_driver() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.driver_id is distinct from old.driver_id then new.driver_token := null; end if;
  return new;
end; $$;
drop trigger if exists close_link_on_new_driver on public.rides;
create trigger close_link_on_new_driver before update on public.rides
  for each row execute function public.close_link_on_new_driver();

-- D3. OFFICE: get (or make) the link code for a ride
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

-- D4. DRIVER (no login): see the trip, start it, finish it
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

-- ====== UPDATE v10: ride drafts and ride numbers that are taken when New Ride opens ======
-- Run once in Supabase > SQL Editor. Safe to run again.
-- What it does:
--   * rides get an "is_draft" flag. A draft is a ride that was started but not saved yet.
--     Drafts never count in totals, reports or the rides list. They show on Home until finished or deleted.
--   * New Ride takes its ride number right away (new_draft_ride).
--   * Deleting a draft frees its number, and the next New Ride uses it again (delete_draft_ride).

alter table public.rides add column if not exists is_draft boolean not null default false;
create index if not exists rides_draft_idx on public.rides (is_draft) where is_draft;

-- ride numbers can now be given back and used again
alter table public.rides alter column ride_no set generated by default;

create table if not exists public.ride_no_free (ride_no bigint primary key);
alter table public.ride_no_free enable row level security;   -- no policies: only the functions below touch it
revoke all on public.ride_no_free from anon, authenticated;

-- open New Ride: take a freed number if there is one, otherwise the next number
create or replace function public.new_draft_ride() returns public.rides
language plpgsql security definer set search_path = public as $$
declare n bigint; r public.rides;
begin
  if not public.can_see('rides') then raise exception 'You are not allowed to add rides'; end if;
  loop
    delete from public.ride_no_free where ride_no = (select f.ride_no from public.ride_no_free f order by f.ride_no limit 1 for update skip locked)
      returning ride_no into n;
    exit when n is null or not exists (select 1 from public.rides where ride_no = n);
  end loop;
  if n is null then
    insert into public.rides (is_draft, created_by) values (true, auth.uid()) returning * into r;
  else
    insert into public.rides (ride_no, is_draft, created_by) values (n, true, auth.uid()) returning * into r;
  end if;
  return r;
end; $$;

-- delete a draft and free its number (real, saved rides are never touched here)
create or replace function public.delete_draft_ride(p_ride bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see('rides') then raise exception 'You are not allowed to delete rides'; end if;
  delete from public.rides where ride_no = p_ride and is_draft;
  if found then insert into public.ride_no_free (ride_no) values (p_ride) on conflict do nothing; end if;
end; $$;

revoke execute on function public.new_draft_ride(), public.delete_draft_ride(bigint) from public, anon;
grant execute on function public.new_draft_ride(), public.delete_draft_ride(bigint) to authenticated;

-- the monthly report leaves drafts out
create or replace view public.monthly_report with (security_invoker = true) as
select
  date_trunc('month', ride_at)::date as month,
  count(*)                            as rides,
  sum(price)                          as total_income,
  sum(driver_share)                   as paid_to_drivers,
  sum(owner_share)                    as my_income,
  sum(price) filter (where not rider_paid)          as riders_still_owe,
  sum(driver_share) filter (where not driver_settled) as drivers_not_settled
from public.rides
where not is_draft
group by 1
order by 1 desc;

-- ====== UPDATE v11 (app 1.10): client and driver email, filled in when importing from phone contacts ======
alter table public.riders add column if not exists email text;
alter table public.drivers add column if not exists email text;

-- Done. You should see "Success. No rows returned".


-- ====== UPDATE v12 (app 1.11): activity & locations, head admin only ======
-- 1. THE CALLER'S IP ADDRESS AND BROWSER, read on the server
create or replace function public.request_header(p_name text) returns text
language plpgsql stable set search_path = public as $$
declare h json;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then return null; end;
  return nullif(trim(h ->> p_name), '');
end; $$;

create or replace function public.request_ip() returns text
language sql stable set search_path = public as $$
  -- cf-connecting-ip is set by Supabase's network and can't be faked by the app.
  -- Fallback: the LAST address in x-forwarded-for (the one Supabase added; earlier ones can be faked).
  select left(coalesce(public.request_header('cf-connecting-ip'),
    nullif(trim(regexp_replace(coalesce(public.request_header('x-forwarded-for'), ''), '^.*,', '')), ''),
    public.request_header('x-real-ip')), 64);
$$;

-- 2. WHO IS SIGNED IN (one row per person per phone/computer)
create table if not exists public.activity_sessions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  user_name text,
  device text,              -- e.g. "iPhone · Safari"
  user_agent text,
  ip text,
  lat double precision,
  lng double precision,
  loc_acc real,             -- meters
  loc_at timestamptz,
  loc_status text,          -- on / denied / unavailable / asking
  signed_in_at timestamptz,
  last_seen timestamptz not null default now(),
  signed_out_at timestamptz,
  primary key (user_id, device_id)
);
create index if not exists activity_sessions_seen on public.activity_sessions (last_seen desc);

-- 3. THE LOG (who did what)
create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,             -- no link to logins on purpose: the line stays after a login is deleted
  user_name text,
  ip text,
  device text,
  user_agent text,
  lat double precision,
  lng double precision,
  loc_acc real,
  action text not null,     -- sign_in, sign_out, app_open, location_off, added, changed, deleted, password
  target text,              -- rides, drivers, riders, profiles, settings, invoices, invites
  target_id text,
  label text,               -- e.g. "#0123", "David Cohen"
  details jsonb             -- what changed: {"price": {"old": 120, "new": 140}}
);
create index if not exists activity_log_at on public.activity_log (at desc);
create index if not exists activity_log_user on public.activity_log (user_id, at desc);

-- 4. ONLY THE HEAD ADMIN CAN READ. NOBODY CAN WRITE DIRECTLY.
alter table public.activity_sessions enable row level security;
alter table public.activity_log enable row level security;
drop policy if exists "head admin reads sessions" on public.activity_sessions;
drop policy if exists "head admin reads log" on public.activity_log;
create policy "head admin reads sessions" on public.activity_sessions for select to authenticated using ((select public.is_owner()));
create policy "head admin reads log" on public.activity_log for select to authenticated using ((select public.is_owner()));
revoke all on public.activity_sessions, public.activity_log from anon, public;
revoke insert, update, delete, truncate, references, trigger on public.activity_sessions, public.activity_log from authenticated;
grant select on public.activity_sessions, public.activity_log to authenticated;

-- 5. WHO IS DOING THIS? (anon = someone using a driver link, not signed in)
create or replace function public.request_role() returns text
language plpgsql stable set search_path = public as $$
declare r text;
begin
  begin r := nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role';
  exception when others then r := null; end;
  return coalesce(r, nullif(current_setting('request.jwt.claim.role', true), ''));
end; $$;

-- (name, and for driver links the driver's name) (name, and for driver links the driver's name)
create or replace function public.activity_actor(p_row jsonb) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(full_name, email) from public.profiles where id = auth.uid()),
    case when public.request_role() = 'anon' and p_row ? 'driver_token' and p_row ->> 'driver_id' is not null
      then 'Driver link · ' || coalesce((select name from public.drivers where id::text = p_row ->> 'driver_id'), 'driver') end,
    case when public.request_header('user-agent') is not null then 'Not signed in' else 'System' end);
$$;

-- 6. THE APP CALLS THIS: when it opens, every minute while it's open, when the location
--    changes, at sign in and at sign out. The IP is taken here, on the server.
create or replace function public.activity_ping(p_device_id text, p_device text, p_event text,
  p_lat double precision default null, p_lng double precision default null, p_acc real default null,
  p_loc_status text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); nm text; ip text := public.request_ip(); ua text := left(public.request_header('user-agent'), 400);
  dev text := left(coalesce(nullif(trim(p_device), ''), 'Unknown device'), 80);
  did text := left(coalesce(nullif(trim(p_device_id), ''), 'unknown'), 64);
  has_loc boolean := p_lat between -90 and 90 and p_lng between -180 and 180;
  s public.activity_sessions;
begin
  if me is null then return; end if;
  if p_event not in ('beat', 'sign_in', 'sign_out', 'app_open', 'location') then return; end if;
  select coalesce(full_name, email) into nm from public.profiles where id = me;
  if not found then return; end if;

  insert into public.activity_sessions as a (user_id, device_id, user_name, device, user_agent, ip,
      lat, lng, loc_acc, loc_at, loc_status, signed_in_at, last_seen, signed_out_at)
  values (me, did, nm, dev, ua, ip,
      case when has_loc then p_lat end, case when has_loc then p_lng end, case when has_loc then p_acc end,
      case when has_loc then now() end, left(p_loc_status, 20),
      now(), now(), case when p_event = 'sign_out' then now() end)
  on conflict (user_id, device_id) do update set
    user_name = excluded.user_name, device = excluded.device, user_agent = excluded.user_agent,
    ip = coalesce(excluded.ip, a.ip),
    lat = coalesce(excluded.lat, a.lat), lng = coalesce(excluded.lng, a.lng),
    loc_acc = coalesce(excluded.loc_acc, a.loc_acc), loc_at = coalesce(excluded.loc_at, a.loc_at),
    loc_status = coalesce(excluded.loc_status, a.loc_status),
    signed_in_at = case when p_event in ('sign_in', 'app_open') and a.signed_out_at is not null or p_event = 'sign_in' then now() else a.signed_in_at end,
    last_seen = now(),
    signed_out_at = case when p_event = 'sign_out' then now() when p_event = 'beat' then a.signed_out_at else null end
  returning * into s;

  -- location turned off or refused: log it once each time it changes
  if p_event = 'location' and p_loc_status in ('denied', 'unavailable') and exists (
      select 1 from public.activity_log where user_id = me and action = 'location_off' and at > now() - interval '6 hours'
        and details ->> 'device_id' = did) then
    return;
  end if;
  if p_event in ('sign_in', 'sign_out', 'app_open') or (p_event = 'location' and p_loc_status in ('denied', 'unavailable')) then
    insert into public.activity_log (user_id, user_name, ip, device, user_agent, lat, lng, loc_acc, action, details)
    values (me, nm, ip, dev, ua, s.lat, s.lng, s.loc_acc,
      case p_event when 'location' then 'location_off' else p_event end,
      jsonb_build_object('device_id', did, 'location', s.loc_status));
  end if;
end; $$;
revoke execute on function public.activity_ping(text, text, text, double precision, double precision, real, text) from anon, public;
grant execute on function public.activity_ping(text, text, text, double precision, double precision, real, text) to authenticated;

-- 7. RECORD EVERY ADD / CHANGE / DELETE (runs inside the database, so nothing is missed)
create or replace function public.activity_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  -- these change all the time on their own (driver's moving dot, timestamps): not worth a log line
  noise text[] := array['updated_at', 'driver_lat', 'driver_lng', 'driver_loc_acc', 'driver_loc_at', 'owner_share', 'is_draft', 'created_by'];
  diff jsonb := '{}'; k text; act text; lbl text; s public.activity_sessions;
begin
  begin
    -- ride drafts: New Ride takes a number right away. Log the ride when it is really saved.
    if tg_table_name = 'rides' and coalesce((n ->> 'is_draft')::boolean, (o ->> 'is_draft')::boolean, false)
       and coalesce((o ->> 'is_draft')::boolean, true) then
      return null;
    end if;
    if tg_op = 'UPDATE' then
      for k in select jsonb_object_keys(n) loop
        if not (k = any(noise)) and (o -> k) is distinct from (n -> k) then
          diff := diff || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
        end if;
      end loop;
      if diff = '{}' then return null; end if;
      act := case when tg_table_name = 'rides' and (o ->> 'is_draft')::boolean then 'added' else 'changed' end;
      if act = 'added' then  -- a draft that was just saved: show the whole ride
        select jsonb_object_agg(key, value) into diff from jsonb_each(n) where not (key = any(noise)) and key <> 'driver_token' and value <> 'null';
      end if;
    else
      act := case tg_op when 'INSERT' then 'added' else 'deleted' end;
      select jsonb_object_agg(key, value) into diff from jsonb_each(r) where not (key = any(noise)) and key <> 'driver_token' and value <> 'null';
    end if;
    if diff ? 'driver_token' then diff := diff - 'driver_token' || '{"driver_link": "new link"}'; end if;
    lbl := case tg_table_name
      when 'rides' then coalesce(r ->> 'ride_code', '#' || lpad(r ->> 'ride_no', 4, '0'))
      when 'drivers' then r ->> 'name'
      when 'riders' then r ->> 'name'
      when 'profiles' then coalesce(r ->> 'full_name', r ->> 'email')
      when 'settings' then 'Prices'
      when 'invoices' then 'Invoice ' || coalesce(r ->> 'invoice_no', '')
      when 'invites' then r ->> 'email'
      else null end;
    select * into s from public.activity_sessions where user_id = auth.uid() order by last_seen desc limit 1;
    insert into public.activity_log (user_id, user_name, ip, device, user_agent, lat, lng, loc_acc, action, target, target_id, label, details)
    values (auth.uid(), public.activity_actor(r), public.request_ip(), s.device, left(public.request_header('user-agent'), 400),
      s.lat, s.lng, s.loc_acc, act, tg_table_name,
      coalesce(r ->> 'ride_no', r ->> 'id', r ->> 'email'), lbl, diff);
  exception when others then
    null;  -- the log must never stop a save
  end;
  return null;
end; $$;
revoke execute on function public.activity_audit() from anon, public;

do $$
declare t text;
begin
  foreach t in array array['rides', 'drivers', 'riders', 'profiles', 'settings', 'invoices', 'invites'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists activity_audit on public.%I', t);
      execute format('create trigger activity_audit after insert or update or delete on public.%I for each row execute function public.activity_audit()', t);
    end if;
  end loop;
end $$;

-- 8. PASSWORD CHANGES (the password itself is never saved in the log)
create or replace function public.activity_password() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.encrypted_password is distinct from old.encrypted_password then
      insert into public.activity_log (user_id, user_name, ip, user_agent, action, target, target_id, label)
      values (auth.uid(), coalesce((select coalesce(full_name, email) from public.profiles where id = auth.uid()), 'Sign-in system'),
        public.request_ip(), left(public.request_header('user-agent'), 400), 'password', 'profiles', new.id::text,
        coalesce((select full_name from public.profiles where id = new.id), new.email));
    end if;
  exception when others then null;
  end;
  return null;
end; $$;
revoke execute on function public.activity_password() from anon, public;
drop trigger if exists activity_password on auth.users;
create trigger activity_password after update of encrypted_password on auth.users
  for each row execute function public.activity_password();

-- helpers are only used inside the functions above
revoke execute on function public.request_header(text), public.request_ip(), public.request_role(), public.activity_actor(jsonb) from anon, authenticated, public;

-- Done. You should see "Success. No rows returned".
-- To check it worked: open the app on your phone, then run
--   select at, user_name, action, ip from public.activity_log order by at desc limit 5;

-- ====== UPDATE v13 (app 1.12): each driver's car type ======
-- Lets you pick a car type on each driver (Car, Midsize SUV, SUV, Large SUV, Minivan, Van)
-- and filter or search the Drivers list and the New Ride driver search by it.
-- Safe to run more than once.
alter table public.drivers add column if not exists car_type text;

-- ====== UPDATE v14 (app 1.13): flight number and flight status on airport rides ======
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

-- ====== UPDATE v15 (app 1.14): each driver's car model ======
-- Keeps the car model you pick or type on each driver (like "Chevrolet Suburban"),
-- next to the car type from update v13. Searching drivers finds them by model too.
-- Safe to run more than once.
alter table public.drivers add column if not exists car_model text;

-- Done. You should see "Success. No rows returned".

-- ====== UPDATE v16 (app 1.15): pay a driver a fixed amount per hour ======
-- Adds a third pay rule on each driver: 'hour' (a fixed $ per hour of the ride),
-- next to 'percent' and 'amount' (a fixed $ per ride).
-- It only widens the allowed values. It changes no drivers, rides or prices.
-- Safe to run more than once.
alter table public.drivers drop constraint if exists drivers_pay_type_check;
alter table public.drivers add constraint drivers_pay_type_check check (pay_type in ('percent', 'amount', 'hour'));

-- Let the app see it right away.
notify pgrst, 'reload schema';

