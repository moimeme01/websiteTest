/**
 * The flight from your gate to a friend's gate, as one continuous path.
 *
 * Every airport of the world view lies on one big plane, in island units. The
 * path goes: push-back → taxi → runway → take-off → cruise, with real turns →
 * landing → taxi → the stand next to your friend's plane. On the ground it
 * follows the yellow lines of the island (see lib/taxiways.ts). It is then sampled once with smooth speeds, so the drawing code only
 * has to ask "where is the plane at second t". Pure code, no drawing.
 */
import type { P2 } from "./iso";

export type FlightPose = { x: number; y: number; lift: number; heading: number; phase: Phase; /** Nose up, and right wing down, in radians. */ pitch?: number; bank?: number };
export type Phase = "push" | "taxi" | "roll" | "air" | "landed" | "arrive";
export type Flight = { duration: number; at: (t: number) => FlightPose; times: Record<Phase, number> };

type Pt = { x: number; y: number; lift: number; v: number; phase: Phase };

const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function resample(path: P2[], step: number): P2[] {
  const out: P2[] = [path[0]];
  let need = step;
  for (let i = 1; i < path.length; i++) {
    let a = path[i - 1];
    const b = path[i];
    let d = dist(a, b);
    while (d >= need && d > 0) {
      a = [a[0] + ((b[0] - a[0]) * need) / d, a[1] + ((b[1] - a[1]) * need) / d];
      out.push(a);
      d = dist(a, b);
      need = step;
    }
    need -= d;
  }
  out.push(path[path.length - 1]);
  return out;
}

/** The end of a trip, in world units: touch-down (rolling towards -x), the runway up to the exit, the taxi route to the gate. */
export type ZoneEnd = { touch: P2; roll: P2[]; taxi: P2[] };
/** The start of a trip: pushed back to the big line, the taxi route, the runway (towards -x), and where the nose points at the gate. */
export type ZoneStart = { push: P2[]; taxi: P2[]; roll: P2[]; heading: number };

/** Height `d` units after the wheels leave the ground, or before they touch it: a soft start, then a steady slope up to `top`. */
export function climbAt(d: number, top: number) {
  const SLOPE = 0.3;
  const SOFT = 16;
  if (d <= 0) return 0;
  const h = d < SOFT ? (SLOPE * d * d) / (2 * SOFT) : SLOPE * (d - SOFT / 2);
  return top * Math.tanh(h / top);
}
/** On the runway before the wheels leave the ground: the plane is in the air well before the end. */
const UNSTICK = 52;

/** In the air: radius of the turns, and the straight parts after take-off and before landing. */
const TURN_R = 62;
const CLIMB = 30;
const FINAL = 45;

/**
 * The shortest way from one point and direction to another with turns of radius
 * `r` (turn, straight, turn). A plane can only fly forwards: when the landing
 * runway lies behind it, it goes around instead of flying backwards.
 */
export const turnsBetween = (a: P2, ha: number, b: P2, hb: number, r: number): P2[] => shortest(a, ha, b, hb, r).pts();
/** The same, with its length. The points are only worked out when asked for. */
export function shortest(a: P2, ha: number, b: P2, hb: number, r: number): { len: number; pts: () => P2[] } {
  const full = Math.PI * 2;
  const mod = (x: number) => ((x % full) + full) % full;
  let best: { len: number; pts: () => P2[] } | null = null;
  for (const s of [1, -1])
    for (const e of [1, -1]) {
      // Middles of the first and last circle. s, e: 1 turns one way, -1 the other.
      const c: P2 = [a[0] - Math.sin(ha) * r * s, a[1] + Math.cos(ha) * r * s];
      const d: P2 = [b[0] - Math.sin(hb) * r * e, b[1] + Math.cos(hb) * r * e];
      const gap = dist(c, d);
      const dirCD = Math.atan2(d[1] - c[1], d[0] - c[0]);
      let h: number;
      if (s === e) h = gap < 1e-6 ? ha : dirCD;
      else {
        if (gap < 2 * r) continue;
        h = dirCD + s * Math.asin((2 * r) / gap);
      }
      const t1 = mod(s * (h - ha));
      const t2 = mod(e * (hb - h));
      // Rounding must not add a full circle.
      const [q1, q2] = [t1, t2].map((q) => (q > full - 1e-6 ? 0 : q));
      const straight = s === e ? gap : Math.sqrt(Math.max(0, gap * gap - 4 * r * r));
      const len = (q1 + q2) * r + straight;
      if (best && len >= best.len) continue;
      const bow = (m: P2, from: number, by: number, w: number): P2[] => {
        const n = Math.max(1, Math.ceil((by * r) / 1.5));
        return Array.from({ length: n + 1 }, (_, i) => {
          const at = from + (w * by * i) / n;
          return [m[0] + Math.sin(at) * r * w, m[1] - Math.cos(at) * r * w] as P2;
        });
      };
      best = { len, pts: () => [...bow(c, ha, q1, s), ...bow(d, h, q2, e)] };
    }
  return best!;
}

