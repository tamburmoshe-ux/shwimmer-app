-- YL Chauffeur Service: update v14b (app 1.13): let the "flight" server function read what it needs
-- Run once in the Supabase SQL Editor, after update-v14-flight.sql. Safe to run again.
-- The server function checks that the person is a login of this app (profiles), finds the ride's
-- flight number (rides), and keeps the last flight status (ride_flights). Nobody else gets anything new.
grant usage on schema public to service_role;
grant select on public.profiles to service_role;
grant select on public.rides to service_role;
grant select, insert, update on public.ride_flights to service_role;

notify pgrst, 'reload schema';
