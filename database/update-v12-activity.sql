-- =====================================================
-- UPDATE v12 (app 1.11): ACTIVITY & LOCATIONS, HEAD ADMIN ONLY
-- Safe to run once (or again). Supabase > SQL Editor > paste all > Run
-- (Needs update-head-admin.sql, which you already ran: it uses is_owner().)
--
-- * Who is signed in right now, on which device, their IP address and
--   their location (when they allowed it on their phone).
-- * A log of who did what: every add, change and delete of rides,
--   drivers, clients, logins, prices, invoices and invites, plus
--   sign in, sign out and opening the app. Each line has the time,
--   the IP address and the last known location.
-- * ONLY the head admin can read any of it. Other admins and everyone
--   else get nothing back (the database itself refuses, not just the app).
-- * Nobody can change or delete the log, including the head admin.
-- * The IP address is read by the database from the connection
--   (Cloudflare's cf-connecting-ip header), not sent by the phone,
--   so a person can't fake it from the app.
-- =====================================================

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
