/**
 * The middle of the friends' zone. It grows with the people who are there: one
 * building for one person and one pavilion more for each other person, or one
 * flame each in the campfire. It goes from 0 to 1 when a plane touches
 * the runway, and back when it takes off.
 */
import { C, Iso, circle, drawPerson, frame, mix, shade, type P2, type RGB } from "./iso";

const TAU = Math.PI * 2;
const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => clamp(t) * clamp(t) * (3 - 2 * clamp(t));
/** A little too far, then back: a building that settles. */
const settle = (t: number) => (t >= 1 ? 1 : t <= 0 ? 0 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2);

/** Someone's place: the end of their bridge, how far their way (or flame) has grown, and their pavilion (0 for the one who has the main building). */
export type Seat = { gate: number; g: number; pav: number; end: P2; color: RGB };

/** The same pen, with everything smaller around (x, y): `w` wide and `h` high. */
function scaled(s: Iso, x: number, y: number, w: number, h: number): Iso {
  if (w === 1 && h === 1) return s;
  const o = Object.create(s) as Iso;
  o.p = (a, b, z = 0) => s.p(x + (a - x) * w, y + (b - y) * w, z * h);
  return o;
}

/** A round building with glass walls and a garden on the roof; the main one also has the tower. */
function hall(s: Iso, x: number, y: number, R: number, tower: boolean, t: number, id: number) {
  const n = Math.max(18, Math.round(R * 7));
  const front = (a: number) => Math.cos(a) + Math.sin(a) > 0.02;
  const wall = (r: number, a: number, b: number, top: RGB, l: RGB, rr: RGB, m = n) => s.prism(circle(x, y, r, m), a, b, top, l, rr);
  const at = (a: number, r: number, h: number): [number, number, number] => [x + Math.cos(a) * r, y + Math.sin(a) * r, h];
  const q = R - 0.17;
  const top = 4.4;
  wall(R, 0, 1.3, C.term, C.termL, C.termR);
  const doors = Math.max(3, Math.round(R));
  for (let i = 0; i < doors; i++) {
    const a = -0.6 + ((i + 0.3) / doors) * 2.8;
    if (front(a)) s.poly([at(a, R + 0.03, 0.05), at(a, R + 0.03, 1.1), at(a + 0.9 / R, R + 0.03, 1.1), at(a + 0.9 / R, R + 0.03, 0.05)], [98, 104, 116]);
  }
  wall(R - 0.2, 1.3, top, C.glass, C.glassL, C.glassR);
  for (let a = -0.7; a < 2.3; a += 2.4 / R) s.poly([at(a, q, 1.5), at(a + 0.5 / R, q, 1.5), at(a + 1.2 / R, q, top - 0.2), at(a + 0.7 / R, q, top - 0.2)], mix(C.glassR, [255, 255, 255], 0.24));
  const m = Math.round(R * 1.7);
  for (let i = 0; i < m; i++) {
    const go = i % 3 === 0;
    const a = -0.7 + ((((rnd(i, 1 + id) * 3 + (go ? t * 0.05 * (i % 2 ? 1 : -1) : 0)) % 3) + 3) % 3);
    drawPerson(s, x + Math.cos(a) * q, y + Math.sin(a) * q, 1.5, mix([60, 80, 140], [230, 120, 80], rnd(i, 5 + id)), go ? Math.floor(t * 6) + i : 0, 0.66);
  }
  const c = Math.round(R * 5.5);
  for (let i = 0; i < c; i++) {
    const a = (i / c) * TAU;
    if (front(a)) s.poly([at(a, q + 0.03, 1.3), at(a + 0.13 / R, q + 0.03, 1.3), at(a + 0.13 / R, q + 0.03, top), at(a, q + 0.03, top)], [218, 224, 232]);
  }
  wall(R + 0.4, top, top + 1, C.term, C.termL, C.termR);
  const h = top + 1;
  s.flat(circle(x, y, R - 0.35, n), h + 0.02, [206, 199, 184]);
  s.flat(circle(x, y, R - 0.75, n), h + 0.03, [126, 190, 104]);
  const things: { d: number; f: () => void }[] = [];
  const trees = tower ? 5 : 4;
  for (let i = 0; i < trees; i++) {
    const a = 0.5 + id * 1.7 + (i / trees) * TAU;
    const [px, py] = [x + Math.cos(a) * R * 0.66, y + Math.sin(a) * R * 0.66];
    things.push({
      d: px + py,
      f: () => {
        if (i % 2 || tower) {
          s.cube(px - 0.1, py - 0.1, px + 0.1, py + 0.1, h, h + 0.6, C.trunk);
          s.prism(circle(px, py, 0.66, 10), h + 0.5, h + 1.3, [84, 160, 84], [72, 138, 72], [59, 112, 59]);
          s.prism(circle(px, py, 0.42, 10), h + 1.3, h + 1.8, [112, 184, 96], [96, 158, 83], [78, 129, 67]);
        } else {
          s.prism(circle(px, py, 0.5, 12), h, h + 0.6, [184, 130, 84], [158, 112, 72], [129, 91, 59]);
          drawPerson(s, px + 0.75, py + 0.35, h, mix([90, 160, 110], [200, 90, 70], rnd(i, 9 + id)), 0, 0.62);
        }
      },
    });
  }
  if (tower)
    things.push({
      d: x + y,
      f: () => {
        const wl = (r: number, a: number, b: number, tp: RGB, l: RGB, rr: RGB) => wall(r, h + a, h + b, tp, l, rr, 24);
        wl(1.7, 0, 1.5, C.glass, C.glassL, C.glassR);
        wl(1.95, 1.5, 2, C.term, C.termL, C.termR);
        wl(0.85, 2, 6.6, [226, 220, 206], [204, 197, 182], [172, 164, 148]);
        wl(0.9, 3.7, 4.6, [200, 74, 60], [180, 62, 50], [150, 50, 42]);
        wl(1.8, 6.6, 7.2, C.term, C.termL, C.termR);
        wl(1.65, 7.2, 9, C.glass, C.glassL, C.glassR);
        wl(2, 9, 9.6, [180, 83, 31], [156, 70, 26], [130, 58, 20]);
        s.cube(x - 0.07, y - 0.07, x + 0.07, y + 0.07, h + 9.6, h + 11.6, [60, 62, 70]);
        s.px(x, y, h + 11.7, 3, 3, Math.floor(t * 1.5) % 2 ? [255, 90, 70] : [170, 50, 44]);
      },
    });
  things.sort((a, b) => a.d - b.d).forEach((o) => o.f());
}

