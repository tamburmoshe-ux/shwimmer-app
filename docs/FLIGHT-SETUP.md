# Flight status (app 1.13): one-time setup

The flight card gets its data from SerpApi. The SerpApi key stays on the Supabase server, never in the app.
Three steps, all in the Supabase dashboard of the app's project.

## 1. Database
SQL Editor → paste `database/update-v14-flight.sql` → Run.
It adds the ride's flight number and a small table for the last flight status. Safe to run twice.

## 2. The SerpApi key
Edge Functions → Secrets → Add new secret
- Name: `SERPAPI_KEY`
- Value: your SerpApi key

## 3. The `flight` function
Edge Functions → Deploy a new function → Via Editor
- Function name: `flight`
- Replace the sample code with everything in `supabase/functions/flight/index.ts` → Deploy
- Then open the function's Details / Settings and turn **Verify JWT** (Enforce JWT verification) **off**.
  The driver link has no login, so the function checks by itself who is asking:
  a signed-in office login, or a driver link that is still open (and then only that ride's flight).

With the Supabase CLI instead: `supabase secrets set SERPAPI_KEY=...` and `supabase functions deploy flight --no-verify-jwt`.

## What uses SerpApi searches
- Checking a flight's status: 1 search. A card checks again at most every 10 minutes while it is open,
  and the reload button checks at most once a minute. Everyone looking at the same ride shares the same check.
- Suggestions in New Ride (flights in the air heading to that airport): 1 search the first time the flight
  field is used for that airport. SerpApi keeps it for an hour, and repeats within that hour are free.
- Picking or typing a flight number in New Ride checks it once, to show where it comes from and when it lands.

## Notes
- Suggestions only know flights that are already in the air (Flightradar24). For a flight that hasn't
  taken off yet, type the number; airline names and codes are suggested after 1-2 letters.
- Times are the airports' local times. For a pickup at a New York airport, the landing time is New York time.
