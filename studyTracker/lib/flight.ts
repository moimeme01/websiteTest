/**
 * The flight from your gate to a friend's gate, as one continuous path.
 *
 * Every airport of the world view lies on one big plane, in island units. The
 * path goes: push-back → taxi (around the buildings) → runway → take-off →
 * cruise → landing → taxi → in front of the stand next to your friend's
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
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Taxi route on the tarmac (A* on a grid): around the buildings, and away from parked planes when it can. */
export function taxiRoute(geo: IslandGeo, from: P2, to: P2, ignore: string | null): P2[] {
  const S = 2.5;
  const T = geo.tarmac;
  const cols = Math.max(2, Math.floor((T.x1 - T.x0) / S));
  const rows = Math.max(2, Math.floor((T.y1 - T.y0) / S));
  const at = (i: number, j: number): P2 => [T.x0 + (i + 0.5) * S, T.y0 + (j + 0.5) * S];
  const cell = (p: P2): [number, number] => [Math.max(0, Math.min(cols - 1, Math.floor((p[0] - T.x0) / S))), Math.max(0, Math.min(rows - 1, Math.floor((p[1] - T.y0) / S)))];
  const cost = new Float64Array(cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const p = at(i, j);
      let c = 1;
      if (!geo.paved(p[0], p[1])) c += 400;
      for (const r of geo.round) {
        const d = dist(p, [r.x, r.y]) - r.r;
        if (d < 3) c += 3000;
        else if (d < 8) c += (8 - d) * 1.5;
      }
      for (const w of geo.walks) if (segDist(p, w.a, w.b) < 4) c += 3000;
      for (const g of geo.gates) {
        if (g.key === ignore) continue;
        const d = segDist(p, [g.x, g.y], [g.x + Math.cos(g.ang) * g.length, g.y + Math.sin(g.ang) * g.length]);
        if (d < 5) c += 25;
        else if (d < 10) c += (10 - d) * 1.2;
      }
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

/** Plan the whole trip. `gateKey`: your week's gate on `from`; `length`: of your plane, in island units. */
export function planFlight(from: PlacedGeo, to: PlacedGeo, gateKey: string, length: number, parkAt: { x: number; y: number; ang: number }): Flight {
  const pts: Pt[] = [];
  const add = (o: PlacedGeo, list: P2[], phase: Phase, v: number) => list.forEach(([x, y]) => pts.push({ x: x + o.x, y: y + o.y, lift: 0, v, phase }));

  const A = from.geo;
  const gate = A.gates.find((g) => g.key === gateKey) ?? A.free ?? { x: (A.tarmac.x0 + A.tarmac.x1) / 2, y: A.tarmac.y1 - 14, ang: Math.PI / 2 };
  const out: P2 = [Math.cos(gate.ang), Math.sin(gate.ang)];
  const along = (d: number): P2 => [gate.x + out[0] * d, gate.y + out[1] * d];
  const inside = (g: IslandGeo, p: P2): P2 => [Math.max(g.tarmac.x0 + 5, Math.min(g.tarmac.x1 - 5, p[0])), Math.max(g.tarmac.y0 + 5, Math.min(g.tarmac.y1 - 5, p[1]))];
  const c0 = along(length / 2);
  // Not as far back when another building is behind.
  let back = 10;
  while (back > 2 && A.round.some((r) => dist(along(length / 2 + back), [r.x, r.y]) < r.r + 6)) back -= 1;
  const c1 = inside(A, along(length / 2 + back));

  // 1. Pushed back from the gate, tail first.
  add(from, resample([c0, c1], 1), "push", 9);
  // 2. Taxi to the runway and line up.
  const ry = A.runway.y;
  const roll = Math.min(A.link + 46, A.runway.x1 - 6);
  add(from, soften([...taxiRoute(A, c1, [A.link, A.tarmac.y0 + 4], gateKey), [A.link, ry + 7], [A.link + 3, ry + 1], [A.link + 9, ry]]).slice(1), "taxi", 34);
  // 3. Take-off roll.
  add(from, resample([[A.link + 9, ry], [roll, ry]], 1).slice(1), "roll", 95);

  // 4. In the air: a curve from one runway to the other. Landing goes the other
  //    way along the runway, to stop near the taxiway.
  const B = to.geo;
  const touch: P2 = [B.runway.x1 - 8 + to.x, B.runway.y + to.y];
  const off: P2 = [roll + from.x, ry + from.y];
  const far = Math.max(70, dist(off, touch));
  const bend = Math.min(260, 70 + far * 0.45);
  const N = Math.round(far * 1.3);
  const cruise = Math.max(80, far / 2.6);
  const height = Math.min(46, 22 + far * 0.06);
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const u = 1 - t;
    const bez = (p0: number, p1: number, p2: number, p3: number) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    pts.push({
      x: bez(off[0], off[0] + bend, touch[0] + bend, touch[0]),
      y: bez(off[1], off[1], touch[1], touch[1]),
      lift: height * smooth(Math.min(1, t / 0.34)) * smooth(Math.min(1, (1 - t) / 0.36)),
      v: t < 0.9 ? cruise : 85,
      phase: "air",
    });
  }

  // 5. Landing roll, then taxi to the point in front of the stand.
  const stop = B.link + 7;
  add(to, resample([[B.runway.x1 - 8, B.runway.y], [stop, B.runway.y]], 1).slice(1), "landed", 60);
  const pout: P2 = [Math.cos(parkAt.ang), Math.sin(parkAt.ang)];
  const inFront = inside(B, [parkAt.x + pout[0] * (length + 9), parkAt.y + pout[1] * (length + 9)]);
  const half: P2 = [parkAt.x + pout[0] * (length / 2 + 3), parkAt.y + pout[1] * (length / 2 + 3)];
  add(to, soften([[stop, B.runway.y], [B.link + 2, B.runway.y + 2], [B.link, B.runway.y + 8], [B.link, B.tarmac.y0 + 4], ...taxiRoute(B, [B.link, B.tarmac.y0 + 4], inFront, null).slice(1), half]).slice(1), "arrive", 34);

  /* Speeds: never above the limit of each part, with gentle acceleration and braking. */
  const n = pts.length;
  const ds = pts.map((p, i) => (i ? Math.max(0.02, Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)) : 0));
  const v = pts.map((p) => p.v);
  const accel = (p: Phase) => (p === "roll" ? 75 : p === "air" ? 60 : p === "push" ? 12 : 30);
  v[0] = 0.5;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * accel(pts[i].phase) * ds[i]));
  v[n - 1] = 6;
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
  let heading = wrap(gate.ang + Math.PI);
  let i = 0;
  for (let t = 0; t <= end; t += STEP) {
    while (i < n - 2 && time[i + 1] < t) i++;
    const q = Math.max(0, Math.min(1, (t - time[i]) / (time[i + 1] - time[i] || 1)));
    const a = pts[i];
    const b = pts[i + 1];
    const pose = { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, lift: a.lift + (b.lift - a.lift) * q, phase: b.phase };
    if (b.phase !== "push") {
      const k0 = pts[Math.max(0, i - 2)].phase === "push" ? i : i - 2;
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
