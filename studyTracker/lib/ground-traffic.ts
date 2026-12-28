/**
 * GROUND TRAFFIC
 * --------------
 * How the vehicles of a stand drive between their parking slots and the plane.
 *
 * Every vehicle steers like a real one: it drives cab first, turns with a
 * turning circle, and backs up for the last metres. `findRoute` looks for the
 * shortest such route that touches neither the plane, nor the jet bridges, nor
 * a parked vehicle (hybrid A*: a search over places *and* directions). Then
 * `schedule` lets each vehicle leave as soon as nobody is in its way.
 *
 * Pure code, in the stand's own axes (see lib/gate.ts). A vehicle has its cab
 * at (x, y) and its body runs from there along `ang`, so it drives towards
 * ang + 180°.
 */

export type Pose = { x: number; y: number; ang: number };

export type Unit = Pose & {
  id: string;
  /** Length, width and height while it drives. */
  len: number;
  w: number;
  h: number;
  /** Trailers: how far the front of each one is behind the cab. Trains come and go by the service road. */
  cars?: number[];
  /** Turning circle, when it is not the usual one for its length. */
  turn?: number;
  /** Pushed by hand: no cab, turns on the spot and is slow. */
  hand?: boolean;
};

export type Env = {
  /** Where vehicles may drive. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Middle of the lane they use on the service road; they drive to -y on it. */
  lane: number;
  /** Lowest height at which something solid hangs over (x, y); Infinity when it is free. */
  ceiling: (x: number, y: number) => number;
};

/** Units per second. */
const FORWARD = 7.5;
const BACKWARD = 4.4;
const WALK = 3;
const ACCEL = 9;
/** Free space around a vehicle. */
const GAP = 0.05;
const STEP = 0.5;
const CELL = 0.25;
/** Straight stretch into a parking slot. */
const ENTRY = 1.5;

const TAU = Math.PI * 2;
const norm = (a: number) => a - TAU * Math.round(a / TAU);
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/* ---------- Shapes: a vehicle is a row of circles ---------- */

type Disc = { x: number; y: number; r: number };
const discsAt = (p: Pose, len: number, w: number): Disc[] => {
  const r = w / 2;
  const n = Math.max(1, Math.ceil(len / (w * 0.5)));
  const c = Math.cos(p.ang);
  const s = Math.sin(p.ang);
  const at = (a: number, b: number, r: number) => ({ x: p.x + c * a - s * b, y: p.y + s * a + c * b, r });
  const row = Array.from({ length: n }, (_, i) => at(n === 1 ? len / 2 : r * 0.8 + ((len - r * 1.6) * i) / (n - 1), 0, r));
  // …and a small one in every corner.
  const k = w * 0.14;
  for (const a of [k, len - k]) for (const b of [k - w / 2, w / 2 - k]) row.push(at(a, b, k));
  return row;
};
const CAR_LEN = 1.6;
/** Every circle of a vehicle standing at its own place, trailers in line behind it. */
export const discsOf = (u: Unit, p: Pose = u, cars?: Pose[]): Disc[] => [
  ...discsAt(p, u.len, u.w),
  ...(u.cars ?? []).flatMap((d, i) => discsAt(cars?.[i] ?? { x: p.x + Math.cos(p.ang) * d, y: p.y + Math.sin(p.ang) * d, ang: p.ang }, CAR_LEN, u.w)),
];
export const touch = (a: Disc[], b: Disc[], gap: number) => Math.abs(a[0].x - b[0].x) < 14 && Math.abs(a[0].y - b[0].y) < 14 && a.some((p) => b.some((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 < (p.r + q.r + gap) ** 2));

/* ---------- Free space ---------- */

/** Distance to the nearest obstacle lower than `h`, on a grid. */
type Field = { nx: number; ny: number; d: Float32Array; at: (x: number, y: number) => number };
function field(env: Env, h: number): Field {
  const nx = Math.ceil((env.x1 - env.x0) / CELL) + 1;
  const ny = Math.ceil((env.y1 - env.y0) / CELL) + 1;
  const d = new Float32Array(nx * ny).fill(99);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (env.ceiling(env.x0 + i * CELL, env.y0 + j * CELL) < h) d[j * nx + i] = 0;
  const pass = (i: number, j: number, di: number, dj: number, c: number) => {
    const [a, b] = [i + di, j + dj];
    if (a >= 0 && b >= 0 && a < nx && b < ny) d[j * nx + i] = Math.min(d[j * nx + i], d[b * nx + a] + c * CELL);
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]].forEach(([a, b, c]) => pass(i, j, a, b, c));
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]].forEach(([a, b, c]) => pass(i, j, a, b, c));
  const at = (x: number, y: number) => {
    // The edges of the stand are walls too.
    const edge = Math.min(x - env.x0, env.x1 - x, y - env.y0, env.y1 - y);
    if (edge <= 0) return edge;
    return Math.min(edge, d[Math.round((y - env.y0) / CELL) * nx + Math.round((x - env.x0) / CELL)]);
  };
  return { nx, ny, d, at };
}