/** Faster on a long way: nobody wants to wait a minute for the runway. */
const taxiSpeed = (way: P2[]) => Math.max(34, Math.min(95, way.reduce((a, p, i) => a + (i ? dist(p, way[i - 1]) : 0), 0) / 6));

/** Plan the whole trip, from one gate to the other. */
export function planFlight(from: ZoneStart, to: ZoneEnd): Flight {
  const pts: Pt[] = [];
  const add = (list: P2[], phase: Phase, v: number, lift: (i: number) => number = () => 0) => {
    const p = resample(list, 1).slice(pts.length ? 1 : 0);
    p.forEach(([x, y], i) => pts.push({ x, y, lift: lift(i + 1), v, phase }));
  };
  // Pushed back from the gate, tail first, then to the runway.
  add(from.push, "push", 14);
  add(from.taxi, "taxi", taxiSpeed(from.taxi));

  // In the air, from one runway to the other. Take-off and landing both go towards -x.
  // Straight out and straight in, with turns wide enough for a plane in between.
  const off = from.roll[from.roll.length - 1];
  const out: P2 = [off[0] - CLIMB, off[1]];
  const final: P2 = [to.touch[0] + FINAL, to.touch[1]];
  const air = resample([off, ...turnsBetween(out, Math.PI, final, Math.PI, TURN_R), to.touch], 1);
  const far = air.length - 1;
  const cruise = Math.max(80, Math.min(135, far / 5));
  const height = Math.min(46, 22 + far * 0.05);
  const run = dist(from.roll[0], off);
  add(from.roll, "roll", 95, (i) => climbAt(i - UNSTICK, height));
  air.slice(1).forEach(([x, y], i) => {
    const e = i + 1;
    pts.push({ x, y, lift: (climbAt(run - UNSTICK + e, height) * climbAt(far - e, height)) / height, v: e < far * 0.9 ? cruise : 85, phase: "air" });
  });

  // Landing roll, then taxi to the stand.
  add(to.roll, "landed", 60);
  add(to.taxi, "arrive", taxiSpeed(to.taxi));
  return drive(pts, from.heading);
}

