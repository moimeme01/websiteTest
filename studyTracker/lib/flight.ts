/**
 * The flight from your gate to a friend's gate, as one continuous path.
 *
 * Every airport of the world view lies on one big plane, in island units. The
 * path goes: push-back → taxi (around the buildings) → runway → take-off →
 * cruise, with real turns → landing → taxi → in front of the stand next to your friend's
 * plane. It is then sampled once with smooth speeds, so the drawing code only
 * has to ask "where is the plane at second t". Pure code, no drawing.
 */
import type { IslandGeo, P2 } from "./iso";

/** An island placed in the world: `x`, `y` is the offset of its units. */
export type PlacedGeo = { geo: IslandGeo; x: number; y: number };
export type FlightPose = { x: number; y: number; lift: number; heading: number; phase: Phase };
export type Phase = "push" | "taxi" | "roll" | "air" | "landed" | "arrive";
export type Flight = { duration: number; at: (t: number) => FlightPose; times: Record<Phase, number> };

type Pt = { x: number; y: number; lift: number; v: number; phase: Phase };

const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const segDist = (p: P2, a: P2, b: P2) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
};
const inside = (g: IslandGeo, p: P2): P2 => [Math.max(g.tarmac.x0 + 5, Math.min(g.tarmac.x1 - 5, p[0])), Math.max(g.tarmac.y0 + 5, Math.min(g.tarmac.y1 - 5, p[1]))];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

type ParkedPlane = { nose: P2; tail: P2; root: P2; left: P2; right: P2 };
/** Planes at the gates: their body, and a line along each wing. */
function parkedOn(geo: IslandGeo, ignore: string | null): ParkedPlane[] {
  return geo.gates.flatMap((g) => {
    if (g.key === ignore) return [];
    const [co, si] = [Math.cos(g.ang), Math.sin(g.ang)];
    const at = (a: number, b: number): P2 => [g.x + co * a - si * b, g.y + si * a + co * b];
    return [{ nose: at(0, 0), tail: at(g.length, 0), root: at(g.root, 0), left: at(g.tip, g.wing), right: at(g.tip, -g.wing) }];
  });
}
/** From `p` to the nearest building or parked plane. */
function clearance(geo: IslandGeo, parked: ParkedPlane[], p: P2) {
  let d = 99;
  for (const r of geo.round) d = Math.min(d, dist(p, [r.x, r.y]) - r.r);
  for (const w of geo.walks) d = Math.min(d, segDist(p, w.a, w.b) - 1.5);
  for (const g of parked) d = Math.min(d, segDist(p, g.nose, g.tail) - 2, segDist(p, g.root, g.left) - 1.5, segDist(p, g.root, g.right) - 1.5);
  return d;
}

/** Taxi route on the tarmac (A* on a grid): around the buildings, and away from parked planes when it can. */
export function taxiRoute(geo: IslandGeo, from: P2, to: P2, ignore: string | null, wing: number): P2[] {
  const S = 2.5;
  // Up to the runway, and a little around the tarmac.
  const T = { x0: geo.tarmac.x0 - 12, x1: geo.tarmac.x1 + 12, y0: Math.min(geo.tarmac.y0, geo.runway.y + 8), y1: geo.tarmac.y1 + 12 };
  const cols = Math.max(2, Math.floor((T.x1 - T.x0) / S));
  const rows = Math.max(2, Math.floor((T.y1 - T.y0) / S));
  const at = (i: number, j: number): P2 => [T.x0 + (i + 0.5) * S, T.y0 + (j + 0.5) * S];
  const cell = (p: P2): [number, number] => [Math.max(0, Math.min(cols - 1, Math.floor((p[0] - T.x0) / S))), Math.max(0, Math.min(rows - 1, Math.floor((p[1] - T.y0) / S)))];
  const parked = parkedOn(geo, ignore);
  const cost = new Float64Array(cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const p = at(i, j);
      let c = 1;
      // The wheels stay on the tarmac when they can. A wing may pass over the grass.
      if (!geo.paved(p[0], p[1])) c += geo.dry(p[0], p[1]) ? 8 : 1500;
      const d = clearance(geo, parked, p);
      if (d < 3) c += 3000;
      if (d < wing + 1.5) c += 60 + (wing + 1.5 - d) * 160;
      else if (d < wing + 6) c += (wing + 6 - d) * 1.5;
      if (i === 0 || j === 0 || i === cols - 1 || j === rows - 1) c += 2;
      cost[j * cols + i] = c;
    }
  const [si, sj] = cell(from);
  const [ti, tj] = cell(to);
  const N = cols * rows;
  const best = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const start = sj * cols + si;
  const goal = tj * cols + ti;
  best[start] = 0;
  const open = new Set([start]);
  while (open.size) {
    let cur = -1;
    let low = Infinity;
    for (const n of open) {
      const f = best[n] + Math.hypot((n % cols) - ti, Math.floor(n / cols) - tj);
      if (f < low) {
        low = f;
        cur = n;
      }
    }
    open.delete(cur);
    if (cur === goal) break;
    done[cur] = 1;
    const ci = cur % cols;
    const cj = Math.floor(cur / cols);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const j = cj + dj;
        if ((!di && !dj) || i < 0 || j < 0 || i >= cols || j >= rows) continue;
        const n = j * cols + i;
        if (done[n]) continue;
        const g = best[cur] + Math.hypot(di, dj) * (cost[cur] + cost[n]) * 0.5;
        if (g < best[n]) {
          best[n] = g;
          prev[n] = cur;
          open.add(n);
        }
      }
  }
  const out: P2[] = [];
  for (let n = goal; n >= 0 && n !== start; n = prev[n]) out.push(at(n % cols, Math.floor(n / cols)));
  out.reverse();
  return [from, ...out.slice(0, -1), to];
}

