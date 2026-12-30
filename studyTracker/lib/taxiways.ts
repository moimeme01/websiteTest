/**
 * The plan of an airport: where the terminals, satellites and gates stand, and
 * the yellow lines between the runway and the gates. Pure geometry, no drawing.
 *
 * One yellow line goes around each terminal, always the same way round. It
 * comes from one end of the runway and goes to the other. Each gate has its own
 * line, which leaves the big one just in front of it. Two terminals stand side
 * by side and the third closes a triangle, with one line around all of them.
 *
 * Every line is checked with the real size of the planes: nothing touches.
 */
import { shortest, turnsBetween } from "./flight";
import { frame, getModel, type IsoModel, type IsoSatellite, type IsoTerminal, type IsoWeek, type P2 } from "./iso";

/** Size of the planes on the island. */
export const ISLAND_PS = 1;
export const HUB_R = 9;
export const SAT_R = 12;
/** From the middle of a satellite to the noses of its planes. */
const NOSE = SAT_R + 1.2;
/** The satellites stand at least this far from the middle of their terminal, and move out when their planes need it. */
const SAT_DIST = 44;
/** On the big line, room for the widest plane next to the parked tails. */
const PASS = 12.6 * ISLAND_PS + 4;
/** Between two wing tips at neighbouring gates. */
const GAP = 1.5;
/** The planes of a satellite stand on this part of its circle, away from the terminal. */
const FAN = 4.2;
/** Turns: into a gate, and between the runway and the big line. */
const LEAD_R = 9;
const JOIN_R = 20;
const ENTER_R = 12;
/** Kept free around a plane on its way to its gate. */
const FREE = 1.2;
/** The least that is still fine. */
const ROOM = 0.8;

export type GatePlace = { w: IsoWeek; nx: number; ny: number; ga: number; L: number; visible: boolean };
export type SatPlace = { sat: IsoSatellite; sx: number; sy: number; ang: number; gates: GatePlace[] };
/** The big line around a terminal. Planes follow it towards smaller angles. */
export type Loop = { x: number; y: number; r: number };
export type TermPlace = { t: IsoTerminal; ti: number; hx: number; hy: number; sats: SatPlace[]; show: boolean; site: boolean; loop: Loop };

/** The line of one gate, from the big line of terminal `term` (at the angle `at`) to where the middle of the plane stops. */
export type Stand = { key: string; term: number; at: number; line: P2[]; /** Closest it comes to anything. */ gap: number };
/** A line from one loop to another: leaves `from` at the angle `fa`, joins `to` at `ta`. */
type Link = { from: number; fa: number; to: number; ta: number; line: P2[] };
export type Routes = {
  loops: Loop[];
  links: Link[];
  /** From the runway to the first loop, and from the loop `out` to the runway. */
  enter: P2[];
  leave: P2[];
  out: { loop: number; at: number };
  stands: Stand[];
};
/** The first runway, and where the tower stands. */
export type Field = { ry: number; x0: number; x1: number; tower: P2; /** Lines that need land under them. */ ways: P2[]; /** Middles and radius of the loops, all of it land and between them too. */ hubs: P2[]; r: number };

const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (q: P2[]) => q.reduce((a, p, i) => a + (i ? dist(p, q[i - 1]) : 0), 0);
const mod = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

/** The same line with a point every 0.7 units or less. */
function fine(pts: P2[]): P2[] {
  return pts.flatMap((p, i) => {
    if (!i) return [p];
    const a = pts[i - 1];
    const n = Math.max(1, Math.ceil(dist(p, a) / 0.7));
    return Array.from({ length: n }, (_, j) => [a[0] + ((p[0] - a[0]) * (j + 1)) / n, a[1] + ((p[1] - a[1]) * (j + 1)) / n] as P2);
  });
}
function arcOf(cx: number, cy: number, r: number, a: number, b: number): P2[] {
  const n = Math.max(1, Math.ceil((Math.abs(b - a) * r) / 0.7));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a + ((b - a) * i) / n;
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r] as P2;
  });
}
const onLoop = (l: Loop, a: number): P2 => [l.x + Math.cos(a) * l.r, l.y + Math.sin(a) * l.r];

/* ---------- How far apart are two planes? ---------- */

/** A plane as lines: body, wings and tail, each with half its thickness. */
type Shape = { lines: [P2, P2, number][]; mid: P2; reach: number };

