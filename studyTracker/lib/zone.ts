/**
 * The friends' zone: one airport shared by everybody who studies at the same
 * time. By day it is a round terminal, in the evening planes park around a
 * campfire. Both have the same runway, taxiways and stands, so a plane follows
 * the same rules in both.
 *
 * Units: plane units (a plane of 14 units is 14 long). (0, 0) is the middle.
 *
 *          runway (planes land and take off towards -x)
 *   ───────────────────────────────────────────────
 *     │ W: way in                    E: way out │
 *     │            ring, one way                │
 *      ╲___________(     o     )_______________╱
 *
 * Nobody meets head-on: in by W, once around the ring, out by E. The sizes
 * below come from the biggest plane, so any plane passes behind any other.
 */
import { PLANE_MODELS, type PlaneModel } from "@/config/plane-models";
import type { Livery } from "@/config/airlines";
import { C, Iso, circle, drawPerson, drawPlane, drawText, drawTree, frame, mix, shade, withOutline, type P2, type RGB } from "./iso";
import { drawBuildings, drawFire, type Seat } from "./zone-center";
import { drawCastShadow, planeDoors } from "./plane";

export type ZoneKind = "terminal" | "camp";

/** The zone's place in a trip of the friends map, where the others are usernames. */
export const ZONE = "*zone";
/** The same for a private island. */
export const islandKey = (island: number | null) => (island === null ? ZONE : `${ZONE}:${island}`);
export const isIsland = (key: string) => key.startsWith(ZONE);

const ALL = Object.values(PLANE_MODELS).flat();
/** Longest plane, and widest wing (from the body's middle to its tip). */
const LONG = Math.max(...ALL.map((m) => m.length));
const WING = Math.max(...ALL.map((m) => m.wing.span));
/** Kept free between any two planes, on top of the biggest wings. */
const GAP = 6;
/** Turns on the taxiways, and into a stand. */
const TURN = 12;
const TURN_IN = 9;

export type ZonePlan = {
  gates: number;
  /** Where every nose stops, from the middle. */
  nose: number;
  /** Middle of the ring, of the two straight taxiways (x = ±ring) and of the runway (y). */
  ring: number;
  runway: { y: number; x0: number; x1: number; half: number };
  /** Angle of each stand, seen from the middle. */
  angles: number[];
};

/** Planes wait in the sky here, one above the other, until the runway is free. The same for every size of the zone. */
export const ZONE_HOLD = { x: -6, y: -62, r: 42 };

/** Room for `gates` planes (at least 4 stands' worth of space). */
export function zonePlan(gates: number): ZonePlan {
  const n = Math.max(4, gates);
  // Wing tips of neighbours must not touch: the more gates, the wider the circle.
  const nose = Math.max(18, (WING + GAP / 2) / Math.sin(Math.PI / n) - LONG * 0.42);
  const ring = nose + LONG + WING + GAP;
  const y = -(ring + WING * 2 + GAP + 1);
  const angles = Array.from({ length: n }, (_, i) => 0.16 + (i * Math.PI * 2) / n);
  return { gates: n, nose, ring, runway: { y, x0: -ring - 28, x1: ring + 28, half: 6 }, angles };
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number): P2[] => {
  const n = Math.max(3, Math.ceil((Math.abs(a1 - a0) * r) / 0.6));
  return Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(a0 + ((a1 - a0) * i) / n) * r, cy + Math.sin(a0 + ((a1 - a0) * i) / n) * r] as P2);
};
const turnIn = (z: ZonePlan) => Math.asin(TURN_IN / (z.ring - TURN_IN));

/** From the ring to the stand of `gate`: the middle of a plane of this length. Backwards, it is the push-back. */
function leadIn(z: ZonePlan, gate: number, length: number): P2[] {
  const a = z.angles[gate];
  const d = turnIn(z);
  const c: P2 = [Math.cos(a + d) * (z.ring - TURN_IN), Math.sin(a + d) * (z.ring - TURN_IN)];
  const far = Math.sqrt((z.ring - TURN_IN) ** 2 - TURN_IN ** 2);
  const stop = z.nose + length / 2;
  return [...arc(c[0], c[1], TURN_IN, a + d, a - Math.PI / 2), ...[far, stop].map((r) => [Math.cos(a) * r, Math.sin(a) * r] as P2)];
}

/** Landing: along the runway, in by W, around the ring, into the stand. */
export function zoneArrival(z: ZonePlan, gate: number, length: number): { touch: P2; roll: P2[]; taxi: P2[] } {
  const y = z.runway.y;
  const touch: P2 = [z.runway.x1 - 30, y];
  const exit: P2 = [-z.ring + TURN, y];
  let to = z.angles[gate] + turnIn(z);
  while (to > Math.PI - 0.02) to -= Math.PI * 2;
  return { touch, roll: [touch, exit], taxi: [exit, ...arc(exit[0], y + TURN, TURN, -Math.PI / 2, -Math.PI), ...arc(0, 0, z.ring, Math.PI, to), ...leadIn(z, gate, length).slice(1)] };
}

/** Leaving: pushed back onto the ring, on around it, out by E and onto the runway. */
export function zoneDeparture(z: ZonePlan, gate: number, length: number): { push: P2[]; taxi: P2[]; roll: P2[] } {
  const y = z.runway.y;
  const push = leadIn(z, gate, length).reverse();
  const from = z.angles[gate] + turnIn(z);
  let to = 0;
  while (to > from) to -= Math.PI * 2;
  const line: P2 = [z.ring - TURN, y];
  return { push, taxi: [...arc(0, 0, z.ring, from, to), ...arc(line[0], y + TURN, TURN, 0, -Math.PI / 2)], roll: [line, [z.runway.x0 + 14, y]] };
}

/* ---------- Drawing: things that stand up, as pictures sorted by depth ---------- */