/* ---------- Route of one vehicle ---------- */

/** One point of a route: the cab's place, the direction of the body, and backing up or not. */
type Dot = Pose & { back: boolean };
/** Goal: a place, or the service road lane (any point of it). */
type Goal = Pose | "lane";

class Heap {
  k: number[] = [];
  v: number[] = [];
  push(key: number, val: number) {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop() {
    const { k, v } = this;
    const out = v[0];
    const key = k.pop()!;
    const val = v.pop()!;
    if (k.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= k.length) break;
        if (c + 1 < k.length && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = key;
      v[i] = val;
    }
    return out;
  }
}

type Place = { x: number; y: number; h: number };
const wrap = (a: number) => a - TAU * Math.floor(a / TAU);
/**
 * The curves "turn, straight on, turn" that lead a car from one place and
 * heading to another, driving forward (Dubins, 1957). Each one is three
 * [steering, length] pieces.
 */
function curves(a: Place, b: Place, r: number): [number, number][][] {
  const [dx, dy] = [(b.x - a.x) / r, (b.y - a.y) / r];
  const d = Math.hypot(dx, dy);
  const th = Math.atan2(dy, dx);
  const [p, q] = [wrap(a.h - th), wrap(b.h - th)];
  const [sa, sb, ca, cb, cab] = [Math.sin(p), Math.sin(q), Math.cos(p), Math.cos(q), Math.cos(p - q)];
  const out: [number, number][][] = [];
  const put = (s1: number, t: number, l: number, s2: number, v: number) => out.push([[s1, t * r], [0, l * r], [s2, v * r]]);
  const same = 2 + d * d - 2 * cab;
  const lsl = same + 2 * d * (sa - sb);
  if (lsl >= 0) {
    const k = Math.atan2(cb - ca, d + sa - sb);
    put(1, wrap(k - p), Math.sqrt(lsl), 1, wrap(q - k));
  }
  const rsr = same + 2 * d * (sb - sa);
  if (rsr >= 0) {
    const k = Math.atan2(ca - cb, d - sa + sb);
    put(-1, wrap(p - k), Math.sqrt(rsr), -1, wrap(k - q));
  }
  const lsr = d * d - 2 + 2 * cab + 2 * d * (sa + sb);
  if (lsr >= 0) {
    const l = Math.sqrt(lsr);
    const k = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, l);
    put(1, wrap(k - p), l, -1, wrap(k - q));
  }
  const rsl = d * d - 2 + 2 * cab - 2 * d * (sa + sb);
  if (rsl >= 0) {
    const l = Math.sqrt(rsl);
    const k = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, l);
    put(-1, wrap(p - k), l, 1, wrap(q - k));
  }
  return out;
}
/** Points along such a curve, half a STEP apart, both ends included. */
function trace(from: Place, curve: [number, number][], r: number): Place[] {
  const out: Place[] = [from];
  let { x, y, h } = from;
  for (const [steer, length] of curve) {
    if (length < 1e-4) continue;
    const n = Math.ceil((length * 2) / STEP);
    const d = length / n;
    const dh = (steer * d) / r;
    const chord = steer ? 2 * r * Math.sin(Math.abs(dh) / 2) : d;
    for (let i = 0; i < n; i++) {
      x += Math.cos(h + dh / 2) * chord;
      y += Math.sin(h + dh / 2) * chord;
      h += dh;
      out.push({ x, y, h });
    }
  }
  return out;
}