type Dim = { L: number; w: number; root: number; tip: number };
const dims = new Map<string, Dim>();
function dimOf(id: string): Dim {
  let d = dims.get(id);
  if (!d) {
    const m = getModel(id, 4);
    const root = m.length * m.wing.pos * ISLAND_PS;
    const w = m.wing.span * ISLAND_PS;
    dims.set(id, (d = { L: m.length * ISLAND_PS, w, root, tip: root + m.wing.sweep * w }));
  }
  return d;
}
/** The plane at a gate. An empty gate keeps room for an airliner. */
const planeAt = (w: IsoWeek) => (w.size > 0 && w.model ? w.model : "a320");

/** A plane with its nose at (x, y) and its tail towards `a`. */
export function planeShape(x: number, y: number, a: number, id: string): Shape {
  const d = dimOf(id);
  const { at } = frame(x, y, a);
  const t = d.L * 0.93;
  const [nose, tail, root] = [at(0, 0), at(d.L, 0), at(d.root, 0)];
  return {
    lines: [[nose, tail, 1.4], [root, at(d.tip, d.w), 0.9], [root, at(d.tip, -d.w), 0.9], [tail, at(t, d.w * 0.38), 0.5], [tail, at(t, -d.w * 0.38), 0.5]],
    mid: at(d.L / 2, 0),
    reach: Math.max(d.L / 2, Math.hypot(d.tip - d.L / 2, d.w)) + 1.4,
  };
}
const toLine = (p: P2, a: P2, b: P2) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
const side = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const between = (a: P2, b: P2, c: P2, d: P2) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0 ? 0 : Math.min(toLine(a, c, d), toLine(b, c, d), toLine(c, a, b), toLine(d, a, b));
/** Gap between two planes (0 or less: they touch). Never more than `max`. */
export function planeGap(a: Shape, b: Shape, max = 40) {
  if (dist(a.mid, b.mid) - a.reach - b.reach >= max) return max;
  let d = max;
  for (const [p, q, r] of a.lines) for (const [u, v, t] of b.lines) d = Math.min(d, between(p, q, u, v) - r - t);
  return d;
}
/** Gap between a plane and a round building. */
export function roundGap(a: Shape, o: { x: number; y: number; r: number }, max = 40) {
  const c: P2 = [o.x, o.y];
  if (dist(a.mid, c) - a.reach - o.r >= max) return max;
  return Math.min(max, ...a.lines.map(([p, q, t]) => toLine(c, p, q) - t - o.r));
}

/* ---------- The gates of a terminal ---------- */

/** Half of the angle a plane takes on the circle of the noses. */
const half = (id: string) => {
  const d = dimOf(id);
  return Math.atan2(d.w + GAP / 2, NOSE + d.root - 1);
};

/** A terminal with its satellites `sd` away from its middle. */
function place(t: IsoTerminal, ti: number, hx: number, hy: number, sd: number, show: boolean): TermPlace {
  const n = t.satellites.length;
  let reach = 0;
  // Satellites fan out from the side facing the viewer, so their planes stay visible.
  const sats = t.satellites.map((sat, si) => {
    const ang = Math.PI / 4 + (si - (n - 1) / 2) * ((Math.PI * 2) / Math.max(n, 3));
    const [sx, sy] = [hx + Math.cos(ang) * sd, hy + Math.sin(ang) * sd];
    const room = sat.weeks.map((w) => half(planeAt(w)));
    const sum = room.reduce((a, b) => a + 2 * b, 0);
    const count = Math.max(1, sat.weeks.length);
    // Spare room is shared: the planes stand all around the side away from the terminal.
    const open = Math.max(0, Math.min(FAN - sum, count * 0.24)) / count;
    let cur = ang - (sum + open * count) / 2;
    const gates = sat.weeks.map((w, i): GatePlace => {
      const ga = cur + open / 2 + room[i];
      cur += 2 * room[i] + open;
      const [nx, ny] = [sx + Math.cos(ga) * NOSE, sy + Math.sin(ga) * NOSE];
      const s = planeShape(nx, ny, ga, planeAt(w));
      for (const [p, q] of s.lines) reach = Math.max(reach, Math.hypot(p[0] - hx, p[1] - hy), Math.hypot(q[0] - hx, q[1] - hy));
      return { w, nx, ny, ga, L: dimOf(planeAt(w)).L, visible: w.status !== "future" && w.status !== "unopened" };
    });
    return { sat, sx, sy, ang, gates };
  });
  // In steps, so the coast stays the same while a plane grows a little.
  return { t, ti, hx, hy, sats, show, site: !t.built, loop: { x: hx, y: hy, r: Math.ceil((reach + PASS) / 3) * 3 } };
}