export type Sprite = { canvas: HTMLCanvasElement; /** Where (x, y, 0) is in the picture. */ cx: number; cy: number };
export type ZoneThing = { x: number; y: number; depth: number; sprite: (t: number) => Sprite };

/** Draw something of radius r and height h around (x, y) in its own picture. */
export function sprite(x: number, y: number, r: number, h: number, k: number, draw: (s: Iso) => void, old?: Sprite): Sprite {
  const w = Math.ceil(r * 2.9 * k) + 6;
  const hh = Math.ceil((r * 1.45 + h) * k) + 6;
  const canvas = old?.canvas ?? document.createElement("canvas");
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== hh) canvas.height = hh;
  const c = canvas.getContext("2d")!;
  if (old) c.clearRect(0, 0, w, hh);
  const cx = Math.round(w / 2);
  const cy = Math.round(hh - r * 0.725 * k - 3);
  draw(new Iso(c, cx - (x - y) * k, cy - ((x + y) / 2) * k, k));
  return { canvas, cx, cy };
}

const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const pr = (s: Iso, pts: P2[], z0: number, z1: number, c: RGB) => s.prism(pts, z0, z1, c, shade(c, 0.86), shade(c, 0.7));

type Tones = { sea: RGB; sand: RGB; grass: RGB; grass2: RGB; earthL: RGB; earthR: RGB; asphalt: RGB; runway: RGB; apron: RGB; joint: RGB; white: RGB; yellow: RGB; red: RGB };
const DAY: Tones = { sea: [92, 178, 196], sand: [236, 214, 160], grass: [118, 190, 104], grass2: [104, 176, 94], earthL: [134, 98, 66], earthR: [104, 74, 50], asphalt: [112, 118, 128], runway: [78, 83, 92], apron: [168, 173, 179], joint: [156, 161, 168], white: [245, 245, 240], yellow: [250, 210, 60], red: [206, 74, 58] };
const NIGHT: Tones = { sea: [24, 52, 82], sand: [92, 92, 108], grass: [44, 78, 76], grass2: [38, 69, 70], earthL: [52, 48, 60], earthR: [38, 36, 48], asphalt: [54, 62, 82], runway: [38, 44, 62], apron: [58, 92, 82], joint: [50, 82, 76], white: [196, 204, 224], yellow: [206, 170, 66], red: [150, 70, 76] };
export const zoneTones = (kind: ZoneKind) => (kind === "camp" ? NIGHT : DAY);