/** Round the corners of a path and give it even steps of about one unit. */
function soften(path: P2[]): P2[] {
  let p = resample(path, 1);
  for (let round = 0; round < 3; round++) {
    const R = 5;
    p = p.map((q, i) => {
      const r = Math.min(R, i, p.length - 1 - i);
      let x = 0;
      let y = 0;
      for (let j = i - r; j <= i + r; j++) {
        x += p[j][0];
        y += p[j][1];
      }
      return r ? [x / (2 * r + 1), y / (2 * r + 1)] : q;
    });
  }
  return resample(p, 1);
}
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

/** The end of a trip at the friends' zone (see lib/zone.ts), in world units: touch-down (rolling towards -x), the runway up to the exit, the taxi route to the gate. */
export type ZoneEnd = { touch: P2; roll: P2[]; taxi: P2[] };
/** The start of a trip there: pushed back to the ring, the taxi route, the runway (towards -x), and where the nose points at the gate. */
export type ZoneStart = { push: P2[]; taxi: P2[]; roll: P2[]; heading: number };

/** In the air: radius of the turns, and the straight parts after take-off and before landing. */
const TURN_R = 62;
const CLIMB = 30;
const FINAL = 45;

/**
 * The shortest way from one point and direction to another with turns of radius
 * `r` (turn, straight, turn). A plane can only fly forwards: when the landing
 * runway lies behind it, it goes around instead of flying backwards.
 */
export function turnsBetween(a: P2, ha: number, b: P2, hb: number, r: number): P2[] {
  const full = Math.PI * 2;
  const mod = (x: number) => ((x % full) + full) % full;
  let best: { len: number; pts: P2[] } | null = null;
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
      best = { len, pts: [...bow(c, ha, q1, s), ...bow(d, h, q2, e)] };
    }
  return best!.pts;
}