/**
 * Route from the vehicle's place at the plane (or its slot) *outwards* to
 * `goal`. For the way in, `inbound`, the caller turns it around, so the
 * gears are the other way round here. `prefer` is the gear that costs less:
 * true for forward.
 */
function findRoute(u: Unit, from: Pose, goal: Goal, f: Field, env: Env, others: Disc[], inbound: boolean, gears: boolean[] = [false, true], straight = 0.9, effort = 14000, prefer = !inbound): Dot[] | null {
  const axle = u.len * 0.7; // the middle of the rear axle: it never slides sideways
  const radius = u.turn ? u.turn : u.hand ? 0.35 : u.cars ? 1.7 : Math.max(1.2, u.len * 0.42);
  const own = discsAt({ x: 0, y: 0, ang: 0 }, u.len, u.w);
  // Free space around every point, other vehicles included.
  const { nx, ny } = f;
  const room = Float32Array.from(f.d);
  for (const o of others) {
    const R = o.r + u.w + 0.5;
    const i1 = Math.min(nx - 1, Math.ceil((o.x + R - env.x0) / CELL));
    const j1 = Math.min(ny - 1, Math.ceil((o.y + R - env.y0) / CELL));
    for (let j = Math.max(0, Math.floor((o.y - R - env.y0) / CELL)); j <= j1; j++)
      for (let i = Math.max(0, Math.floor((o.x - R - env.x0) / CELL)); i <= i1; i++) {
        const gap = Math.hypot(env.x0 + i * CELL - o.x, env.y0 + j * CELL - o.y) - o.r;
        if (gap < room[j * nx + i]) room[j * nx + i] = gap;
      }
  }
  const roomAt = (x: number, y: number) => {
    const edge = Math.min(x - env.x0, env.x1 - x, y - env.y0, env.y1 - y);
    if (edge <= 0) return edge;
    const [p, q] = [(x - env.x0) / CELL, (y - env.y0) / CELL];
    const [i, j] = [Math.min(nx - 2, Math.floor(p)), Math.min(ny - 2, Math.floor(q))];
    const [a, b, n] = [p - i, q - j, j * nx + i];
    return Math.min(edge, (room[n] * (1 - a) + room[n + 1] * a) * (1 - b) + (room[n + nx] * (1 - a) + room[n + nx + 1] * a) * b);
  };
  // At the plane a vehicle may stand closer than while it drives (a loader touches the door).
  const need = own.map((c) => c.r + GAP);
  const close = discsAt(from, u.len, u.w).map((c, i) => Math.min(need[i], roomAt(c.x, c.y) - 0.07));
  const free = (x: number, y: number, h: number, ease = 0) => {
    const c = Math.cos(h);
    const s = Math.sin(h);
    const here = Math.abs(x - start.x) + Math.abs(y - start.y) < (u.hand ? 1.15 : 1);
    for (let i = 0; i < own.length; i++) {
      // Heading h, body behind the cab; (x, y) is the axle.
      const a = axle - own[i].x;
      const b = own[i].y;
      if (roomAt(x + c * a + s * b, y + s * a - c * b) < (here ? close[i] : need[i] - ease)) return false;
    }
    return true;
  };
  const start = { x: from.x + Math.cos(from.ang) * axle, y: from.y + Math.sin(from.ang) * axle, h: norm(from.ang + Math.PI) };
  // A parking slot is entered in a straight line: the search ends a little in front of it.
  const aim = goal === "lane" ? null : { x: goal.x + Math.cos(goal.ang) * (axle - ENTRY), y: goal.y + Math.sin(goal.ang) * (axle - ENTRY), h: norm(goal.ang + Math.PI) };
  // Rough distance to the goal around the obstacles, to search in the right direction.
  const far = new Float64Array(nx * ny).fill(Infinity);
  const heap = new Heap();
  const cellOf = (x: number, y: number) => Math.min(ny - 1, Math.max(0, Math.round((y - env.y0) / CELL))) * nx + Math.min(nx - 1, Math.max(0, Math.round((x - env.x0) / CELL)));
  const seed = (x: number, y: number) => {
    const c = cellOf(x, y);
    far[c] = 0;
    heap.push(0, c);
  };
  if (aim) seed(aim.x, aim.y);
  else for (let y = env.y0; y <= env.y1; y += CELL) seed(env.lane, y);
  while (heap.k.length) {
    const key = heap.k[0];
    const c = heap.pop();
    if (key > far[c]) continue;
    const i = c % nx;
    const j = (c - i) / nx;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const [p, q] = [i + a, j + b];
        if ((!a && !b) || p < 0 || q < 0 || p >= nx || q >= ny) continue;
        const n = q * nx + p;
        // Too narrow to pass, except right where it stands now.
        if (room[n] < u.w / 2 - 0.1 && Math.hypot(env.x0 + p * CELL - start.x, env.y0 + q * CELL - start.y) > u.len + 0.5) continue;
        const step = key + CELL * (a && b ? 1.414 : 1);
        if (step < far[n]) {
          far[n] = step;
          heap.push(step, n);
        }
      }
  }

  if (far[cellOf(start.x, start.y)] === Infinity) return null;

  type Node = { x: number; y: number; h: number; back: boolean; turn: number; cost: number; up: number; run: number; /** The last stretch, in one curve to the goal. */ tail?: Place[] };
  const nodes: Node[] = [{ ...start, back: false, turn: 0, cost: 0, up: -1, run: 0 }];
  const best = new Map<number, number>();
  const open = new Heap();
  open.push(0, 0);
  const bend = 1 / radius;
  /** The point in the middle of one step. */
  const halfway = (n: Place, d: number, dh: number): [number, number, number] => [n.x + (Math.cos(n.h + dh / 4) * d) / 2, n.y + (Math.sin(n.h + dh / 4) * d) / 2, n.h + dh / 2];
  /** The whole route that ends at a node, if it also stays clear once it is led exactly to the goal. */
  const finish = (end: number): Dot[] | null => {
    const line: { x: number; y: number; h: number; back: boolean; tail?: Place[] }[] = [];
    for (let i = end; i >= 0; i = nodes[i].up) {
      const n = nodes[i];
      line.unshift(n);
      if (n.up < 0 || n.tail) continue;
      const d = n.back ? -STEP : STEP;
      const [x, y, h] = halfway(nodes[n.up], d, (n.turn / 2) * bend * d);
      line.unshift({ x, y, h, back: n.back });
    }
    if (line.length > 1) line[0] = { ...line[0], back: line[1].back };
    // The search ends a little beside the goal: spread the difference over the last stretch.
    const last = line[line.length - 1];
    const off = aim ? { x: aim.x - last.x, y: aim.y - last.y, h: norm(aim.h - last.h) } : { x: env.lane - last.x, y: 0, h: norm(-Math.PI / 2 - last.h) };
    const span = Math.min(16, line.length - 2);
    const path = last.tail ? [...line.slice(0, -1), ...last.tail.map((q) => ({ ...q, back: last.back }))] : line.map((n, i) => {
      const q = smooth((i - (line.length - 1 - span)) / Math.max(1, span));
      return { x: n.x + off.x * q, y: n.y + off.y * q, h: n.h + off.h * q, back: n.back };
    });
    if (aim) for (let d = STEP; d <= ENTRY + 0.01; d += STEP / 2) path.push({ x: aim.x - Math.cos(aim.h) * d, y: aim.y - Math.sin(aim.h) * d, h: aim.h, back: true });
    if (!path.every((n, i) => !i || i < path.length - span - 8 || free(n.x, n.y, n.h, GAP * 0.8))) return null;
    return path.map((n) => ({ x: n.x + Math.cos(n.h) * axle, y: n.y + Math.sin(n.h) * axle, ang: norm(n.h + Math.PI), back: n.back }));
  };
  /** Is there a single curve from here to the goal? Then it is a candidate, at its price. */
  let cheapest = Infinity;
  const shoot = (id: number) => {
    const n = nodes[id];
    if (n.run < straight) return;
    const goals: Place[] = aim ? [aim] : [];
    if (!aim) for (let d = 1; d < 13; d += 1.5) {
      const y = n.y + (inbound ? d : -d);
      if (y > env.y0 + u.len && y < env.y1 - u.len) goals.push({ x: env.lane, y, h: -Math.PI / 2 });
    }
    for (const back of gears) {
      if (!aim && back !== inbound) continue;
      const price = back === prefer && !u.hand ? 1.7 : 1;
      const swap = back !== n.back;
      for (const g of goals)
        // Backing up along a curve is driving it forward from the other end.
        for (const c of back ? curves(g, n, radius) : curves(n, g, radius)) {
          const cost = n.cost + (c[0][1] + c[1][1] + c[2][1]) * price + (swap ? 2.2 : 0) + (c[0][1] + c[2][1]) * 0.1;
          if (cost >= cheapest) continue;
          let tail = trace(back ? g : n, c, radius);
          const [z, to] = [tail[tail.length - 1], back ? n : g];
          if (Math.hypot(z.x - to.x, z.y - to.y) > 0.05) continue;
          if (back) tail = tail.reverse();
          if (tail.length < 3 || !tail.every((q) => free(q.x, q.y, q.h))) continue;
          cheapest = cost;
          nodes.push({ x: g.x, y: g.y, h: g.h, back, turn: 0, cost, up: id, run: 9, tail: tail.slice(1) });
          open.push(cost, nodes.length - 1);
        }
    }
  };
  for (let tries = 0; open.k.length && tries < effort; tries++) {
    const id = open.pop();
    const n = nodes[id];
    if (id) {
      if (n.tail) {
        const line = finish(id);
        if (line) return line;
        continue;
      }
      if (aim ? Math.abs(n.x - aim.x) < 0.32 && Math.abs(n.y - aim.y) < 0.45 && Math.abs(norm(n.h - aim.h)) < 0.16 : Math.abs(n.x - env.lane) < 0.22 && Math.abs(norm(n.h + Math.PI / 2)) < 0.14 && n.run >= straight && n.back === inbound) {
        const line = finish(id);
        if (line) return line;
      }
    }
    if (tries % (aim ? 2 : 5) === 0 || tries < 40) shoot(id);
    for (const back of gears) {
      if (id && n.run < straight && back !== n.back) continue;
      const swap = id > 0 && back !== n.back;
      for (let turn = -2; turn <= 2; turn++) {
        if (n.run < straight && turn) continue; // straight away from the plane first
        const d = back ? -STEP : STEP;
        const dh = (turn / 2) * bend * d;
        const x = n.x + Math.cos(n.h + dh / 2) * d;
        const y = n.y + Math.sin(n.h + dh / 2) * d;
        const h = norm(n.h + dh);
        const slow = back === prefer;
        const cost = n.cost + STEP * (slow && !u.hand ? 1.7 : 1) + (swap ? 2.2 : 0) + Math.abs(turn) * 0.05 + (swap ? 0 : Math.abs(turn - n.turn) * 0.12);
        const key = ((Math.round((y - env.y0) / 0.35) * 400 + Math.round((x - env.x0) / 0.35)) * 32 + ((Math.round((h / TAU) * 28) + 28) % 28)) * 2 + (back ? 1 : 0);
        const known = best.get(key);
        if (known !== undefined && known <= cost) continue;
        if (!free(x, y, h) || !free(...halfway(n, d, dh))) continue;
        best.set(key, cost);
        nodes.push({ x, y, h, back, turn, cost, up: id, run: n.run + STEP });
        open.push(cost + far[cellOf(x, y)] * (u.hand ? 2 : 1.4), nodes.length - 1);
      }
    }
  }
  return null;
}