/** A covered way with windows from `a` to `b`. */
function way(s: Iso, a: P2, b: P2) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (l < 0.2) return;
  const f = frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]));
  for (let r = 2.4; r < l; r += 3.4) s.prism(f.rect(r - 0.2, r + 0.2, -0.2, 0.2), 0, 1.6, [150, 156, 166], [130, 136, 146], [112, 118, 128]);
  s.prism(f.rect(0, l, -0.75, 0.75), 1.5, 3.2, [232, 236, 242], [196, 206, 220], [170, 182, 198]);
  const e = f.at(0, 1)[0] + f.at(0, 1)[1] > f.at(0, -1)[0] + f.at(0, -1)[1] ? 0.77 : -0.77;
  s.poly([[...f.at(0, e), 2], [...f.at(l, e), 2], [...f.at(l, e), 2.8], [...f.at(0, e), 2.8]], [92, 140, 184]);
}

/** `room`: from the middle to the bridges. */
export function drawBuildings(s: Iso, seats: Seat[], room: number, t: number) {
  const R0 = 4.1;
  const R = Math.min(3.6, room * 0.29);
  const parts: { d: number; f: () => void }[] = [{ d: 0, f: () => hall(s, 0, 0, R0, true, t, 0) }];
  for (const q of seats) {
    if (q.g <= 0) continue;
    const l = Math.hypot(...q.end);
    const [dx, dy] = [q.end[0] / l, q.end[1] / l];
    // First the way grows out to the gate, then the pavilion rises on it.
    const far = R0 - 0.6 + (l - R0 + 0.9) * smooth(q.g / 0.6);
    const mid = (R0 + far) / 2;
    parts.push({ d: dx + dy > 0 ? (dx + dy) * mid : (dx + dy) * far, f: () => way(s, [dx * (R0 - 0.6), dy * (R0 - 0.6)], [dx * far, dy * far]) });
    const up = settle((q.pav - 0.3) / 0.7);
    if (up <= 0.01) continue;
    const [x, y] = [dx * (l - R + 0.3), dy * (l - R + 0.3)];
    parts.push({ d: x + y + 0.1, f: () => hall(scaled(s, x, y, 0.55 + 0.45 * up, up), x, y, R, false, t, q.gate + 1) });
  }
  parts.sort((a, b) => a.d - b.d).forEach((p) => p.f());
}