/** The trip along these points as a film: speeds, headings, and the time of each part. */
function drive(pts: Pt[], heading0: number, v0 = 0.5, v1 = 6): Flight {
  /* Speeds: never above the limit of each part, with gentle acceleration and braking. */
  const n = pts.length;
  const ds = pts.map((p, i) => (i ? Math.max(0.02, Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)) : 0));
  const v = pts.map((p) => p.v);
  const accel = (p: Phase) => (p === "roll" ? 75 : p === "air" ? 60 : p === "push" ? 12 : 42);
  // Slow in the bends on the ground.
  for (let i = 5; i < n - 5; i++) {
    if (pts[i].phase !== "taxi" && pts[i].phase !== "arrive") continue;
    const [a, b, c] = [pts[i - 5], pts[i], pts[i + 5]];
    const turn = Math.abs(wrap(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x)));
    if (turn > 0.02) v[i] = Math.min(v[i], Math.max(20, Math.sqrt((110 * 5) / turn)));
  }
  v[0] = v0;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * accel(pts[i].phase) * ds[i]));
  v[n - 1] = v1;
  for (let i = n - 2; i >= 0; i--) {
    // Push-back ends at a stop: the plane then goes the other way.
    if (pts[i].phase === "push" && pts[i + 1].phase !== "push") v[i] = Math.min(v[i], 2);
    v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * (pts[i].phase === "landed" ? 55 : 34) * ds[i + 1]));
  }
  // Start of the taxi: speed up again from the stop.
  for (let i = 1; i < n; i++) v[i] = Math.max(1.5, Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * accel(pts[i].phase) * ds[i])));
  const time = [0];
  for (let i = 1; i < n; i++) time.push(time[i - 1] + ds[i] / ((v[i] + v[i - 1]) / 2));

  /* Headings: along the path, turning no faster than a plane would. */
  const STEP = 1 / 60;
  const frames: FlightPose[] = [];
  const times = { push: 0, taxi: 0, roll: 0, air: 0, landed: 0, arrive: 0 } as Record<Phase, number>;
  for (const ph of Object.keys(times) as Phase[]) times[ph] = time[pts.findIndex((p) => p.phase === ph)] ?? 0;
  const end = time[n - 1];
  let heading = heading0;
  let i = 0;
  for (let t = 0; t <= end; t += STEP) {
    while (i < n - 2 && time[i + 1] < t) i++;
    const q = Math.max(0, Math.min(1, (t - time[i]) / (time[i + 1] - time[i] || 1)));
    const a = pts[i];
    const b = pts[i + 1];
    const pose = { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, lift: a.lift + (b.lift - a.lift) * q, phase: b.phase };
    if (b.phase === "push") {
      // Tail first: the nose points where it comes from.
      const p1 = pts[Math.min(n - 1, i + 1)];
      if (dist([a.x, a.y], [p1.x, p1.y]) > 0.3) heading = wrap(heading + wrap(Math.atan2(a.y - p1.y, a.x - p1.x) - heading) * 0.16);
    } else {
      const k0 = pts[Math.max(0, i - 2)].phase === "push" ? i : Math.max(0, i - 2);
      const p0 = pts[k0];
      const p1 = pts[Math.min(n - 1, i + (b.phase === "air" ? 8 : 4))];
      const want = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const max = (b.phase === "air" ? 3.2 : 3) * STEP;
      heading = wrap(heading + Math.max(-max, Math.min(max, wrap(want - heading) * 0.16)));
    }
    frames.push({ ...pose, heading });
  }
  /* The plane tilts: nose up to climb, a little nose up again just before it lands, and into its turns. */
  let pitch = 0;
  let bank = 0;
  frames.forEach((f, j) => {
    const a = frames[Math.max(0, j - 6)];
    const b = frames[Math.min(frames.length - 1, j + 22)];
    const slope = Math.atan2(b.lift - a.lift, Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)));
    const down = slope < -0.01;
    const goal = down ? (f.lift < 7 ? 0.1 : slope * 0.35) : slope * 0.8;
    const flies = f.lift > 0.02 || (f.phase === "roll" && b.lift > 0);
    pitch += ((flies ? goal : 0) - pitch) * (flies ? 0.055 : 0.035);
    const c = frames[Math.min(frames.length - 1, j + 12)];
    const turn = wrap(c.heading - f.heading) / (Math.min(12, frames.length - 1 - j) * STEP || 1);
    bank += ((f.lift > 3 ? Math.max(-0.42, Math.min(0.42, turn * 0.34)) * Math.min(1, f.lift / 14) : 0) - bank) * 0.05;
    f.pitch = pitch;
    f.bank = bank;
  });
  const at = (t: number): FlightPose => {
    const j = Math.max(0, Math.min(frames.length - 1, t / STEP));
    const [a, b] = [frames[Math.floor(j)], frames[Math.ceil(j)]];
    const q = j - Math.floor(j);
    if (!q) return a;
    const mid = (u: number, v: number) => u + (v - u) * q;
    return { x: mid(a.x, b.x), y: mid(a.y, b.y), lift: mid(a.lift, b.lift), heading: wrap(a.heading + wrap(b.heading - a.heading) * q), phase: b.phase, pitch: mid(a.pitch!, b.pitch!), bank: mid(a.bank!, b.bank!) };
  };
  return { duration: end, times, at };
}