/* ---------- Moves: a route with a timetable ---------- */

export type Move = {
  unit: Unit;
  /** Seconds, from the start of the phase. */
  start: number;
  time: number;
  dots: Dot[];
  /** Time at each dot, and length driven until there. */
  at: number[];
  len: number[];
  /** The route ends (or begins) on the service road, and goes on straight beyond the stand. */
  road: "in" | "out" | null;
};

function timed(u: Unit, dots: Dot[], road: Move["road"]): Move {
  const n = dots.length;
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(dots[i].x - dots[i - 1].x, dots[i].y - dots[i - 1].y));
  const v = dots.map((d, i) => {
    if ((i === 0 && road !== "in") || (i === n - 1 && road !== "out")) return 0;
    if (i && i < n - 1 && dots[i + 1].back !== d.back) return 0; // stop to change gear
    if (u.hand) return WALK;
    const bend = i && i < n - 1 ? Math.abs(norm(dots[i + 1].ang - dots[i - 1].ang)) : 0;
    return (d.back ? BACKWARD : u.cars ? FORWARD * 0.85 : FORWARD) * (bend > 0.16 ? 0.7 : 1);
  });
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * ACCEL * (len[i] - len[i - 1])));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * ACCEL * (len[i + 1] - len[i])));
  const at = [0];
  for (let i = 1; i < n; i++) at.push(at[i - 1] + (2 * (len[i] - len[i - 1])) / Math.max(0.4, v[i] + v[i - 1]));
  return { unit: u, start: 0, time: at[n - 1], dots, at, len, road };
}

