// YL Chauffeur Service: flight status for airport rides (app 1.13).
// Calls SerpApi from the server so the SerpApi key never reaches a phone.
//
// Setup (once): Supabase > Edge Functions > Secrets: add SERPAPI_KEY = your SerpApi key.
// Deploy this file as the function "flight" with "Verify JWT" turned OFF
// (the driver link has no login; this function checks who is asking itself).
//
// Requests (POST JSON):
//   {action: "status", flight_no, date, airport, dir, ride_no?, force?}   office (signed in)
//   {action: "status", token, airport, dir, force?}                       driver link (its token)
//   {action: "inbound", airport, dir}                                     office: flights heading to / leaving an airport now
import { createClient } from "npm:@supabase/supabase-js@2";

const KEY = Deno.env.get("SERPAPI_KEY") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const FRESH = 10 * 60e3;     // a status younger than this is reused
const FORCE_GAP = 60e3;      // the reload button refetches at most once a minute
const memo = new Map<string, { at: number; v: unknown }>();
const remember = (k: string, ms: number) => { const m = memo.get(k); return m && Date.now() - m.at < ms ? m.v : null; };

const cleanNo = (s: string) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fmtNo = (s: string) => { const m = cleanNo(s).match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/); return m ? `${m[1]} ${m[2]}` : ""; };
const nyDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

async function serp(params: Record<string, string>) {
  if (!KEY) throw new Error("SERPAPI_KEY is not set in Supabase > Edge Functions > Secrets");
  const u = new URL("https://serpapi.com/search.json");
  for (const [k, v] of Object.entries({ ...params, api_key: KEY })) u.searchParams.set(k, v);
  const r = await fetch(u);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `SerpApi ${r.status}`);
  return j;
}

// Google's "Flight details" box, via SerpApi (data from Cirium)
const side = (a: any) => a ? { id: a.id || "", city: a.city || "", terminal: a.terminal && a.terminal !== "-" ? String(a.terminal) : "", gate: a.gate && a.gate !== "-" ? String(a.gate) : "",
  time: a.time || "", time_label: a.time_label || "", sched: a.scheduled_time || "", sched_label: a.scheduled_time_label || "", status: a.status || "" } : null;
async function lookup(no: string, date: string, airport: string, dir: string) {
  const j = await serp({ engine: "google", q: `${no} flight status`, hl: "en", gl: "us", no_cache: "true" });
  const fr = j.flight_result;
  if (!fr || !Array.isArray(fr.dates) || !fr.dates.length) return { ok: false, reason: "not_found", flight_no: no, fetched_at: new Date().toISOString() };
  const day = fr.dates.find((d: any) => d.date === date) || fr.dates.find((d: any) => d.date > date) || fr.dates[fr.dates.length - 1];
  // a flight with a stop: take the leg that lands at (or leaves from) our airport
  const legs = Array.isArray(day.flights) && day.flights.length ? day.flights : [day];
  const leg = legs.find((l: any) => (dir === "dep" ? l.departure_airport?.id : l.arrival_airport?.id) === airport) || (dir === "dep" ? legs[0] : legs[legs.length - 1]);
  const md = day.metadata || {};
  return {
    ok: true, flight_no: fmtNo(fr.flight_designator || no) || no, airline: fr.airline || "", title: fr.title || "", date: day.date, other_date: day.date !== date,
    code: md.status || "", status: leg.status || day.status || "", delay_dep: md.departure_delay ?? null, delay_arr: md.arrival_delay ?? null,
    dep: side(leg.departure_airport), arr: side(leg.arrival_airport), duration: leg.duration ?? day.duration ?? null,
    updated_at: day.updated_at || "", updated_label: day.updated_label || "", source: day.source || "", airport, dir, fetched_at: new Date().toISOString(),
  };
}

// Flightradar24 via SerpApi: flights in the air now heading to (or leaving) an airport, for suggestions
async function inbound(airport: string, dir: string) {
  const k = `in:${dir}:${airport}`, hit = remember(k, 5 * 60e3); if (hit) return hit;
  const j = await serp({ engine: "flightradar24", [dir === "dep" ? "departure_id" : "arrival_id"]: airport });
  const list = (j.flights || []).filter((f: any) => f.flight_number).slice(0, 600).map((f: any) => ({
    no: fmtNo(f.flight_number) || f.flight_number, from: f.departure_airport?.id || "", to: f.arrival_airport?.id || "", on_ground: !!f.on_ground, alt: f.altitude ?? null,
  }));
  const v = { ok: true, airport, dir, flights: list, fetched_at: new Date().toISOString() };
  memo.set(k, { at: Date.now(), v }); return v;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const airport = String(b.airport || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
    const dir = b.dir === "dep" ? "dep" : "arr";
    let ride: any = null;

    if (b.token) {
      // the driver link: only its own ride's flight
      if (String(b.token).length < 40) return out({ error: "This trip link is no longer active" }, 403);
      const r = await db.from("rides").select("ride_no, ride_at, flight_no, ride_flights(data)").eq("driver_token", b.token).is("driver_finished_at", null).maybeSingle();
      if (!r.data) return out({ error: "This trip link is no longer active" }, 403);
      ride = r.data;
    } else {
      // the office: a signed-in login of this app
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const u = jwt ? await db.auth.getUser(jwt) : null;
      if (!u || u.error || !u.data.user) return out({ error: "Please sign in again" }, 401);
      const p = await db.from("profiles").select("id").eq("id", u.data.user.id).maybeSingle();
      if (!p.data) return out({ error: "Not allowed" }, 403);
      if (b.action === "inbound") return out(airport ? await inbound(airport, dir) : { ok: true, flights: [] });
      if (b.ride_no) { const r = await db.from("rides").select("ride_no, ride_at, flight_no, ride_flights(data)").eq("ride_no", b.ride_no).maybeSingle(); ride = r.data; }
    }
    if (b.action !== "status") return out({ error: "Unknown action" }, 400);

    const no = fmtNo(b.token ? ride.flight_no : (b.flight_no || ride?.flight_no));
    if (!no) return out({ ok: false, reason: "no_flight" });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : ride?.ride_at ? nyDate(ride.ride_at) : nyDate(new Date().toISOString());
    // reuse a recent answer: saved on the ride, or kept in memory for a moment
    const last = ride?.ride_flights?.data ?? (Array.isArray(ride?.ride_flights) ? ride.ride_flights[0]?.data : null);
    const saved = last && last.asked === no && last.date_asked === date ? last : null;
    const age = saved ? Date.now() - Date.parse(saved.fetched_at) : Infinity;
    if (saved && age < (b.force ? FORCE_GAP : FRESH)) return out({ ...saved, cached: true });
    const mk = `st:${no}:${date}:${airport}:${dir}`, m = remember(mk, b.force ? FORCE_GAP : FRESH);
    if (m && !ride) return out({ ...(m as object), cached: true });

    const v = { ...(await lookup(no, date, airport, dir)), date_asked: date, asked: no };
    memo.set(mk, { at: Date.now(), v });
    if (ride && cleanNo(ride.flight_no || "") === cleanNo(no)) await db.from("ride_flights").upsert({ ride_no: ride.ride_no, data: v, updated_at: new Date().toISOString() });
    return out(v);
  } catch (e) {
    return out({ error: (e as Error).message || String(e) }, 500);
  }
});