/** Outline of the land: the runway's strip and the circle of the taxiway, joined. `m`: margin. */
export function zoneLand(z: ZonePlan, m: number): P2[] {
  const pts: P2[] = [...circle(0, 0, z.ring + WING + 9 + m, 96)];
  const R = 10 + m;
  for (const [x, y] of [[z.runway.x0 - 2, z.runway.y - 5], [z.runway.x1 + 2, z.runway.y - 5], [z.runway.x0 - 2, z.runway.y + 9], [z.runway.x1 + 2, z.runway.y + 9]] as P2[]) pts.push(...circle(x, y, R, 20));
  // Convex hull.
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]) => {
    const h: P2[] = [];
    for (const p of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Everything flat. */
export function zoneGround(z: ZonePlan, kind: ZoneKind, k: number): { canvas: HTMLCanvasElement; ox: number; oy: number } {
  const T = zoneTones(kind);
  const night = kind === "camp";
  const sand = zoneLand(z, 6);
  const us = sand.map(([x, y]) => x - y);
  const vs = sand.map(([x, y]) => (x + y) / 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((Math.max(...us) - Math.min(...us) + 4) * k);
  canvas.height = Math.ceil((Math.max(...vs) - Math.min(...vs) + 9) * k);
  const ox = Math.round((2 - Math.min(...us)) * k);
  const oy = Math.round((2 - Math.min(...vs)) * k);
  const c = canvas.getContext("2d")!;
  const s = new Iso(c, ox, oy, k);
  const ry = z.runway.y;

  s.flat(zoneLand(z, 6), -4.6, mix(T.sea, [255, 255, 255], night ? 0.12 : 0.45));
  s.prism(zoneLand(z, 4), -4.6, -3.2, T.sand, shade(T.sand, 0.86), shade(T.sand, 0.76));
  s.prism(zoneLand(z, 0), -3.2, 0, T.grass, T.earthL, T.earthR);
  c.save();
  c.beginPath();
  zoneLand(z, -0.5).forEach(([x, y]) => c.lineTo(...s.p(x, y)));
  c.clip();
  // Mown stripes and tufts.
  for (let i = -20; i < 20; i += 2) s.flat([[i * 6, -140], [i * 6 + 6, -140], [i * 6 + 6, 120], [i * 6, 120]], 0.005, T.grass2);
  for (let i = 0; i < 2600; i++) s.px((rnd(i, 1) - 0.5) * 210, -110 + rnd(i, 2) * 190, 0.01, i % 5 ? 1 : 2, 1, i % 2 ? shade(T.grass, 0.88) : mix(T.grass, [255, 255, 190], 0.16));
  c.restore();

  /* Taxiways: dark border, then asphalt. One shape, so there are no seams. */
  const W = 5;
  const way = (w: number, col: RGB, h: number) => {
    const strip = (x0: number, y0: number, x1: number, y1: number) => s.flat([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], h, col);
    for (const sg of [-1, 1]) {
      strip(sg * z.ring - w, ry, sg * z.ring + w, 0);
      // The curve to the runway, towards the middle.
      const cx = sg * (z.ring - TURN);
      const a = sg < 0 ? [-Math.PI, -Math.PI / 2] : [-Math.PI / 2, 0];
      s.flat([...arc(cx, ry + TURN, TURN + w, a[0], a[1]), ...arc(cx, ry + TURN, Math.max(0.1, TURN - w), a[1], a[0])], h, col);
    }
    const n = 120;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1.06) / n) * Math.PI * 2];
      s.flat([[Math.cos(a) * (z.ring - w), Math.sin(a) * (z.ring - w)], [Math.cos(b) * (z.ring - w), Math.sin(b) * (z.ring - w)], [Math.cos(b) * (z.ring + w), Math.sin(b) * (z.ring + w)], [Math.cos(a) * (z.ring + w), Math.sin(a) * (z.ring + w)]], h, col);
    }
  };
  const apronR = z.nose + LONG + 2.5;
  way(W + 0.7, shade(T.asphalt, 0.82), 0.015);
  if (!night) s.flat(circle(0, 0, apronR + 0.5, 96), 0.016, shade(T.apron, 0.86));
  way(W, T.asphalt, 0.02);
  // The way in and out of each stand.
  for (const a of z.angles) {
    const g = z.angles.indexOf(a);
    const line = leadIn(z, g, LONG);
    const wide = (w: number, col: RGB, h: number) => {
      for (let i = 1; i < line.length; i++) {
        const [p, q] = [line[i - 1], line[i]];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const [nx, ny] = [(-(q[1] - p[1]) / l) * w, ((q[0] - p[0]) / l) * w];
        s.flat([[p[0] - nx, p[1] - ny], [q[0] - nx, q[1] - ny], [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]], h, col);
        s.flat(circle(q[0], q[1], w, 14), h, col);
      }
    };
    wide(4.4, T.asphalt, 0.021);
  }
  // Apron (day), or a mown circle with pads (night).
  if (!night) {
    s.flat(circle(0, 0, apronR, 96), 0.024, T.apron);
    for (let r = z.nose + 2; r < apronR; r += 5) for (let i = 0; i < 90; i++) { const [a, b] = [(i / 90) * 6.2832, ((i + 1) / 90) * 6.2832]; s.flat([[Math.cos(a) * r, Math.sin(a) * r], [Math.cos(b) * r, Math.sin(b) * r], [Math.cos(b) * (r + 0.12), Math.sin(b) * (r + 0.12)], [Math.cos(a) * (r + 0.12), Math.sin(a) * (r + 0.12)]], 0.025, T.joint); }
    for (let i = 0; i < 48; i++) s.flat(frame(0, 0, (i / 48) * 6.2832).rect(z.nose - 1, apronR, -0.05, 0.05), 0.025, T.joint);
    for (let i = 0; i < 900; i++) { const [a, r] = [rnd(i, 3) * 6.2832, Math.sqrt(rnd(i, 4)) * apronR]; s.px(Math.cos(a) * r, Math.sin(a) * r, 0.026, 1, 1, i % 3 ? T.joint : mix(T.apron, [255, 255, 255], 0.25)); }
  } else {
    s.flat(circle(0, 0, apronR - 2, 96), 0.022, mix(T.grass, T.apron, 0.6));
    for (let i = 0; i < 1500; i++) { const [a, r] = [rnd(i, 3) * 6.2832, Math.sqrt(rnd(i, 4)) * (apronR - 2)]; s.px(Math.cos(a) * r, Math.sin(a) * r, 0.026, 1, 1, i % 2 ? T.joint : mix(T.apron, [255, 240, 180], 0.16)); }
    for (const a of z.angles) { const f = frame(0, 0, a); s.flat(f.rect(z.nose - 2, apronR + 3, -4, 4), 0.023, mix(T.asphalt, T.apron, 0.35)); }
  }

  /* Runway */
  const { x0, x1, half } = z.runway;
  const rect = (a: number, b: number, d: number, e: number, h: number, col: RGB) => s.flat([[a, ry + d], [b, ry + d], [b, ry + e], [a, ry + e]], h, col);
  rect(x0 - 1, x1 + 1, -half - 1, half + 1, 0.03, shade(T.runway, 0.84));
  rect(x0, x1, -half, half, 0.032, T.runway);
  for (let i = 0; i < 500; i++) s.px(x0 + rnd(i, 7) * (x1 - x0), ry + (rnd(i, 8) - 0.5) * 11, 0.033, 2, 1, shade(T.runway, i % 2 ? 0.93 : 1.08));
  for (const y of [-half + 0.5, half - 0.75]) rect(x0 + 1, x1 - 1, y, y + 0.25, 0.034, T.white);
  for (let x = x0 + 20; x < x1 - 20; x += 7) rect(x, x + 3.8, -0.2, 0.2, 0.034, T.white);
  for (const [a, b] of [[x0 + 2, x0 + 8], [x1 - 8, x1 - 2]]) for (let j = 0; j < 8; j++) if (j !== 3.5) rect(a, b, -4.9 + j * 1.3, -4.2 + j * 1.3, 0.034, T.white);
  for (const x of [x1 - 24, x0 + 21]) for (const y of [-3.4, 2.4]) rect(x, x + 4, y, y + 1, 0.034, T.white);
  // Tyre marks where planes touch down.
  for (let i = 0; i < 26; i++) { const x = x1 - 46 + rnd(i, 9) * 14; const y = (i % 2 ? -0.9 : 0.6) + rnd(i, 10) * 0.4; rect(x, x + 3 + rnd(i, 11) * 3, y, y + 0.14, 0.033, shade(T.runway, 0.72)); }
  // Runway number, painted across it.
  const digit = (txt: string, x: number, dir: 1 | -1) => {
    const F: Record<string, string> = { "0": "111101101101111", "9": "111101111001111", "2": "111001111100111", "7": "111001001001001" };
    [...txt].forEach((ch, n) => [...F[ch]].forEach((on, i) => {
      if (on !== "1") return;
      const [cx, cy] = [n * 4 + (i % 3) - 3, Math.floor(i / 3) - 2];
      const X = x - cy * 0.9 * dir, Y = cx * 0.62 * dir;
      rect(X - 0.45, X + 0.45, Y - 0.3, Y + 0.33, 0.035, T.white);
    }));
  };
  digit("27", x1 - 13, -1);
  digit("09", x0 + 13, 1);

  /* Yellow lines: exactly the routes planes follow. */
  const line = (pts: P2[], w = 0.13, col = T.yellow) => {
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.01) continue;
      const [nx, ny] = [(-(q[1] - p[1]) / l) * w, ((q[0] - p[0]) / l) * w];
      s.flat([[p[0] - nx, p[1] - ny], [q[0] - nx, q[1] - ny], [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]], 0.04, col);
    }
  };
  line(arc(0, 0, z.ring, 0, Math.PI * 2));
  line([...arc(-z.ring + TURN, ry + TURN, TURN, -Math.PI / 2, -Math.PI), [-z.ring, 0]]);
  line([[z.ring, 0], ...arc(z.ring - TURN, ry + TURN, TURN, 0, -Math.PI / 2)]);
  z.angles.forEach((a, i) => {
    line(leadIn(z, i, 4));
    // T where the nose wheel stops, and the red lines that keep trucks away from the wings.
    const f = frame(0, 0, a);
    s.flat(f.rect(z.nose + 1.4, z.nose + 1.7, -1.5, 1.5), 0.04, T.yellow);
    for (const b of [-WING - 0.6, WING + 0.6]) for (let r = z.nose + 5; r < apronR - 3; r += 1.6) s.flat(f.rect(r, r + 1, b - 0.07, b + 0.07), 0.04, T.red);
  });
  // Hold here before the runway: two full lines and two dashed ones.
  for (const sg of [-1, 1]) {
    const x = sg * z.ring;
    const y = ry + half + 11;
    for (const d of [0, 0.5]) s.flat([[x - W, y + d], [x + W, y + d], [x + W, y + d + 0.2], [x - W, y + d + 0.2]], 0.045, T.yellow);
    for (const d of [-1, -0.5]) for (let i = 0; i < 6; i++) s.flat([[x - W + i * 1.7, y + d], [x - W + i * 1.7 + 0.9, y + d], [x - W + i * 1.7 + 0.9, y + d + 0.2], [x - W + i * 1.7, y + d + 0.2]], 0.045, T.yellow);
  }
  // One-way arrows on the ring.
  for (const a of [2.55, 1.0, -0.75, -2.35]) {
    const [x, y] = [Math.cos(a) * z.ring, Math.sin(a) * z.ring];
    const f = frame(x, y, a - Math.PI / 2);
    s.flat(f.rect(-2.2, 0.6, 2, 2.5), 0.04, T.white);
    s.flat([f.at(0.6, 1.3), f.at(2.4, 2.25), f.at(0.6, 3.2)], 0.04, T.white);
  }

  /* Lights along the ways */
  const dot = (x: number, y: number, col: RGB, big = false) => {
    if (night) {
      const [u, v] = s.p(x, y, 0.1);
      const g = c.createRadialGradient(u, v, 0, u, v, k * (big ? 1.6 : 1.1));
      g.addColorStop(0, `rgba(${col.join(",")},.6)`);
      g.addColorStop(1, `rgba(${col.join(",")},0)`);
      c.fillStyle = g;
      c.fillRect(u - k * 2, v - k * 2, k * 4, k * 4);
    }
    s.px(x, y, 0.15, night ? 3 : 2, 2, night ? mix(col, [255, 255, 255], 0.45) : col);
  };
  for (let x = x0; x <= x1 + 0.1; x += 6) for (const d of [-half - 0.6, half + 0.6]) if (Math.abs(Math.abs(x) - z.ring) > 6 || d < 0) dot(x, ry + d, [255, 226, 140], true);
  for (let d = -5; d <= 5; d += 1.7) dot(x1 + 0.7, ry + d, [90, 230, 130]), dot(x0 - 0.7, ry + d, [255, 80, 70]);
  const BLUE: RGB = [84, 130, 255];
  for (const sg of [-1, 1]) for (let y = ry + half + 8; y < -6; y += 6) for (const d of [-W - 0.2, W + 0.2]) dot(sg * z.ring + d, y, BLUE);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    dot(Math.cos(a) * (z.ring + W + 0.2), Math.sin(a) * (z.ring + W + 0.2), BLUE);
  }
  if (night) {
    // Green lights show the way.
    const all = [...arc(-z.ring + TURN, ry + TURN, TURN, -Math.PI / 2, -Math.PI), ...arc(0, 0, z.ring, Math.PI, -Math.PI)];
    for (let y = ry + TURN; y < 0; y += 4) dot(-z.ring, y, [70, 220, 130]), dot(z.ring, y, [70, 220, 130]);
    all.forEach((p, i) => i % 7 === 0 && dot(p[0], p[1], [70, 220, 130]));
  }

  if (night) {
    // The light of the fire on the grass.
    const [u, v] = s.p(0, 0);
    c.save();
    c.translate(u, v);
    c.scale(1, 0.5);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, z.nose * 1.75 * k * 1.41);
    g.addColorStop(0, "rgba(255,190,90,.62)");
    g.addColorStop(0.35, "rgba(250,150,70,.3)");
    g.addColorStop(1, "rgba(240,120,60,0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, z.nose * 2.6 * k, 0, 7);
    c.fill();
    c.restore();
  } else {
    // Service road around the terminal; the buildings stand in a garden.
    const r = z.nose - 3.4;
    s.flat(circle(0, 0, r + 1.5, 64), 0.05, [92, 97, 106]);
    s.flat(circle(0, 0, r - 2.6, 64), 0.052, [222, 212, 188]);
    s.flat(circle(0, 0, r - 3.1, 64), 0.053, [118, 184, 98]);
    for (let i = 0; i < r * r * 1.6; i++) { const [a, q] = [rnd(i, 21) * 6.2832, Math.sqrt(rnd(i, 22)) * (r - 3.4)]; s.px(Math.cos(a) * q, Math.sin(a) * q, 0.054, 2, 1, i % 5 ? [102, 168, 86] : [236, 214, 130]); }
    s.flat(circle(0, 0, 6, 48), 0.055, [222, 212, 188]);
    for (let i = 0; i < 40; i += 2) { const [a, b] = [(i / 40) * 6.2832, ((i + 1) / 40) * 6.2832]; s.flat([[Math.cos(a) * r, Math.sin(a) * r], [Math.cos(b) * r, Math.sin(b) * r], [Math.cos(b) * (r + 0.16), Math.sin(b) * (r + 0.16)], [Math.cos(a) * (r + 0.16), Math.sin(a) * (r + 0.16)]], 0.055, T.white); }
  }
  return { canvas, ox, oy };
}

