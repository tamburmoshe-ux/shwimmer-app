
-- ====== UPDATE v11 (app 1.10): client email, filled in when importing from phone contacts ======
alter table public.riders add column if not exists email text;
