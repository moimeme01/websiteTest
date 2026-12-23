/**
 * The land of an island: where it is, its coast, its beaches. Pure geometry, no drawing.
 *
 * Land is a "distance" field: below 0 = land, above = sea. The field starts
 * from what the airport needs (room for every satellite of the open terminals,
 * runways, taxiways) and the island's shape adds or cuts land around it.
 */
import { ISLANDS, type IslandShape, type Spot } from "@/config/islands";
import type { P2 } from "./iso";

export type IslandId = { shape: number; seed: number };
export type RunwayPlace = { x0: number; x1: number; y0: number; y1: number; along: "x" | "y" };
export type Contour = P2[];
export type Land = {
  shape: IslandShape;
  runways: RunwayPlace[];
  /** Taxiway between the runway and the apron. */
  link: number;
  /** Channel under the taxiway (strait islands): from y to y. */
  strait: [number, number] | null;
  tower: P2;
  /** Extra taxiways, as centre lines. */
  roads: [P2, P2][];
  coast: Contour[];
  beach: Contour[];
  foam: Contour[];
  shallow: Contour[];
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Field of the land: below 0 on land. */
  at: (x: number, y: number) => number;
  /** From a spot of the shape (config/islands.ts) to island units. */
  spot: (s: Spot) => P2;
};

export type Disc = { x: number; y: number; r: number };
const RUNWAY_HALF = 6;

/* ---------- Small maths ---------- */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** Capsule whose radius goes from r0 to r1. */
const capsule = (x: number, y: number, a: P2, b: P2, r0: number, r1: number) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) - (r0 + (r1 - r0) * t);
};
const rect = (x: number, y: number, r: RunwayPlace, grow: number) => {
  const dx = Math.max(r.x0 - x, x - r.x1);
  const dy = Math.max(r.y0 - y, y - r.y1);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - grow;
};
/** Smooth noise between -1 and 1. */
export function noise(x: number, y: number, seed: number) {
  const at = (i: number, j: number) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed + 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** Lines where a field crosses 0 (marching squares), as closed loops with the inside on the same hand. */
export function contours(f: (x: number, y: number) => number, box: { x0: number; y0: number; x1: number; y1: number }, step: number): Contour[] {
  const nx = Math.ceil((box.x1 - box.x0) / step) + 1;
  const ny = Math.ceil((box.y1 - box.y0) / step) + 1;
  const v = new Float32Array(nx * ny);
  // The border counts as outside, so every loop closes.
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = i === 0 || j === 0 || i === nx - 1 || j === ny - 1 ? 1 : f(box.x0 + i * step, box.y0 + j * step) || 1e-6;
  // Each crossed cell edge has an id; `next` goes from one crossing to the next around the land.
  const next = new Map<number, number>();
  const H = (i: number, j: number) => (j * nx + i) * 2;
  const V = (i: number, j: number) => (j * nx + i) * 2 + 1;
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = v[j * nx + i] < 0;
      const b = v[j * nx + i + 1] < 0;
      const c = v[(j + 1) * nx + i + 1] < 0;
      const d = v[(j + 1) * nx + i] < 0;
      const code = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (!code || code === 15) continue;
      const T = H(i, j);
      const B = H(i, j + 1);
      const L = V(i, j);
      const R = V(i + 1, j);
      const segs: Record<number, [number, number][]> = {
        1: [[T, L]], 2: [[R, T]], 3: [[R, L]], 4: [[B, R]], 5: [[T, L], [B, R]], 6: [[B, T]], 7: [[B, L]],
        8: [[L, B]], 9: [[T, B]], 10: [[R, T], [L, B]], 11: [[R, B]], 12: [[L, R]], 13: [[T, R]], 14: [[L, T]],
      };
      for (const [p, q] of segs[code]) next.set(p, q);
    }
  const point = (id: number): P2 => {
    const n = id >> 1;
    const i = n % nx;
    const j = Math.floor(n / nx);
    const m = id & 1 ? n + nx : n + 1;
    const t = v[n] / (v[n] - v[m]);
    return id & 1 ? [box.x0 + i * step, box.y0 + (j + t) * step] : [box.x0 + (i + t) * step, box.y0 + j * step];
  };
  const out: Contour[] = [];
  while (next.size) {
    const start = next.keys().next().value!;
    const loop: P2[] = [];
    let cur: number | undefined = start;
    while (cur !== undefined && next.has(cur)) {
      loop.push(point(cur));
      const n: number = next.get(cur)!;
      next.delete(cur);
      cur = n;
    }
    if (loop.length > 5) out.push(loop);
  }
  return out;
}