/* ---------- The plane ---------- */

/** A plane with its middle at the sprite's point, for any heading. `night`: darker, with its lights on. */
export function planeSprite(m: PlaneModel, livery: Livery, heading: number, k: number, night: boolean): { body: Sprite; shade: Sprite } {
  const ang = heading + Math.PI;
  const R = Math.max(m.length / 2, m.wing.span) + 2;
  const nx = (-Math.cos(ang) * m.length) / 2;
  const ny = (-Math.sin(ang) * m.length) / 2;
  const body = sprite(0, 0, R, m.height + 6, k, (s) => {
    withOutline(s, { x0: -R, x1: R, y0: -R, y1: R, z0: -0.5, z1: m.height + 6 }, (l) => drawPlane(l, nx, ny, ang, m, { livery, noText: true }), night ? [16, 20, 38] : undefined);
    if (night) {
      const c = s.ctx;
      c.globalCompositeOperation = "source-atop";
      c.fillStyle = "rgba(22,30,74,.5)";
      c.fillRect(0, 0, c.canvas.width, c.canvas.height);
      c.globalCompositeOperation = "source-over";
    }
  });
  const shadow = sprite(0, 0, R, 1, k, (s) => drawCastShadow(s, nx, ny, ang, m, 0, [-99, -99, 99, 99]));
  return { body, shade: shadow };
}

