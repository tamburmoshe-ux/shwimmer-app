-- =====================================================
-- KEEP THE HEAD ADMIN FULLY HIDDEN
-- Safe to run once (or again). Supabase > SQL Editor > paste all > Run
-- (Run after update-head-admin.sql and update-invites.sql.)
-- Removes the head admin's hidden ID from rides and logins it added,
-- so nobody can even spot a trace of the account.
-- =====================================================

-- 1. Rides the head admin adds don't record who added them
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

-- 2. Logins added by an admin (including the head admin) don't record who added them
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

-- 3. Clean up anything already saved
update public.rides set created_by = null
  where created_by in (select id from public.profiles where is_owner);
update public.profiles set created_by = null
  where created_by in (select id from public.profiles where is_admin or is_owner);

-- Done. You should see "Success. No rows returned".
