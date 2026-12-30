/**
 * Is the sun up where the user is? The place comes from the time zone of the
 * browser (its main city), so nobody has to share a location. In a big time
 * zone the real sunset can differ by some minutes.
 */
import { ZONE_CITIES } from "@/config/time-zones";

const RAD = Math.PI / 180;
/** Middle of the sun when its top edge touches the horizon, with the bend of the air. */
const HORIZON = -0.833;

/** Latitude and longitude of a time zone, or null when it is not in the list. */
export function placeOf(zone: string): [number, number] | null {
  const i = zone.indexOf("/");
  const hit = i > 0 && ZONE_CITIES[zone.slice(0, i)]?.split(",").find((c) => c.startsWith(`${zone.slice(i + 1)} `));
  if (!hit) return null;
  const [, lat, lon] = hit.split(" ");
  return [Number(lat), Number(lon)];
}

/** Height of the sun above the horizon, in degrees (the short formula of the Astronomical Almanac). */
export function sunHeight(at: number, [lat, lon]: [number, number]) {
  const d = at / 86_400_000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const hour = (280.46061837 + 360.98564736629 * d + lon) * RAD - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hour)) / RAD;
}

/** The place of this browser. Without a known zone: its clock gives the longitude. */
export function herePlace(now = new Date()): [number, number] {
  let zone = "";
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    /* very old browser */
  }
  return placeOf(zone) ?? [45, -now.getTimezoneOffset() / 4];
}

/** From sunset to sunrise. */
export const isNight = (at = Date.now(), place = herePlace(new Date(at))) => sunHeight(at, place) < HORIZON;

/** The next sunset or sunrise after `at`, to the minute (null: none within a day, near the poles). */
export function nextSunChange(at = Date.now(), place = herePlace(new Date(at))): number | null {
  const now = isNight(at, place);
  for (let t = at; t < at + 86_400_000; t += 600_000)
    if (isNight(t + 600_000, place) !== now) {
      let [a, b] = [t, t + 600_000];
      while (b - a > 20_000) {
        const m = (a + b) / 2;
        if (isNight(m, place) === now) a = m;
        else b = m;
      }
      return b;
    }
  return null;
}