/* ---------- Buildings and people ---------- */

const outlined = (s: Iso, x: number, y: number, r: number, h: number, draw: (l: Iso) => void, night = false) => withOutline(s, { x0: x - r, y0: y - r, x1: x + r, y1: y + r, z0: 0, z1: h }, draw, night ? [18, 20, 36] : undefined);

/** The glass corridor from the terminal to the door of the plane. `dock`: 0 pulled back, 1 on the door. */
function drawBridge(pen: Iso, z: ZonePlan, a: number, m: PlaneModel, dock: number, grow = 1) {
  // It rises from the ground together with the building.
  const s = grow < 1 ? (Object.create(pen) as Iso) : pen;
  if (grow < 1) s.p = (x, y, h = 0) => pen.p(x, y, h * grow);
  const f = frame(0, 0, a);
  const door = planeDoors(m).main[0];
  const fw = m.width / 2;
  const end = z.nose + door.a;
  const b = fw + 4;
  const fl = Math.max(1.5, door.sill);
  const W: RGB = [232, 236, 242];
  const leg = (r: number, q: number) => pr(s, f.rect(r - 0.22, r + 0.22, q - 0.22, q + 0.22), 0, fl, [150, 156, 166]);
  const tube = (pts: P2[], glass: [P2, P2][]) => {
    s.prism(pts, fl - 0.1, fl + 1.5, W, [196, 206, 220], [170, 182, 198]);
    for (const [p, q] of glass) s.poly([[p[0], p[1], fl + 0.45], [q[0], q[1], fl + 0.45], [q[0], q[1], fl + 1.15], [p[0], p[1], fl + 1.15]], [92, 140, 184]);
  };
  const near = b - 0.75 - (b - 0.75 - fw - 0.15) * dock;
  const parts: { d: number; f: () => void }[] = [
    { d: f.at((z.nose - 6.6 + end) / 2, b).reduce((p, q) => p + q), f: () => { leg(z.nose - 2, b); leg(end - 0.6, b); const side = -Math.sin(a) + Math.cos(a) > 0 ? b + 0.76 : b - 0.76; tube(f.rect(z.nose - 6.8, end + 1, b - 0.75, b + 0.75), [[f.at(z.nose - 6, side), f.at(end + 0.6, side)]]); } },
    { d: f.at(end, (near + b) / 2).reduce((p, q) => p + q), f: () => { const e = Math.cos(a) + Math.sin(a) > 0 ? end + 0.86 : end - 0.86; tube(f.rect(end - 0.85, end + 0.85, near, b - 0.6), [[f.at(e, near + 0.3), f.at(e, b - 0.9)]]); s.prism(f.rect(end - 1, end + 1, near, near + 0.5), fl - 0.2, fl + 1.7, [74, 80, 92], [62, 68, 80], [50, 55, 66]); } },
  ];
  parts.sort((p, q) => p.d - q.d).forEach((p) => p.f());
}