/* ---------- The campfire ---------- */

const css = (c: RGB, a = 1) => `rgba(${c.map(Math.round).join(",")},${a})`;

/** One tongue of fire: hot at the wood, the colour of its person towards the tip. */
function tongue(s: Iso, x: number, y: number, z: number, w: number, h: number, t: number, ph: number, stops: [number, string][]) {
  const c = s.ctx;
  const [u, v] = s.p(x, y, z);
  const [W, H] = [w * s.k, h * s.k];
  const sway = (Math.sin(t * 3.1 + ph) * 0.35 + Math.sin(t * 7.3 + ph * 2.3) * 0.2) * W;
  const g = c.createLinearGradient(0, v, 0, v - H);
  stops.forEach(([a, col]) => g.addColorStop(a, col));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(u, v + W * 0.3);
  c.bezierCurveTo(u - W * 1.15, v + W * 0.25, u - W * 1.1, v - H * 0.36, u - W * 0.38 + sway * 0.3, v - H * 0.6);
  c.quadraticCurveTo(u - W * 0.1 + sway * 0.6, v - H * 0.78, u + sway, v - H);
  c.quadraticCurveTo(u + W * 0.42 + sway * 0.7, v - H * 0.74, u + W * 0.62 + sway * 0.2, v - H * 0.5);
  c.bezierCurveTo(u + W * 1.1, v - H * 0.26, u + W * 1.1, v + W * 0.25, u, v + W * 0.3);
  c.fill();
}

