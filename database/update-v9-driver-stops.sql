-- YL Chauffeur Service: update v9 (the driver can add, change and remove stops on the trip link)
-- Run once in the Supabase SQL Editor, after update-v4-to-v8-ALL.sql. Safe to run twice.
-- Adds 1 function. Changes no existing rides.
--
-- The driver link sends the full list of stops (between pickup and drop-off).
-- Only works while the link is open (not finished). Pickup and drop-off can't be changed this way.

create or replace function public.driver_stops(p_token text, p_stops jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_stops is null or jsonb_typeof(p_stops) <> 'array' or jsonb_array_length(p_stops) > 20 or length(p_stops::text) > 4000 then
    raise exception 'Bad stops';
  end if;
  if exists (select 1 from jsonb_array_elements(p_stops) e where jsonb_typeof(e) <> 'string') then
    raise exception 'Bad stops';
  end if;
  update public.rides
  set stops = p_stops
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null;
  if not found then
    raise exception 'This trip link is no longer active';
  end if;
end;
$$;

revoke execute on function public.driver_stops(text, jsonb) from public;
grant execute on function public.driver_stops(text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

-- Check (read-only): the function exists.
select proname from pg_proc where proname = 'driver_stops';
