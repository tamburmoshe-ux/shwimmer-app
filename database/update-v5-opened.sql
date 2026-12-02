-- YL Chauffeur Service: update v5 (show a ride as live as soon as the driver opens the link)
-- Run once in the Supabase SQL Editor, after update-v4-live.sql. Safe to run twice.
-- Adds 1 column to rides and 1 function the driver link calls. Changes no existing data.

alter table public.rides add column if not exists driver_opened_at timestamptz;

-- The driver link calls this once the driver confirms it's them. Keeps the first time only.
create or replace function public.driver_opened(p_token text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare t timestamptz;
begin
  update public.rides
  set driver_opened_at = coalesce(driver_opened_at, now())
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null
  returning driver_opened_at into t;
  return t;
end;
$$;

revoke execute on function public.driver_opened(text) from public;
grant execute on function public.driver_opened(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- Check (read-only): open driver links, when they were opened and started.
select ride_no, driver_opened_at, driver_started_at, driver_loc_at
from public.rides where driver_finished_at is null and driver_token is not null order by ride_no desc;