const between = (a: Dot, b: Dot, t: number): Dot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: a.ang + norm(b.ang - a.ang) * t, back: b.back });

/** Point of a route at driven length `s`; beyond both ends it goes straight on. */
function onRoute(m: Move, s: number): Dot {
  const { dots, len } = m;
  const n = dots.length - 1;
  if (s <= 0 || s >= len[n]) {
    const d = s <= 0 ? dots[0] : dots[n];
    const e = (s <= 0 ? s : s - len[n]) * (d.back ? 1 : -1);
    return { ...d, x: d.x + Math.cos(d.ang) * e, y: d.y + Math.sin(d.ang) * e };
  }
  let i = 1;
  while (len[i] < s) i++;
  return between(dots[i - 1], dots[i], (s - len[i - 1]) / (len[i] - len[i - 1] || 1));
}

/** Where a vehicle and its trailers are at `t` seconds of the phase. */
export function moveAt(m: Move, t: number): { pose: Pose; cars: Pose[]; state: "before" | "driving" | "after" } {
  const { at, len, unit: u } = m;
  const n = at.length - 1;
  const q = t - m.start;
  let s: number;
  if (q <= 0) s = m.road === "in" ? q * FORWARD * 0.85 : 0;
  else if (q >= m.time) s = len[n] + (m.road === "out" ? (q - m.time) * FORWARD * 0.85 : 0);
  else {
    let i = 1;
    while (at[i] < q) i++;
    // Constant acceleration between two dots would need the speeds; at this step size a line is enough.
    s = len[i - 1] + ((len[i] - len[i - 1]) * (q - at[i - 1])) / (at[i] - at[i - 1] || 1);
  }
  const pose = onRoute(m, s);
  // Trailers roll over the same line, behind the cab. They end exactly in line.
  const cars = (u.cars ?? []).map((d) => {
    const sg = pose.back ? 1 : -1;
    const [a, b] = [onRoute(m, s + sg * d), onRoute(m, s + sg * (d + CAR_LEN))];
    const car = { x: a.x, y: a.y, ang: Math.atan2(b.y - a.y, b.x - a.x) };
    const rest = m.road === "in" ? smooth((q - m.time + 1.2) / 1.2) : m.road === "out" ? 1 - smooth(q / 1.2) : 0;
    if (rest <= 0) return car;
    const to = { x: u.x + Math.cos(u.ang) * d, y: u.y + Math.sin(u.ang) * d };
    return { x: car.x + (to.x - car.x) * rest, y: car.y + (to.y - car.y) * rest, ang: car.ang + norm(u.ang - car.ang) * rest };
  });
  return { pose, cars, state: q <= 0 ? "before" : q >= m.time ? "after" : "driving" };
}