type Obstacles = { planes: { key: string; shape: Shape }[]; round: { x: number; y: number; r: number }[] };
const obstaclesOf = (tp: TermPlace, gates: GatePlace[]): Obstacles => ({
  planes: gates.map((g) => ({ key: g.w.key, shape: planeShape(g.nx, g.ny, g.ga, planeAt(g.w)) })),
  round: [{ x: tp.hx, y: tp.hy, r: HUB_R }, ...tp.sats.map((q) => ({ x: q.sx, y: q.sy, r: SAT_R }))],
});

/**
 * The line from the loop to a stand: the shortest one on which plane `id` stays
 * clear of everything. When there is none, the one with the most room. Lines
 * with less room than `from0` are not looked at any further.
 */
function leadTo(tp: TermPlace, obs: Obstacles, g: { key: string; nx: number; ny: number; ga: number }, id: string, need = FREE, from0 = -9): Omit<Stand, "term"> {
  const l = tp.loop;
  const { L } = dimOf(id);
  const { at } = frame(g.nx, g.ny, g.ga);
  const stop = at(L / 2, 0);
  const phi = Math.atan2(g.ny - tp.hy, g.nx - tp.hx);
  const ways: { len: number; from: number; pts: () => P2[]; b: P2 }[] = [];
  for (const straight of [4, 9, 14, 20])
    for (let q = -0.5; q < 0.9; q += 0.04) {
      const from = phi + q;
      const b = at(L / 2 + straight, 0);
      const turns = shortest(onLoop(l, from), from - Math.PI / 2, b, g.ga + Math.PI, LEAD_R);
      // No full circles.
      if (turns.len + straight <= 120) ways.push({ len: turns.len + straight, from, pts: turns.pts, b });
    }
  ways.sort((a, b) => a.len - b.len);
  let best: Omit<Stand, "term"> = { key: g.key, at: phi, line: [onLoop(l, phi), stop], gap: from0 };
  const others = obs.planes.filter((o) => o.key !== g.key);
  for (const way of ways) {
    const mid = way.pts();
    // Never outside the loop.
    if (mid.some((p) => Math.hypot(p[0] - l.x, p[1] - l.y) > l.r + 0.3)) continue;
    const path = fine([...mid, way.b, stop]);
    let gap = 40;
    // From the gate outwards: that is where the neighbours are.
    for (let i = path.length - 1; i >= 0 && gap > best.gap; i -= 2) {
      const [p, r] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
      const h = Math.atan2(r[1] - p[1], r[0] - p[0]);
      const s = planeShape(path[i][0] + (Math.cos(h) * L) / 2, path[i][1] + (Math.sin(h) * L) / 2, h + Math.PI, id);
      for (const o of others) gap = planeGap(s, o.shape, gap);
      // The nose of a plane stops just before the round building.
      for (const o of obs.round) gap = Math.min(gap, roundGap(s, o, gap) + 1.2);
    }
    if (gap > best.gap) best = { key: g.key, at: way.from, line: path, gap };
    if (gap > need) break;
  }
  return best;
}

const plans = new Map<string, number>();
/** How far the satellites stand from the middle: as close as the planes allow. */
function satDist(t: IsoTerminal): number {
  const key = JSON.stringify(t.satellites.map((s) => s.weeks.map(planeAt)));
  const known = plans.get(key);
  if (known) return known;
  let sd = SAT_DIST;
  let hard = 0;
  for (; sd < 90; sd += 2) {
    const tp = place(t, 0, 0, 0, sd, true);
    const gates = tp.sats.flatMap((q) => q.gates);
    const obs = obstaclesOf(tp, gates);
    // The gate that had no room last time is the first to look at.
    const order = [hard, ...gates.keys()];
    const bad = order.find((i) => gates[i] && leadTo(tp, obs, { key: gates[i].w.key, nx: gates[i].nx, ny: gates[i].ny, ga: gates[i].ga }, planeAt(gates[i].w), ROOM, ROOM).gap <= ROOM);
    if (bad === undefined) break;
    hard = bad;
  }
  if (plans.size > 200) plans.delete(plans.keys().next().value!);
  plans.set(key, sd);
  return sd;
}