/** Plan the whole trip. `gateKey`: your week's gate on `from`; `length`, `wing`: of your plane (nose to tail, middle to wing tip), in island units. */
export function planFlight(from: PlacedGeo | ZoneStart, to: PlacedGeo | ZoneEnd, gateKey: string, { length, wing }: { length: number; wing: number }, parkAt: { x: number; y: number; ang: number }): Flight {
  const pts: Pt[] = [];
  const add = (o: PlacedGeo, list: P2[], phase: Phase, v: number) => list.forEach(([x, y]) => pts.push({ x: x + o.x, y: y + o.y, lift: 0, v, phase }));

  let off: P2;
  /** Take-off towards +x from your airport, towards -x from the zone. */
  let dir = 1;
  let heading0: number;
  if ("push" in from) {
    const plain = { x: 0, y: 0 } as PlacedGeo;
    add(plain, resample(from.push, 1), "push", 9);
    add(plain, resample(from.taxi, 1).slice(1), "taxi", 34);
    add(plain, resample(from.roll, 1).slice(1), "roll", 95);
    off = from.roll[from.roll.length - 1];
    dir = -1;
    heading0 = from.heading;
  } else {
    const A = from.geo;
    const gate = A.gates.find((g) => g.key === gateKey) ?? A.free ?? { x: (A.tarmac.x0 + A.tarmac.x1) / 2, y: A.tarmac.y1 - 14, ang: Math.PI / 2 };
    const out: P2 = [Math.cos(gate.ang), Math.sin(gate.ang)];
    const along = (d: number): P2 => [gate.x + out[0] * d, gate.y + out[1] * d];
    const c0 = along(length / 2);
    // Far enough back to turn without a wing over the neighbours, or the best spot there is.
    const others = parkedOn(A, gateKey);
    const room = (d: number) => clearance(A, others, inside(A, along(length / 2 + d)));
    let back = 8;
    for (let d = 8; d <= 44 && room(back) < wing + 1.5; d += 1) if (room(d) > room(back) + 0.05) back = d;
    const c1 = inside(A, along(length / 2 + back));

    // 1. Pushed back from the gate, tail first.
    add(from, resample([c0, c1], 1), "push", 9);
    // 2. Taxi to the runway and line up.
    const ry = A.runway.y;
    const roll = Math.min(A.link + 46, A.runway.x1 - 6);
    add(from, soften([...taxiRoute(A, c1, [A.link, ry + 10], gateKey, wing), [A.link, ry + 7], [A.link + 3, ry + 1], [A.link + 9, ry]]).slice(1), "taxi", 34);
    // 3. Take-off roll.
    add(from, resample([[A.link + 9, ry], [roll, ry]], 1).slice(1), "roll", 95);
    off = [roll + from.x, ry + from.y];
    heading0 = wrap(gate.ang + Math.PI);
  }

  // 4. In the air, from one runway to the other. Landing is always towards -x,
  //    to stop near the taxiway.
  const zone = "touch" in to ? to : null;
  const touch: P2 = "touch" in to ? to.touch : [to.geo.runway.x1 - 8 + to.x, to.geo.runway.y + to.y];
  // Straight out after take-off and straight in before landing, with turns wide enough for a plane in between.
  const out1: P2 = [off[0] + CLIMB * dir, off[1]];
  const final: P2 = [touch[0] + FINAL, touch[1]];
  const air = resample([off, ...turnsBetween(out1, dir > 0 ? 0 : Math.PI, final, Math.PI, TURN_R), touch], 1).slice(1);
  const far = air.length;
  const cruise = Math.max(80, Math.min(135, far / 5));
  const height = Math.min(46, 22 + far * 0.05);
  air.forEach(([x, y], i) => {
    const t = (i + 1) / far;
    pts.push({ x, y, lift: height * smooth(Math.min(1, t / 0.34)) * smooth(Math.min(1, (1 - t) / 0.36)), v: t < 0.9 ? cruise : 85, phase: "air" });
  });

  // 5. Landing roll, then taxi to the point in front of the stand.
  if (zone) {
    const plain = { x: 0, y: 0 } as PlacedGeo;
    add(plain, resample(zone.roll, 1).slice(1), "landed", 60);
    add(plain, resample(zone.taxi, 1).slice(1), "arrive", 34);
  } else if ("geo" in to) {
    const B = to.geo;
    const stop = B.link + 7;
    add(to, resample([[B.runway.x1 - 8, B.runway.y], [stop, B.runway.y]], 1).slice(1), "landed", 60);
    const pout: P2 = [Math.cos(parkAt.ang), Math.sin(parkAt.ang)];
    const inFront = inside(B, [parkAt.x + pout[0] * (length + 9), parkAt.y + pout[1] * (length + 9)]);
    const half: P2 = [parkAt.x + pout[0] * (length / 2 + 3), parkAt.y + pout[1] * (length / 2 + 3)];
    add(to, soften([[stop, B.runway.y], [B.link + 2, B.runway.y + 2], [B.link, B.runway.y + 8], ...taxiRoute(B, [B.link, B.runway.y + 10], inFront, null, wing).slice(1), half]).slice(1), "arrive", 34);
  }

  return drive(pts, heading0);
}

/** The trip along these points as a film: speeds, headings, and the time of each part. */
function drive(pts: Pt[], heading0: number, v0 = 0.5, v1 = 6): Flight {
  /* Speeds: never above the limit of each part, with gentle acceleration and braking. */
  const n = pts.length;
  const ds = pts.map((p, i) => (i ? Math.max(0.02, Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)) : 0));
  const v = pts.map((p) => p.v);
  const accel = (p: Phase) => (p === "roll" ? 75 : p === "air" ? 60 : p === "push" ? 12 : 30);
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
    if (b.phase !== "push") {
      const k0 = pts[Math.max(0, i - 2)].phase === "push" ? i : Math.max(0, i - 2);
      const p0 = pts[k0];
      const p1 = pts[Math.min(n - 1, i + (b.phase === "air" ? 8 : 4))];
      const want = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const max = (b.phase === "air" ? 3.2 : 3) * STEP;
      heading = wrap(heading + Math.max(-max, Math.min(max, wrap(want - heading) * 0.16)));
    }
    frames.push({ ...pose, heading });
  }
  return { duration: end, times, at: (t) => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t / STEP)))] };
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
  const AIR = 150;
  if ("arrive" in way) {
    const { touch, roll, taxi } = way.arrive;
    add([[touch[0] + AIR, touch[1]], touch], "air", 85, (e) => 34 * smooth(1 - e));
    add(roll, "landed", 60);
    add(taxi, "arrive", 34);
    return drive(pts, Math.PI, 85);
  }
  const { push, taxi, roll, heading } = way.leave;
  const end = roll[roll.length - 1];
  add(push, "push", 9);
  add(taxi, "taxi", 34);
  add(roll, "roll", 95);
  add([end, [end[0] - AIR, end[1]]], "air", 95, (e) => 40 * smooth(e));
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
  const pts: Pt[] = air.map(([x, y], i) => ({ x, y, lift: from.lift * smooth(1 - i / (air.length - 1)), v: 95, phase: "air" }));
  for (const [x, y] of resample(end.roll, 1).slice(1)) pts.push({ x, y, lift: 0, v: 60, phase: "landed" });
  for (const [x, y] of resample(end.taxi, 1).slice(1)) pts.push({ x, y, lift: 0, v: 34, phase: "arrive" });
  return drive(pts, from.heading, v0);
}