/** A service truck seen from its middle. */
function truck(s: Iso, x: number, y: number, ang: number, c: RGB, kind: number) {
  const f = frame(x, y, ang);
  s.flat(f.rect(-1.9, 2.1, -0.8, 1.1), 0.06, [128, 133, 140]);
  for (const a of [-1.2, 1.2]) for (const b of [-0.75, 0.75]) pr(s, f.rect(a - 0.32, a + 0.32, b - 0.1, b + 0.1), 0, 0.6, [36, 36, 42]);
  pr(s, f.rect(-1.9, 1.9, -0.75, 0.75), 0.3, 0.75, [70, 76, 88]);
  const parts = [{ a: -0.6, g: () => (kind ? s.prism(f.rect(-1.8, 0.7, -0.7, 0.7), 0.75, 1.9, mix(c, [255, 255, 255], 0.12), shade(c, 0.9), shade(c, 0.74)) : s.prism(Array.from({ length: 12 }, (_, i) => f.at(-0.55 + Math.cos((i / 12) * 6.2832) * 1.25, Math.sin((i / 12) * 6.2832) * 0.7)), 0.75, 1.8, mix(c, [255, 255, 255], 0.12), shade(c, 0.9), shade(c, 0.74))) }, { a: 1.3, g: () => { pr(s, f.rect(0.85, 1.9, -0.7, 0.7), 0.75, 1.3, [236, 236, 232]); pr(s, f.rect(0.9, 1.7, -0.62, 0.62), 1.3, 1.85, [74, 104, 134]); } }];
  parts.sort((p, q) => f.at(p.a, 0).reduce((u, v) => u + v) - f.at(q.a, 0).reduce((u, v) => u + v)).forEach((p) => p.g());
}

/** What tells two paint jobs apart. */
const wears = (l: Livery) => Object.values(l.colors).join("") + l.airline.logo + (l.skin ? JSON.stringify(l.skin) : "");

export type ZoneGuest = { gate: number; model: PlaneModel; livery: Livery; /** 0–1: trucks at the plane, bridge on the door. */ served: number; /** The plane itself stands there (otherwise it is on its way). */ here: boolean; /** Colour of the shirt, by the fire. */ shirt?: RGB; hair?: RGB; /** 0 at the plane, 1 on the rug. */ walk?: number; /** The colour of this person everywhere. */ color: RGB; /** Its plane has touched the runway and not left it: the building and the fire count this person. */ down: boolean };

/** Seconds for the building or the fire to grow by one person. */
const GROW_S = 2.8;