/** One fire with a coloured flame for each person. Alone it is a small one. */
export function drawFire(s: Iso, seats: Seat[], t: number) {
  const on = seats.filter((q) => q.g > 0).map((q) => ({ ...q, g: smooth(q.g) }));
  const n = on.reduce((a, q) => a + q.g, 0);
  const big = Math.sqrt(Math.max(0.3, n));
  const r = 0.2 + 0.9 * big;
  const h = 1 + 2.45 * big;
  const N = Math.max(8, Math.round(r * 7));
  const stones = (f: boolean) => {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      if (Math.cos(a) + Math.sin(a) > 0 !== f) continue;
      const near = on.length ? on.reduce((p, q) => (Math.cos(a - Math.atan2(q.end[1], q.end[0])) > Math.cos(a - Math.atan2(p.end[1], p.end[0])) ? q : p)).color : ([255, 170, 90] as RGB);
      const c = mix(f ? [170, 142, 122] : [138, 130, 130], near, 0.16);
      s.prism(circle(Math.cos(a) * (r + 0.6), Math.sin(a) * (r + 0.6), 0.42, 7), 0, 0.55, c, shade(c, 0.86), shade(c, 0.7));
    }
  };
  stones(false);
  s.flat(circle(0, 0, r + 0.25, 18), 0.05, [66, 38, 34]);
  s.flat(circle(0, 0, r * 0.75, 18), 0.06, [150, 62, 34]);
  const wood: RGB = [128, 82, 52];
  const logs = 3 + Math.min(5, Math.floor(Math.max(0, n - 0.5) * 0.7));
  for (let i = 0; i < logs; i++) s.prism(frame(0, 0, 0.4 + (i * Math.PI) / logs).rect(-r, r, -0.2, 0.2), 0.05 + (i % 2) * 0.25, 0.5 + (i % 2) * 0.25, wood, shade(wood, 0.86), shade(wood, 0.7));
  const c = s.ctx;
  // Light in the air around it, with a little of everybody's colour.
  const mean = on.length ? (on.reduce((a, q) => a.map((v, i) => v + (q.color[i] * q.g) / n) as RGB, [0, 0, 0] as RGB)) : ([255, 160, 80] as RGB);
  const [u, v] = s.p(0, 0, h * 0.4);
  const far = (h * 0.95 + r) * s.k;
  const glow = c.createRadialGradient(u, v, 0, u, v, far);
  glow.addColorStop(0, css(mix([255, 180, 90], mean, 0.2), 0.42));
  glow.addColorStop(1, css(mix([255, 140, 60], mean, 0.3), 0));
  c.fillStyle = glow;
  c.fillRect(u - far, v - far, far * 2, far * 2);

  const flick = (i: number) => 0.86 + 0.14 * Math.sin(t * 8.3 + i * 2.1) + 0.05 * Math.sin(t * 17 + i * 5);
  const HOT: RGB = [255, 238, 176];
  const ORANGE: RGB = [255, 146, 44];
  const RED: RGB = [226, 78, 34];
  type Tongue = { d: number; f: () => void };
  const list: Tongue[] = [];
  // The body of the fire, red and orange, behind and between the colours.
  const body = Math.max(3, Math.round(3 + n));
  for (let i = 0; i < body; i++) {
    const a = (i / body) * TAU + 0.9;
    const [x, y] = [Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5];
    list.push({ d: x + y - 0.4, f: () => tongue(s, x, y, 0.35, r * 0.46, h * 0.52 * flick(i + 20), t, i * 1.9, [[0, css(ORANGE, 0.95)], [0.45, css(mix(ORANGE, RED, 0.5), 0.9)], [1, css(RED, 0.15)]]) });
  }
  // Everybody's own flame, on the side where they sit.
  on.forEach((q, i) => {
    const a = Math.atan2(q.end[1], q.end[0]);
    const out = on.length > 1 ? r * 0.55 * clamp(n - 0.4) : 0;
    const [x, y] = [Math.cos(a) * out, Math.sin(a) * out];
    const w = (r * 0.62) / Math.pow(Math.max(1, n), 0.3);
    const tall = h * (0.92 + 0.12 * rnd(q.gate, 3));
    // Stronger than on paper: a flame gives light.
    const low = Math.min(...q.color);
    const deep = q.color.map((v) => Math.max(0, v - low * 0.55)) as RGB;
    for (const [k, dw, dh] of [[-1, 0.55, 0.62], [1, 0.5, 0.7], [0, 0.95, 1]] as const) {
      const b = a + Math.PI / 2;
      const [px, py] = [x + Math.cos(b) * k * w * 0.75, y + Math.sin(b) * k * w * 0.75];
      list.push({
        d: px + py + (k ? 0 : 0.2),
        f: () =>
          tongue(s, px, py, 0.35, w * dw * (0.4 + 0.6 * q.g), tall * dh * q.g * flick(i * 3 + k), t, i * 2.6 + k, [
            [0, css(mix(ORANGE, HOT, 0.4), 0.95)],
            [0.16, css(ORANGE, 0.92)],
            [0.34, css(mix(ORANGE, q.color, 0.65), 0.9)],
            [0.55, css(q.color, 0.88)],
            [0.8, css(deep, 0.7)],
            [1, css(deep, 0.06)],
          ]),
      });
    }
  });
  list.sort((a, b) => a.d - b.d).forEach((o) => o.f());
  // The hot heart, in front.
  for (let i = 0; i < 3; i++) tongue(s, (i - 1) * r * 0.34 + 0.15, (1 - i) * r * 0.34 + 0.15, 0.3, r * 0.3, h * (i === 1 ? 0.33 : 0.24) * flick(i + 40), t, i * 2.2, [[0, css([255, 250, 224], 0.95)], [0.5, css([255, 222, 120], 0.85)], [1, css([255, 176, 60], 0)]]);
  stones(true);
  const m = Math.round(8 + n * 5);
  for (let i = 0; i < m; i++) {
    const e = (t * (0.32 + 0.2 * rnd(i, 44)) + rnd(i, 41)) % 1;
    const own = on.length && i % 3 ? on[i % on.length].color : ([255, 200, 100] as RGB);
    if (e > 0.92) continue;
    s.px((rnd(i, 42) - 0.5) * r * 1.6 + Math.sin(t * 2 + i) * 0.5 * e, (rnd(i, 43) - 0.5) * r * 1.6, h * 0.5 + e * (h + 2.5), 2, 2, mix([255, 226, 150], own, clamp(e * 2)));
  }
}
