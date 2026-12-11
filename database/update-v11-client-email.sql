
-- ====== UPDATE v11 (app 1.10): client and driver email, filled in when importing from phone contacts ======
alter table public.riders add column if not exists email text;
alter table public.drivers add column if not exists email text;