/** Everything that stands on the zone; the moving plane goes between them by depth. */
export function zoneThings(z: ZonePlan, kind: ZoneKind, k: number, guests: () => ZoneGuest[]): (t: number) => ZoneThing[] {
  const night = kind === "camp";
  const fixed: ZoneThing[] = [];
  const still = (x: number, y: number, r: number, h: number, draw: (s: Iso) => void, d = 0) => {
    const sp = sprite(x, y, r, h, k, (s) => {
      draw(s);
      if (night) {
        const c = s.ctx;
        c.globalCompositeOperation = "source-atop";
        // Darker, and warm on the side of the fire.
        c.fillStyle = `rgba(16,26,66,${Math.hypot(x, y) < z.nose + 3 ? 0.22 : 0.52})`;
        c.fillRect(0, 0, c.canvas.width, c.canvas.height);
        c.globalCompositeOperation = "source-over";
      }
    });
    fixed.push({ x, y, depth: x + y + d, sprite: () => sp });
  };
  const land = zoneLand(z, -4);
  const inside = (x: number, y: number) => land.every((p, i) => { const q = land[(i + 1) % land.length]; return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= 0; });
  /** Free of planes: outside the ring's wings, the straights and the runway. */
  const free = (x: number, y: number) => inside(x, y) && Math.hypot(x, y) > z.ring + WING + 2.5 && (Math.abs(Math.abs(x) - z.ring) > WING + 2.5 || y > 0) && y > z.runway.y + WING + 5;
  for (let i = 0; i < 900; i++) {
    const [x, y] = [(rnd(i, 31) - 0.5) * (z.ring + 60) * 2, z.runway.y + rnd(i, 32) * (z.ring * 2 + 70)];
    if (!free(x, y) || fixed.some((o) => Math.hypot(o.x - x, o.y - y) < 4) || rnd(Math.round(x / 14), Math.round(y / 14) + 60) < 0.42) continue;
    still(x, y, 2, 7, (s) => drawTree(s, x, y, rnd(i, 33)));
  }
  // Signs of the taxiways.
  const sign = (x: number, y: number, text: string, bg: RGB, fg: RGB) => still(x, y, 2.6, 3, (s) => {
    const w = text.length * 0.62 + 0.5;
    s.cube(x - w / 2 + 0.2, y - 0.06, x - w / 2 + 0.35, y + 0.06, 0, 0.7, [70, 74, 84]);
    s.cube(x + w / 2 - 0.35, y - 0.06, x + w / 2 - 0.2, y + 0.06, 0, 0.7, [70, 74, 84]);
    s.cube(x - w / 2, y - 0.14, x + w / 2, y + 0.14, 0.6, 2, bg);
    drawText(s.ctx, text, ...s.p(x, y + 0.15, 1.3), fg, 1, 0.5);
  });
  sign(-z.ring + WING + 2.5, z.runway.y + 15, "W 27", [200, 55, 45], [255, 255, 255]);
  sign(z.ring - WING - 2.5, z.runway.y + 15, "E 27", [200, 55, 45], [255, 255, 255]);
  // Windsock and approach lights.
  {
    const [x, y] = [0, z.runway.y + WING + 5];
    still(x, y, 3, 7, (s) => {
      s.cube(x - 0.1, y - 0.1, x + 0.1, y + 0.1, 0, 5.6, [220, 222, 226]);
      for (let i = 0; i < 4; i++) s.poly([[x - i * 0.8, y, 5.5 - i * 0.12], [x - i * 0.8 - 0.8, y, 5.4 - i * 0.12], [x - i * 0.8 - 0.8, y, 4.75 + i * 0.05], [x - i * 0.8, y, 4.6 + i * 0.05]], i % 2 ? [250, 250, 246] : [236, 110, 44]);
    });
  }

  const cache = new Map<string, Sprite>();
  const keep = (key: string, make: (old?: Sprite) => Sprite) => { let s = cache.get(key); if (!s) { s = make(); cache.set(key, s); } return s; };
  let moving: Sprite | undefined;
  let last = -1;

  if (night) {
    const R = z.nose;
    // Poles with a string of lights all around, between the noses.
    const N = z.gates;
    const poles = z.angles.map((a) => { const b = a + Math.PI / N; return [Math.cos(b) * (R - 1), Math.sin(b) * (R - 1)] as P2; });
    poles.forEach(([x, y]) => still(x, y, 1, 9, (s) => { s.cube(x - 0.14, y - 0.14, x + 0.14, y + 0.14, 0, 8, [130, 92, 62]); s.cube(x - 0.4, y - 0.4, x + 0.4, y + 0.4, 0, 0.35, [120, 116, 112]); }));
    poles.forEach((p, i) => {
      const q = poles[(i + 1) % N];
      const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const r = Math.hypot(p[0] - q[0], p[1] - q[1]) / 2;
      const sp = sprite(mx, my, r, 9, k, (s) => {
        for (let j = 0; j <= 60; j++) {
          const e = j / 60;
          const [x, y, h] = [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, 7.8 - Math.sin(e * Math.PI) * 1.5];
          s.px(x, y, h, 3, 1, [28, 26, 40]);
          if (j % 5 === 0 && j && j < 60) {
            const [u, v] = s.p(x, y, h - 0.35);
            const g = s.ctx.createRadialGradient(u, v, 0, u, v, k * 0.9);
            g.addColorStop(0, "rgba(255,214,120,.65)");
            g.addColorStop(1, "rgba(255,190,90,0)");
            s.ctx.fillStyle = g;
            s.ctx.fillRect(u - k, v - k, k * 2, k * 2);
            s.px(x, y, h - 0.35, 3, 4, [255, 240, 190]);
          }
        }
      });
      // High above everything: planes roll under it only in front of their own stand, and stop before it.
      fixed.push({ x: mx, y: my, depth: mx + my + 1, sprite: () => sp });
    });
    // Two tents and a telescope at the edge of the light.
    const tent = (x: number, y: number, col: RGB) => still(x, y, 2.6, 4, (s) => outlined(s, x, y, 2.6, 4, (l) => {
      l.poly([[x - 1.9, y - 1.4, 0], [x + 1.9, y - 1.4, 0], [x + 1.9, y, 2.5], [x - 1.9, y, 2.5]], shade(col, 0.8));
      l.poly([[x - 1.9, y + 1.4, 0], [x + 1.9, y + 1.4, 0], [x + 1.9, y, 2.5], [x - 1.9, y, 2.5]], col);
      l.poly([[x + 1.9, y - 1.4, 0], [x + 1.9, y + 1.4, 0], [x + 1.9, y, 2.5]], shade(col, 0.66));
      l.poly([[x + 1.92, y - 0.6, 0], [x + 1.92, y + 0.6, 0], [x + 1.92, y, 1.9]], [255, 206, 120]);
    }, true));
    const ta = z.angles[2] + Math.PI / N;
    tent(Math.cos(ta) * (R - 5) - 1, Math.sin(ta) * (R - 5) - 1, [216, 120, 62]);
    const tb = z.angles[3 % N] + Math.PI / N;
    tent(Math.cos(tb) * (R - 4.6), Math.sin(tb) * (R - 4.6), [74, 128, 176]);
    for (const a of [0.9, 2.5, 4.1, 5.7]) { const [x, y] = [Math.cos(a) * 4.9, Math.sin(a) * 4.9]; still(x, y, 1.6, 2, (s) => { const f = frame(x, y, a + Math.PI / 2); s.prism(f.rect(-1.3, 1.3, -0.35, 0.35), 0, 0.6, [178, 128, 84], [150, 104, 68], [116, 78, 52]); }); }
  }

  const rug = (g: ZoneGuest) => { const a = z.angles[g.gate] + (night ? 0.36 : 0); return [Math.cos(a) * 7.4, Math.sin(a) * 7.4] as P2; };

  /* The middle follows the people: their part grows when their plane touches the runway. */
  const grown = new Map<number, { g: number; pav: number; owner: boolean; color: RGB; end: P2 }>();
  let before = -1;
  let growing = false;
  const doorOf = (m: PlaneModel) => m.width / 2 + 4;
  const count = (all: ZoneGuest[]): Seat[] => {
    const now = performance.now() / 1000;
    const step = before < 0 ? 1 : Math.min(0.2, now - before) / GROW_S;
    before = now;
    growing = false;
    const here = all.filter((g) => g.down);
    for (const g of here) {
      const f = frame(0, 0, z.angles[g.gate]);
      const end = night ? f.at(5, 1.9) : f.at(z.nose - 6.7, doorOf(g.model));
      const o = grown.get(g.gate);
      if (o) Object.assign(o, { color: g.color, end });
      else grown.set(g.gate, { g: 0, pav: 0, owner: false, color: g.color, end });
    }
    // The main building is the pavilion of the one who was here first.
    if (![...grown].some(([gate, o]) => o.owner && here.some((g) => g.gate === gate)) && here.length) {
      grown.forEach((o) => (o.owner = false));
      grown.get(here[0].gate)!.owner = true;
    }
    for (const [gate, o] of [...grown]) {
      const to = here.some((g) => g.gate === gate) ? 1 : 0;
      const was = o.g + o.pav;
      const go = (v: number, up: boolean) => (up ? Math.min(1, v + step) : Math.max(0, v - step));
      o.g = go(o.g, !!to);
      o.pav = go(o.pav, !!to && !o.owner);
      if (o.g + o.pav !== was) growing = true;
      if (!to && !o.g) grown.delete(gate);
    }
    return [...grown].map(([gate, o]) => ({ gate, ...o }));
  };

  return (t: number) => {
    const out = [...fixed];
    const f8 = Math.floor(t * 8);
    const all = guests();
    const seats = count(all);
    if (!night) {
      if (last !== f8 || growing) moving = sprite(0, 0, z.nose - 5.8, 21, k, (s) => drawBuildings(s, seats, z.nose - 6.4, t), moving);
      last = f8;
      out.push({ x: 0, y: 0, depth: 0, sprite: () => moving! });
    } else {
      moving = sprite(0, 0, 6, 23, k, (s) => drawFire(s, seats, t), moving);
      out.push({ x: 0, y: 0, depth: 0, sprite: () => moving! });
    }
    for (const g of all) {
      const a = z.angles[g.gate];
      const f = frame(0, 0, a);
      const m = g.model;
      const [px, py] = f.at(z.nose + m.length / 2, 0);
      const depth = px + py;
      if (g.here) {
        const sp = keep(`p${g.gate}${m.id}${wears(g.livery)}`, () => planeSprite(m, g.livery, a + Math.PI, k, night).body);
        const sh = keep(`s${g.gate}${m.id}${wears(g.livery)}`, () => planeSprite(m, g.livery, a + Math.PI, k, night).shade);
        out.push({ x: px, y: py, depth: depth - 40, sprite: () => sh });
        out.push({ x: px, y: py, depth, sprite: () => sp });
      }
      const grow = Math.round((grown.get(g.gate)?.g ?? 0) * 40) / 40;
      if (!night && grow > 0) {
        const step = Math.round(Math.max(0, Math.min(1, g.served * 1.6)) * 14) / 14;
        const viewer = Math.cos(a) - Math.sin(a) > 0;
        const [bx, by] = f.at(z.nose - 1, m.width / 2 + 2);
        const br = keep(`b${g.gate}${m.id}${step}|${grow}`, () => sprite(bx, by, 10, 5, k, (s) => drawBridge(s, z, a, m, step, Math.min(1, grow * 1.6))));
        out.push({ x: bx, y: by, depth: g.here || g.served > 0 ? depth + (viewer ? 0.5 : -0.5) : bx + by, sprite: () => br });
        // Trucks drive in from the service road once the plane stands still, on the side without the bridge.
        const goes = (i: number, a1: number, b1: number, col: RGB, kd: number) => {
          const e = Math.max(0, Math.min(1, g.served * 1.7 - 0.25 * i));
          if (e <= 0) return;
          const b = -(m.width / 2 + b1);
          const [x, y] = f.at(z.nose - 2.6 + (a1 + 2.6) * (e * e * (3 - 2 * e)), b);
          const tk = keep(`t${kd}${g.gate}`, () => sprite(0, 0, 3, 3, k, (s) => truck(s, 0, 0, a, col, kd)));
          out.push({ x, y, depth: depth + (viewer ? -0.6 : 0.6), sprite: () => tk });
        };
        goes(0, m.length * 0.2, 2.6, [214, 74, 60], 1);
        goes(1, m.length * 0.02 - 1, 5.6, [70, 126, 186], 0);
      } else if (night) {
        const [rx, ry] = rug(g);
        const shirt = g.shirt ?? [90, 130, 190];
        const rg = keep(`r${g.gate}`, () => sprite(rx, ry, 2.6, 1, k, (s) => {
          const q = frame(rx, ry, z.angles[g.gate] + 0.36);
          s.flat(q.rect(-1.5, 1.7, -1.9, 1.9), 0.06, shade(shirt, 0.86));
          for (let i = -1.6; i < 1.8; i += 0.8) s.flat(q.rect(-1.5, 1.7, i, i + 0.3), 0.07, mix(shirt, [255, 240, 210], 0.45));
        }));
        const w = g.walk ?? 1;
        if (g.here || w < 1) out.push({ x: rx, y: ry, depth: rx + ry - 3, sprite: () => rg });
        if (g.here && w > 0) {
          const from = f.at(z.nose + 2, m.width / 2 + 1.4);
          const [x, y] = [from[0] + (rx - from[0]) * w, from[1] + (ry - from[1]) * w];
          const sit = w >= 1;
          const step = sit ? 0 : f8 % 4;
          const man = keep(`m${g.gate}${sit}${step}`, () => sprite(0, 0, 1.4, 4, k, (s) => outlined(s, 0, 0, 1.4, 4.4, (l) => {
            const hair = g.hair ?? [70, 46, 34];
            const skin: RGB = [240, 192, 150];
            if (sit) {
              l.cube(-0.62, -0.62, 0.62, 0.62, 0.08, 0.6, [66, 74, 104]);
              l.cube(-0.45, -0.45, 0.45, 0.45, 0.6, 1.75, shirt);
              l.cube(-0.38, -0.38, 0.38, 0.38, 1.75, 2.55, skin);
              l.cube(-0.43, -0.43, 0.43, 0.2, 2.4, 2.85, hair);
              const q = frame(0, 0, a + 0.36 + Math.PI);
              l.prism(q.rect(0.5, 1.1, -0.45, 0.45), 0.7, 0.82, [252, 248, 236], [220, 214, 200], [200, 194, 180]);
            } else {
              const [p, q2] = step % 2 ? [0.25, 0] : [0, 0.25];
              l.cube(-0.35, -0.3, -0.02, 0.3, p, 1, [66, 74, 104]);
              l.cube(0.02, -0.3, 0.35, 0.3, q2, 1, [66, 74, 104]);
              l.cube(-0.45, -0.4, 0.45, 0.4, 1, 2.2, shirt);
              l.cube(-0.36, -0.36, 0.36, 0.36, 2.2, 3, skin);
              l.cube(-0.42, -0.42, 0.42, 0.2, 2.85, 3.3, hair);
            }
          }, true)));
          out.push({ x, y, depth: Math.max(x + y, sit ? -99 : x + y), sprite: () => man });
        }
      }
    }
    return out.sort((p, q) => p.depth - q.depth);
  };
}