/* ---------- The whole stand ---------- */

/** Parking slots side by side along the right edge, every cab towards the plane: vehicles back in and drive out. */
export function slots(units: Unit[], area: { x0: number; x1: number; y0: number }): Map<string, Pose> {
  const list = units.filter((u) => !u.cars).sort((a, b) => a.x - b.x || a.y - b.y);
  const wide = list.reduce((a, u) => a + u.w, 0);
  const gap = Math.min(1.1, Math.max(0.3, (area.x1 - area.x0 - wide) / Math.max(1, list.length)));
  let x = area.x0 + gap / 2;
  const out = new Map<string, Pose>();
  for (const u of list) {
    out.set(u.id, { x: x + u.w / 2, y: area.y0 + u.len, ang: -Math.PI / 2 });
    x += u.w + gap;
  }
  return out;
}

export type Phase = "clear" | "serve" | "park";
export type Traffic = { moves: Move[]; time: number; /** Vehicles without a route: they are only shown at their place. */ lost: string[] };

/**
 * clear: from the plane to the slots. serve: from the slots to the plane.
 * park: from the service road to the slots of an empty stand.
 * `still`: things that stay where they are. `wait`: nobody leaves before this time.
 */
export function planTraffic(units: Unit[], home: Map<string, Pose>, env: Env, phase: Phase, still: Disc[] = [], wait = 0): Traffic {
  const list = phase === "park" ? units.filter((u) => !u.cars) : units;
  const fields = new Map<number, Field>();
  const fieldFor = (h: number) => {
    const key = Math.ceil(h * 5) / 5;
    if (!fields.has(key)) fields.set(key, field(env, key));
    return fields.get(key)!;
  };
  const inbound = phase !== "clear";
  const parked = new Map(list.filter((u) => home.has(u.id)).map((u) => [u.id, discsOf(u, home.get(u.id)!)]));
  const placed = new Map(list.map((u) => [u.id, discsOf(u)]));

  const route = (u: Unit, left: Unit[], effort: number): Move | null => {
    const others = [...still];
    for (const o of list) if (o !== u) others.push(...(parked.get(o.id) ?? []));
    if (phase !== "park") for (const o of left) if (o !== u) others.push(...placed.get(o.id)!);
    const f = fieldFor(u.h);
    let dots: Dot[] | null = null;
    let road: Move["road"] = null;
    if (phase === "park") {
      dots = findRoute(u, home.get(u.id)!, "lane", f, env, others, true, undefined, u.len * 0.6, Math.abs(effort));
      road = "in";
    } else if (u.cars) {
      // Trains only go one way: forward if they can, else pushed back.
      const whole = u.cars[u.cars.length - 1] + CAR_LEN;
      road = inbound ? "in" : "out";
      const tries: [boolean, number][] = inbound ? [[true, whole], [true, whole * 0.6], [false, 0.9]] : [[false, 0.5], [true, whole]];
      for (const [back, straight] of tries) if ((dots = findRoute(u, u, "lane", f, env, others, inbound, [back], straight, Math.abs(effort)))) break;
    } else dots = findRoute(u, u, home.get(u.id)!, f, env, others, inbound, undefined, 0.9, Math.abs(effort), effort < 0 ? inbound : !inbound);
    if (!dots) return null;
    // Turned around, every stretch is driven in the other gear.
    if (inbound) dots = dots.reverse().map((d) => ({ ...d, back: !d.back }));
    return timed(u, dots, road);
  };

  // Which vehicle can leave while all the others still stand there? Then the next one…
  const order: Move[] = [];
  const lost: string[] = [];
  let left = [...list];
  while (left.length) {
    let found: Move | null = null;
    // A quick look at everybody first (below zero: looking for ways that back up more), then a thorough one.
    for (const effort of [2500, -2500, 14000, -14000, 50000]) {
      for (const u of left) if ((found = route(u, left, effort))) break;
      if (found) break;
    }
    if (!found) {
      // Nobody can: give up on the first one and go on without it.
      lost.push(left[0].id);
      left = left.slice(1);
      continue;
    }
    order.push(found);
    // Those that could not leave yet are tried last.
    const i = left.indexOf(found.unit);
    left = [...left.slice(i + 1), ...left.slice(0, i)];
  }
  // On the way in it is the other way round: the last one to leave comes first.
  if (inbound) order.reverse();
  schedule(order, wait);
  return { moves: order, time: Math.max(0, ...order.map((m) => m.start + m.time)), lost };
}