/** Where every terminal, satellite and gate goes. */
export function layoutIsland(model: IsoModel): TermPlace[] {
  const built = model.terminals.filter((t) => t.built).length;
  // An airport opened in the middle of the year starts at the first spot too.
  const first = Math.max(0, model.terminals.findIndex((t) => t.built));
  const flat = model.terminals.map((t, ti) => place(t, ti, 0, 0, satDist(t), t.built || (!built && ti === 0)));
  // From the second terminal on, all the loops have the size of the biggest.
  const R = Math.max(0, ...flat.slice(first).map((p) => p.loop.r));
  const D = 2 * R + 14;
  const spots: P2[] = [[0, 0], [D, 0], [D / 2, D * 0.866]];
  return flat.map((p) => {
    const i = Math.max(0, p.ti - first);
    const [x, y] = i < spots.length ? spots[i] : [D * (i - 1), 0];
    const [hx, hy] = [80 + x, 100 + y];
    return {
      ...p,
      hx,
      hy,
      sats: p.sats.map((s) => ({ ...s, sx: s.sx + hx, sy: s.sy + hy, gates: s.gates.map((g) => ({ ...g, nx: g.nx + hx, ny: g.ny + hy })) })),
      loop: { x: hx, y: hy, r: built > 1 ? R : p.loop.r },
    };
  });
}

/* ---------- The lines ---------- */

/** The runway of these terminals. `strait`: with a channel in front of it. */
export function fieldOf(shown: TermPlace[], strait: boolean): Field {
  const a = shown[0].loop;
  const b = shown[1]?.loop;
  const ry = a.y - a.r - (strait ? 38 : 18);
  return { ry, x0: a.x - a.r - 4, x1: b ? b.x + 6 : a.x - a.r + 120, tower: [a.x + 7, ry - 12], ways: [], hubs: shown.map((t) => [t.hx, t.hy]), r: a.r + 6 };
}

/** Every yellow line: around the terminals, to and from the runway, and to the gates in use. */
export function routesOf(shown: TermPlace[], f: { ry: number; x0: number; x1: number }): Routes {
  const key = JSON.stringify([f.ry, f.x0, f.x1, shown.map((t) => [t.loop, t.sats.map((s) => s.gates.map((g) => [g.w.key, planeAt(g.w), g.visible]))])]);
  let r = drawn.get(key);
  if (!r) {
    r = plot(shown, f);
    if (drawn.size > 30) drawn.delete(drawn.keys().next().value!);
    drawn.set(key, r);
  }
  return r;
}
const drawn = new Map<string, Routes>();

function plot(shown: TermPlace[], f: { ry: number; x0: number; x1: number }): Routes {
  const loops = shown.map((t) => t.loop);
  const { ry, x0, x1 } = f;
  const X = loops[0].x - loops[0].r;
  const enter = fine([[x0 + 16, ry], ...arcOf(X + ENTER_R, ry + ENTER_R, ENTER_R, -Math.PI / 2, -Math.PI), [X, loops[0].y]]);

  // The shortest smooth way from the loop next to the other end of the runway.
  const end: P2 = [x1 - 8, ry];
  const near = loops.reduce((m, l, i) => (dist([l.x, l.y], end) < dist([loops[m].x, loops[m].y], end) ? i : m), 0);
  const l = loops[near];
  let leave: P2[] = [];
  let at = 0;
  let low = Infinity;
  for (let q = 0; q < Math.PI * 2; q += 0.03) {
    const way = fine(turnsBetween(onLoop(l, q), q - Math.PI / 2, end, Math.PI, JOIN_R));
    if (way.some((p) => Math.hypot(p[0] - l.x, p[1] - l.y) < l.r - 0.5)) continue;
    const len = lengthOf(way);
    if (len < low) [low, leave, at] = [len, way, q];
  }

  // Straight lines between neighbours: around the outside of all the terminals.
  const links: Link[] = [];
  const mid: P2 = [loops.reduce((a, o) => a + o.x, 0) / loops.length, loops.reduce((a, o) => a + o.y, 0) / loops.length];
  loops.forEach((a, i) =>
    loops.forEach((b, j) => {
      const d = dist([a.x, a.y], [b.x, b.y]);
      if (i === j || d > 2 * a.r + 20) return;
      // On the side where the loops go from a to b.
      const n: P2 = [-(b.y - a.y) / d, (b.x - a.x) / d];
      const inner = ((a.x + b.x) / 2 - mid[0]) * n[0] + ((a.y + b.y) / 2 - mid[1]) * n[1] < -1;
      if (inner) return;
      const t = Math.atan2(n[1], n[0]);
      links.push({ from: i, fa: t, to: j, ta: t, line: fine([onLoop(a, t), onLoop(b, t)]) });
    }),
  );

  const stands = shown.flatMap((tp, term) => {
    const gates = tp.sats.flatMap((s) => s.gates);
    const obs = obstaclesOf(tp, gates);
    return gates.filter((g) => g.visible).map((g) => ({ ...leadTo(tp, obs, { key: g.w.key, nx: g.nx, ny: g.ny, ga: g.ga }, planeAt(g.w)), term }));
  });
  return { loops, links, enter, leave, out: { loop: near, at }, stands };
}