/**
 * One plane that comes to the friends' zone or leaves it, seen from there. The
 * part in the air is short: only what fits in the picture.
 */
export function planZoneMove(way: { arrive: ZoneEnd } | { leave: ZoneStart }): Flight {
  const pts: Pt[] = [];
  const add = (list: P2[], phase: Phase, v: number, lift: (e: number) => number = () => 0) => {
    const p = resample(list, 1).slice(pts.length ? 1 : 0);
    p.forEach(([x, y], i) => pts.push({ x, y, lift: lift((i + 1) / p.length), v, phase }));
  };
  const AIR = 190;
  if ("arrive" in way) {
    const { touch, roll, taxi } = way.arrive;
    add([[touch[0] + AIR, touch[1]], touch], "air", 85, (e) => climbAt((1 - e) * AIR, 38));
    add(roll, "landed", 60);
    add(taxi, "arrive", 34);
    return drive(pts, Math.PI, 85);
  }
  const { push, taxi, roll, heading } = way.leave;
  const end = roll[roll.length - 1];
  const run = dist(roll[0], end);
  add(push, "push", 9);
  add(taxi, "taxi", 34);
  add(roll, "roll", 95, (e) => climbAt(e * run - UNSTICK, 42));
  add([end, [end[0] - AIR, end[1]]], "air", 95, (e) => climbAt(run - UNSTICK + e * AIR, 42));
  return drive(pts, heading, 0.5, 95);
}

/* ---------- The queue in the sky ---------- */

/** The circle where planes wait until the runway is free, flown towards bigger angles. */
export type Hold = { x: number; y: number; r: number };
/** Heights between two waiting planes, and of the lowest one. */
export const HOLD_LIFT = 26;
export const HOLD_STEP = 9;
/** Units per second on the circle. */
export const HOLD_V = 62;

export const holdPose = (h: Hold, angle: number, lift: number): FlightPose => ({ x: h.x + Math.cos(angle) * h.r, y: h.y + Math.sin(angle) * h.r, lift, heading: wrap(angle + Math.PI / 2), phase: "air" });

/** From anywhere in the air onto the circle. `angle`: where on the circle the flight ends. */
export function planToHold(from: FlightPose, h: Hold, lift: number, v = 85): { flight: Flight; angle: number } {
  let best: { pts: P2[]; angle: number; len: number } | null = null;
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const p = holdPose(h, angle, lift);
    const pts = resample(turnsBetween([from.x, from.y], from.heading, [p.x, p.y], p.heading, h.r), 1);
    // The shortest way, but long enough to change height gently.
    const len = pts.length + Math.max(0, Math.abs(lift - from.lift) * 2.5 - pts.length) * 4;
    if (!best || len < best.len) best = { pts, angle, len };
  }
  const n = best!.pts.length;
  const pts = best!.pts.map(([x, y], i): Pt => ({ x, y, lift: from.lift + (lift - from.lift) * smooth(n < 2 ? 1 : i / (n - 1)), v, phase: "air" }));
  return { flight: drive(pts, from.heading, v, HOLD_V), angle: best!.angle };
}

/** Cleared to land: off the circle, onto the final approach, down, and to the gate. */
export function planFromHold(from: FlightPose, end: ZoneEnd, r: number, v0 = HOLD_V): Flight {
  const final: P2 = [end.touch[0] + r * (FINAL / TURN_R) * 1.4, end.touch[1]];
  const air = resample([...turnsBetween([from.x, from.y], from.heading, final, Math.PI, r), end.touch], 1);
  const far = air.length - 1;
  const pts: Pt[] = air.map(([x, y], i) => ({ x, y, lift: (from.lift * climbAt(far - i, from.lift)) / climbAt(far, from.lift), v: 95, phase: "air" }));
  for (const [x, y] of resample(end.roll, 1).slice(1)) pts.push({ x, y, lift: 0, v: 60, phase: "landed" });
  for (const [x, y] of resample(end.taxi, 1).slice(1)) pts.push({ x, y, lift: 0, v: 34, phase: "arrive" });
  return drive(pts, from.heading, v0);
}
