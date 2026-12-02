-- YL Chauffeur Service: update v7 (money the driver paid for the client is added on top of the price)
-- Run once in the Supabase SQL Editor, after update-v6-status.sql. Safe to run twice.
-- Only replaces the function the driver link calls on Finish Trip. Changes no existing rides.
--
-- Before: the driver's outlay was taken out of the price, so you kept less.
-- Now: the outlay is added to the price the client pays, the driver gets all of it back,
-- and nobody takes a percent of it.

drop function if exists public.driver_finish_log(text, text, int, numeric, numeric);
create function public.driver_finish_log(p_token text, p_report text, p_wait int, p_tolls numeric, p_paid numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.rides
  set driver_finished_at = now(),
      driver_report = nullif(left(trim(coalesce(p_report, '')), 2000), ''),
      driver_wait_minutes = case when p_wait between 0 and 10000 then p_wait end,
      driver_tolls = case when p_tolls between 0 and 100000 then round(p_tolls, 2) end,
      driver_paid_out = case when p_paid between 0 and 100000 then round(p_paid, 2) end,
      -- add only what is new on top of the price, then record it as the driver's outlay
      price = price + case when p_paid > 0 and p_paid <= 100000
                           then greatest(0, round(p_paid, 2) - coalesce(driver_expenses, 0)) else 0 end,
      driver_expenses = case when p_paid > 0 and p_paid <= 100000
                             then greatest(coalesce(driver_expenses, 0), round(p_paid, 2)) else driver_expenses end,
      driver_token = null
  where length(coalesce(p_token, '')) >= 40
    and driver_token = p_token
    and driver_finished_at is null;
  if not found then
    raise exception 'This trip link is no longer active';
  end if;
end;
$$;

revoke execute on function public.driver_finish_log(text, text, int, numeric, numeric) from public;
grant execute on function public.driver_finish_log(text, text, int, numeric, numeric) to anon, authenticated;

notify pgrst, 'reload schema';
