/**
 * The journey: a session is a flight from the airport you chose, and now and
 * then you reach the airport where a real plane could be by now. After 1h45
 * from Bologna, that can be Charleroi.
 *
 * It is all worked out from the departure, the interval and the number of the
 * session, so the page and the server find the same airports without storing them.
 */
import LIST from "@/config/airports.json";

export type Airport = { code: string; lat: number; lon: number; country: string; city: string };
/** The journey setting of a user. */
export type JourneyPlan = { from: string; /** Minutes between two airports. */ every: number };
export type Stop = { /** Minutes of studying. */ at: number; airport: Airport };
/** The last airport reached, as friends see it. */
export type Reached = { code: string; city: string };

export const INTERVALS = [10, 15, 20, 30, 45, 60];
export const DEFAULT_INTERVAL = 15;

export const AIRPORTS: Airport[] = (LIST as [string, number, number, string, string][]).map(([code, lat, lon, country, city]) => ({ code, lat, lon, country, city }));
const BY_CODE = new Map(AIRPORTS.map((a) => [a.code, a]));
export const airport = (code: string) => BY_CODE.get(code) ?? null;

const RAD = Math.PI / 180;
/** Distance over the ground, in km. */
export function distance(a: Airport, b: Airport) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Taxi, climb and approach, in minutes, and the cruise speed in km/h. */
const GROUND_MIN = 40;
const SPEED = 780;
export const flightMinutes = (a: Airport, b: Airport) => GROUND_MIN + (distance(a, b) / SPEED) * 60;

/** How far a real flight time may be from the time of a stop, in minutes. */
const NEAR = 5;
const hash = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const known = new Map<string, Stop[]>();
/** Every airport of a session, in order. `seed`: the session, so that not every session goes to the same places. */
export function stopsOf({ from, every }: JourneyPlan, seed: number): Stop[] {
  const key = `${from}|${every}|${seed}`;
  const old = known.get(key);
  if (old) return old;
  const start = airport(from);
  const out: Stop[] = [];
  if (start && every > 0) {
    const all = AIRPORTS.filter((a) => a !== start).map((a) => ({ a, min: flightMinutes(start, a) }));
    const last = Math.max(...all.map((x) => x.min));
    const used = new Set<string>();
    for (let at = every; at <= last + NEAR; at += every) {
      const near = all.filter((x) => Math.abs(x.min - at) <= NEAR && !used.has(x.a.code));
      if (!near.length) continue;
      const pick = near[Math.floor(hash(seed, at) * near.length)].a;
      used.add(pick.code);
      out.push({ at, airport: pick });
    }
  }
  if (known.size > 300) known.clear();
  known.set(key, out);
  return out;
}

/** The last stop reached after `ms` of studying, or null before the first one. */
export function lastStop(stops: Stop[], ms: number): Stop | null {
  let hit: Stop | null = null;
  for (const s of stops) {
    if (s.at * 60_000 > ms) break;
    hit = s;
  }
  return hit;
}

export const reachedAfter = (plan: JourneyPlan, seed: number, ms: number): Reached | null => {
  const s = lastStop(stopsOf(plan, seed), ms);
  return s && { code: s.airport.code, city: s.airport.city };
};
