/** What the friends map and the zone's own page share to draw the friends' zone. */
import { liveryFor } from "@/config/airlines";
import type { ZoneMember } from "./friends-zone";
import { colorAt } from "./people-colors";
import { getModel, hash, shade, type RGB } from "./iso";
import type { PlaneModel } from "@/config/plane-models";
import { zoneDeparture, zoneGround, zonePlan, zoneThings, type ZoneGuest, type ZoneKind, type ZonePlan } from "./zone";
import type { FlightPose, ZoneEnd, ZoneStart } from "./flight";
import { planeSprite, zoneArrival } from "./zone";

/** Pixels per zone unit of the pictures: up close, and on the map. */
export const ZONE_K = 8;
export const ZONE_MAP_K = 4.5;

const HAIR: RGB[] = [[70, 46, 34], [44, 34, 34], [186, 120, 60], [222, 184, 104], [120, 70, 44]];

/** Someone at their gate. `served`, `walk`: how far the crew and the person are (0–1). */
export function guestOf(p: Pick<ZoneMember, "username" | "plane">, gate: number, served = 1, here = true, walk = 1, down = true): ZoneGuest {
  const model = getModel(p.plane.model, 1);
  const h = hash(p.username);
  return { gate, model, livery: liveryFor(p.plane.seed, model, p.plane.paint), served, here, color: colorAt(gate), down, shirt: shade(colorAt(gate), 0.84), hair: HAIR[(h >> 4) % HAIR.length], walk };
}

/** The whole zone in one still picture. */
export function zonePicture(gates: number, kind: ZoneKind, k: number, guests: ZoneGuest[]) {
  const z = zonePlan(gates);
  const { canvas, ox, oy } = zoneGround(z, kind, k);
  const c = canvas.getContext("2d")!;
  for (const o of zoneThings(z, kind, k, () => guests)(0)) {
    const s = o.sprite(0);
    c.drawImage(s.canvas, Math.round(ox + (o.x - o.y) * k - s.cx), Math.round(oy + ((o.x + o.y) / 2) * k - s.cy));
  }
  return { canvas, ox, oy, z };
}

const STEP = Math.PI / 90;
/** Planes that move, drawn once per direction. `k`: pixels per plane unit. */
export function movingPlanes(k: number, night: boolean) {
  const cache = new Map<string, ReturnType<typeof planeSprite>>();
  return (p: Pick<ZoneMember, "username" | "plane">, heading: number) => {
    const m = getModel(p.plane.model, 1);
    const step = ((Math.round(heading / STEP) % 180) + 180) % 180;
    const key = `${p.username}|${m.id}|${p.plane.seed}|${step}`;
    let hit = cache.get(key);
    if (!hit) {
      if (cache.size > 700) cache.clear();
      hit = planeSprite(m, liveryFor(p.plane.seed, m, p.plane.paint), step * STEP, k, night);
      cache.set(key, hit);
    }
    return { ...hit, m };
  };
}

type P2 = [number, number];
/** The routes of the zone in the units of the map: `at` is its middle, `f` its scale. */
export function zoneEnd(z: ZonePlan, gate: number, length: number, at: P2 = [0, 0], f = 1): ZoneEnd {
  const w = ([x, y]: P2): P2 => [at[0] + x * f, at[1] + y * f];
  const a = zoneArrival(z, gate, length);
  return { touch: w(a.touch), roll: a.roll.map(w), taxi: a.taxi.map(w) };
}
export function zoneStart(z: ZonePlan, gate: number, length: number, at: P2 = [0, 0], f = 1): ZoneStart {
  const w = ([x, y]: P2): P2 => [at[0] + x * f, at[1] + y * f];
  const d = zoneDeparture(z, gate, length);
  return { push: d.push.map(w), taxi: d.taxi.map(w), roll: d.roll.map(w), heading: z.angles[gate] + Math.PI };
}

/**
 * The lights of a plane at night. `at(a, b, h)`: the pixel of a point `a`
 * ahead of its middle, `b` to its right, `h` high (plane units). `px`: pixels per
 * plane unit. `beam`: strength of the landing light (0–1).
 */
export function nightLights(c: CanvasRenderingContext2D, m: PlaneModel, at: (a: number, b: number, h: number) => P2, px: number, t: number) {
  const L = m.length;
  const back = L / 2 - (L * m.wing.pos + m.wing.sweep * m.wing.span) - 0.6;
  const dot = (a: number, b: number, h: number, col: string, r: number) => {
    const [x, y] = at(a, b, h);
    const R = r * px;
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, `rgba(${col},.85)`);
    g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g;
    c.fillRect(x - R, y - R, R * 2, R * 2);
    const d = Math.max(2, px * 0.45);
    c.fillStyle = `rgb(${col})`;
    c.fillRect(x - d / 2, y - d / 2, d, d);
  };
  dot(back, -m.wing.span, 1.4, "255,70,60", 1.3);
  dot(back, m.wing.span, 1.4, "80,240,130", 1.3);
  if (t % 1.1 < 0.12) dot(-L / 2 + 1, 0, 5, "255,255,255", 3.1);
}
export function landingLight(c: CanvasRenderingContext2D, m: PlaneModel, at: (a: number, b: number, h: number) => P2, beam: number) {
  if (beam <= 0) return;
  const L = m.length;
  const g = c.createLinearGradient(...at(L / 2, 0, 0), ...at(L / 2 + 11, 0, 0));
  g.addColorStop(0, `rgba(255,244,200,${0.34 * beam})`);
  g.addColorStop(1, "rgba(255,244,200,0)");
  c.fillStyle = g;
  c.beginPath();
  for (const [a, b] of [[L / 2, -0.4], [L / 2 + 11, -3.4], [L / 2 + 11, 3.4], [L / 2, 0.4]]) c.lineTo(...at(a, b, 0));
  c.fill();
}
/** Off high in the air, and at the gate. */
export const beamOf = (p: FlightPose, left: number) => (p.phase === "push" ? 0 : Math.max(0, 1 - p.lift / 14) * Math.min(1, left / 2.5));