/** Each vehicle starts as soon as it meets none of those before it in the list. */
function schedule(moves: Move[], wait: number) {
  const DT = 0.06;
  /** Steps before and after the route, on the road beyond the stand. */
  const EXTRA = 40;
  const horizon = 60;
  const tracks: Disc[][][] = [];
  const track = (m: Move) => Array.from({ length: Math.ceil(m.time / DT) + 2 + 2 * EXTRA }, (_, i) => {
    const p = moveAt(m, m.start + (i - EXTRA) * DT);
    return discsOf(m.unit, p.pose, p.cars);
  });
  moves.forEach((m, n) => {
    const mine = track({ ...m, start: 0 });
    const clash = (start: number, gap: number) => {
      for (let j = 0; j < n; j++) {
        const o = moves[j];
        const his = tracks[j];
        const to = Math.max(start + m.time, o.start + o.time);
        for (let t = 0; t <= to + DT; t += DT) {
          const a = Math.round((t - start) / DT) + EXTRA;
          const b = Math.round((t - o.start) / DT) + EXTRA;
          // Not on the stand yet, or gone.
          if ((a < 0 && m.road === "in") || (a >= mine.length && m.road === "out") || (b < 0 && o.road === "in") || (b >= his.length && o.road === "out")) continue;
          if (touch(mine[Math.min(mine.length - 1, Math.max(0, a))], his[Math.min(his.length - 1, Math.max(0, b))], gap)) return true;
        }
      }
      return false;
    };
    let start = wait;
    while (start < horizon && clash(start, 0)) start += 0.24;
    // Never quite free: then they may brush past each other.
    if (start >= horizon) for (start = wait; start < horizon && clash(start, -0.12); ) start += 0.24;
    m.start = start;
    tracks.push(mine);
  });
}

/** One vehicle alone: the push-back tug of the films. */
export function planRoute(u: Unit, from: Pose, to: Goal, env: Env, others: Disc[], inbound = false): Move | null {
  const f = field(env, u.h);
  let dots: Dot[] | null = null;
  for (const [effort, prefer] of [[14000, !inbound], [14000, inbound], [50000, !inbound]] as const) if ((dots = findRoute(u, from, to, f, env, others, inbound, undefined, 0.9, effort, prefer))) break;
  if (!dots) return null;
  const turned = inbound ? dots.reverse().map((d) => ({ ...d, back: !d.back })) : dots;
  return timed(u, turned, to === "lane" ? (inbound ? "in" : "out") : null);
}
