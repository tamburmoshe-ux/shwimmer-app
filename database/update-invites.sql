-- =====================================================
-- INVITE BY EMAIL
-- Safe to run once (or again). Supabase > SQL Editor > paste all > Run
-- (Run update-head-admin.sql first if you have not yet.)
--
-- * Invite someone by email from the app. They get an email link,
--   choose a password once, and they're in.
-- * Nobody can make their own account any more: only invited people,
--   or logins an admin creates, can get in.
-- =====================================================

-- 1. WAITING INVITES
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

-- 2. NEW ACCOUNTS: only the very first one, invited people, or logins an admin creates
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

-- 3. SEND / LIST / CANCEL INVITES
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

-- 4. "ADD LOGIN WITH PASSWORD" STILL WORKS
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

-- Done. You should see "Success. No rows returned".