/* ---------- The land ---------- */

const cache = new Map<string, Land>();

/**
 * The island for `room` (circles that must be flat land: hubs, satellites and
 * their planes). `terminals`: how many are open.
 */
export function makeLand(id: IslandId, hub: P2, room: Disc[], terminals: number): Land {
  const key = JSON.stringify([id, hub, room.map((d) => [d.x, d.y, d.r].map(Math.round)), terminals]);
  const known = cache.get(key);
  if (known) return known;
  const land = build(id, hub, room, terminals);
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  cache.set(key, land);
  return land;
}

function build(id: IslandId, hub: P2, room: Disc[], terminals: number): Land {
  const shape = ISLANDS[((id.shape % ISLANDS.length) + ISLANDS.length) % ISLANDS.length];
  const seed = id.seed;
  const X0 = Math.min(...room.map((d) => d.x - d.r));
  const X1 = Math.max(...room.map((d) => d.x + d.r));
  const Y0 = Math.min(...room.map((d) => d.y - d.r));
  const Y1 = Math.max(...room.map((d) => d.y + d.r));

  /* Runways: the first behind the terminals. It gets longer with each terminal. */
  const ry = Y0 - (shape.strait ? 32 : 12);
  const first: RunwayPlace = { x0: X0 + 2, x1: Math.min(X1 - 2, X0 + 126 + (terminals - 1) * 50), y0: ry - RUNWAY_HALF, y1: ry + RUNWAY_HALF, along: "x" };
  const runways = [first];
  const roads: [P2, P2][] = [];
  const link = hub[0] - 25;
  if (terminals >= 2) {
    if (shape.second === "parallel") {
      const y = ry - 27;
      runways.push({ x0: first.x0 + 34, x1: first.x1 + 24, y0: y - RUNWAY_HALF, y1: y + RUNWAY_HALF, along: "x" });
      for (const x of [first.x0 + 42, first.x1 - 8]) roads.push([[x, ry], [x, y]]);
    } else {
      const x = X0 - 14;
      runways.push({ x0: x - RUNWAY_HALF, x1: x + RUNWAY_HALF, y0: ry + 16, y1: Math.min(Y1, ry + 170), along: "y" });
      roads.push([[x, ry + 20], [x, ry]], [[x, ry], [first.x0 + 4, ry]]);
    }
  }
  const tower: P2 = [link + 32, ry - 12];

  const bx0 = Math.min(X0, ...runways.map((r) => r.x0));
  const bx1 = Math.max(X1, ...runways.map((r) => r.x1));
  const by0 = Math.min(...runways.map((r) => r.y0));
  const by1 = Y1;
  const mx = (bx0 + bx1) / 2;
  const my = (by0 + by1) / 2;
  const spot = (s: Spot): P2 => {
    // Past the edges, distances stay the same whatever the size of the airport.
    const one = (u: number, mid: number, half: number) => mid + (Math.abs(u) <= 1 ? u * half : Math.sign(u) * (half + (Math.abs(u) - 1) * 76));
    return [one(s[0], mx, (bx1 - bx0) / 2), one(s[1], my, (by1 - by0) / 2)];
  };
  const caps = (list?: [Spot, Spot, number, number][]) => (list ?? []).map(([a, b, r0, r1]) => [spot(a), spot(b), r0, r1] as const);
  const extra = caps(shape.land);
  const bays = caps(shape.bays);
  const islets = (shape.islets ?? []).map(([at, r]) => ({ at: spot(at), r }));
  const grain = shape.grain ?? 34;
  const wobble = (x: number, y: number) => noise(x / grain, y / grain, seed) * 0.7 + noise(x / (grain * 0.42), y / (grain * 0.42), seed + 7) * 0.3;

  const sy0 = ry + RUNWAY_HALF + 6;
  const sy1 = Y0 - 3;
  const channel = (x: number, y: number) => {
    const mid = (sy0 + sy1) / 2 + Math.sin(x / 31 + seed) * 2 + ((x - link) / 90) ** 2 * 2;
    return 5.5 + Math.min(16, Math.abs(x - link) * 0.05) - Math.abs(y - mid);
  };

  const at = (x: number, y: number) => {
    // What the airport needs.
    let need = 1e9;
    for (const d of room) need = Math.min(need, Math.hypot(x - d.x, y - d.y) - d.r);
    let strip = 1e9;
    for (const r of runways) strip = Math.min(strip, rect(x, y, r, 0));
    for (const [a, b] of roads) strip = Math.min(strip, capsule(x, y, a, b, 4, 4));
    strip = Math.min(strip, Math.hypot(x - tower[0], y - tower[1]) - 4);
    const road = capsule(x, y, [link, ry], [link, hub[1] - 25], 6, 6);
    const w = wobble(x, y);
    // The shape: soft land around it, more land, bays.
    let f = smin(smin(need, strip, shape.strait ? 6 : 26), road, 16) - shape.margin;
    for (const [a, b, r0, r1] of extra) f = smin(f, capsule(x, y, a, b, r0, r1), 16);
    f -= w * shape.rough;
    for (const [a, b, r0, r1] of bays) f = Math.max(f, -capsule(x, y, a, b, r0, r1) - w * 2);
    f = Math.min(f, need - 2, strip - 4);
    if (shape.strait) f = Math.max(f, channel(x, y));
    else f = Math.min(f, road - 3);
    for (const i of islets) f = Math.min(f, Math.hypot(x - i.at[0], y - i.at[1]) - i.r - w * Math.min(8, i.r * 0.45));
    return f;
  };

  const all = [...extra.flatMap(([a, b, r0, r1]) => [{ p: a, r: r0 }, { p: b, r: r1 }]), ...islets.map((i) => ({ p: i.at, r: i.r }))];
  const pad = shape.margin + shape.rough + 14;
  const area = {
    x0: Math.min(bx0 - pad, ...all.map((a) => a.p[0] - a.r - 16)),
    x1: Math.max(bx1 + pad, ...all.map((a) => a.p[0] + a.r + 16)),
    y0: Math.min(by0 - pad, ...all.map((a) => a.p[1] - a.r - 16)),
    y1: Math.max(by1 + pad, ...all.map((a) => a.p[1] + a.r + 16)),
  };
  // Beaches: low sand in front of the land, on parts of the coast.
  const sand = (x: number, y: number) => {
    const b = shape.beach * 1.5 - 0.75 + noise(x / 27, y / 27, seed + 31);
    return at(x, y) - Math.max(0, Math.min(1, b * 3)) * 6;
  };
  const S = 2;
  const coast = contours(at, area, S);
  const beach = shape.beach > 0 ? contours((x, y) => sand(x, y) + 0.1, area, S) : [];
  const foam = contours((x, y) => sand(x, y) - 2, area, S);
  const shallow = contours((x, y) => sand(x, y) - 7 - noise(x / 14, y / 14, seed + 5) * 2.5, area, S);
  const pts = foam.flat();
  const box = { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) };
  return { shape, runways, link, strait: shape.strait ? [sy0 - 4, sy1 + 4] : null, tower, roads, coast, beach, foam, shallow, box, at, spot };
}
