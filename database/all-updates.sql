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

-- Done. You should see "Success. No rows returned".