/** Along the yellow lines from one place on a loop to another, always the way the arrows point. */
export function follow(r: Routes, from: { loop: number; at: number }, to: { loop: number; at: number }, seen: number[] = []): P2[] | null {
  const l = r.loops[from.loop];
  const arc = (b: number) => arcOf(l.x, l.y, l.r, from.at, from.at - mod(from.at - b));
  if (from.loop === to.loop) return arc(to.at);
  let best: P2[] | null = null;
  for (const k of r.links) {
    if (k.from !== from.loop || seen.includes(k.to)) continue;
    const rest = follow(r, { loop: k.to, at: k.ta }, to, [...seen, from.loop]);
    if (!rest) continue;
    const way = [...arc(k.fa), ...k.line, ...rest];
    if (!best || lengthOf(way) < lengthOf(best)) best = way;
  }
  return best;
}

/** From the runway to a stand, and back from it. */
export function wayIn(r: Routes, s: Stand): P2[] {
  return [...r.enter, ...(follow(r, { loop: 0, at: Math.PI }, { loop: s.term, at: s.at }) ?? []), ...s.line];
}
export function wayOut(r: Routes, s: Stand): { push: P2[]; taxi: P2[] } {
  return { push: [...s.line].reverse(), taxi: [...(follow(r, { loop: s.term, at: s.at }, { loop: r.out.loop, at: r.out.at }) ?? []), ...r.leave] };
}

/**
 * A stand for a visitor with plane `id`: the closest one to the gate `key` (or
 * to the last gate) that the plane can reach without touching anything.
 */
export function visitorStand(shown: TermPlace[], key: string | null, id: string): Stand {
  const all = shown.flatMap((tp, term) => tp.sats.filter((s) => s.sat.built).flatMap((s) => s.gates.filter((g) => g.visible).map((g) => ({ tp, term, s, g }))));
  const host = all.find((q) => q.g.w.key === key) ?? all[all.length - 1] ?? { tp: shown[0], term: 0, s: shown[0].sats[0], g: shown[0].sats[0].gates[0] };
  const { tp, term } = host;
  const obs = obstaclesOf(tp, tp.sats.flatMap((s) => s.gates.filter((g) => g.visible)));
  const from: P2 = [host.g.nx, host.g.ny];
  const spots = tp.sats
    .filter((s) => s.sat.built || s === host.s)
    .flatMap((s) => Array.from({ length: 64 }, (_, i) => host.g.ga + (i / 64) * Math.PI * 2).map((ga) => ({ key: "visitor", ga, nx: s.sx + Math.cos(ga) * NOSE, ny: s.sy + Math.sin(ga) * NOSE })))
    .map((s) => {
      const shape = planeShape(s.nx, s.ny, s.ga, id);
      return { s, far: dist(from, [s.nx, s.ny]), room: Math.min(...obs.planes.map((o) => planeGap(shape, o.shape)), ...obs.round.map((o) => roundGap(shape, o) + 1.2)) };
    })
    .sort((a, b) => a.far - b.far);
  let best: Stand | null = null;
  for (const { s, room } of spots) {
    if (room <= ROOM) continue;
    const lead = { ...leadTo(tp, obs, s, id), term };
    if (!best || lead.gap > best.gap) best = lead;
    if (lead.gap > ROOM) break;
  }
  if (best && best.gap > 0) return best;
  // No room at the satellites: it stops on the big line in front of the gate.
  const at = Math.atan2(host.g.ny - tp.hy, host.g.nx - tp.hx);
  return { key: "visitor", term, at, line: [onLoop(tp.loop, at)], gap: PASS };
}

/** How far a spot is from the yellow lines (exact up to 24 units). */
export function nearLines(lines: P2[][]): (x: number, y: number) => P2[] {
  const G = 24;
  const cells = new Map<string, P2[]>();
  for (const line of lines)
    line.forEach((p, i) => {
      if (i % 6 && i < line.length - 1) return;
      const [a, b] = [Math.floor(p[0] / G), Math.floor(p[1] / G)];
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) {
          const k = `${a + u},${b + v}`;
          const list = cells.get(k);
          if (list) list.push(p);
          else cells.set(k, [p]);
        }
    });
  return (x, y) => cells.get(`${Math.floor(x / G)},${Math.floor(y / G)}`) ?? [];
}
