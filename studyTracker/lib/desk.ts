/**
 * The information desk of the Support page: a hall of the terminal with the
 * desk, its two agents, travellers, the departures board and the apron behind
 * the glass. Same pixel-art renderer as the gate and the hangar.
 */
import { C, Iso, circle, drawLogo, drawPlaneOutlined, drawText, getModel, hiResRender, mix, rgb, shade, snapAlpha, withOutline, type P2, type RGB } from "./iso";
import { liveryFor } from "@/config/airlines";

export type DeskScene = {
  /** Hour of the day (0–24), for the light outside. */
  hour: number;
  /** Shown on the sign, "15:20". */
  clock: string;
  /** Seconds since a message was sent: it leaves as a paper plane. */
  sent?: number | null;
};

const K = 12;
/** Size of the hall, and height of its walls. */
const SX = 25;
const SY = 21;
const H = 10;
const PAD = 11;
/** Seconds a sent message flies. */
const FLY_S = 3.2;
const TOP = Math.ceil(H * K) + 14;
export const DESK_W = Math.ceil((SX + SY) * K) + PAD * 2;
export const DESK_H = Math.ceil(((SX + SY) / 2) * K) + TOP + 24;

const INK: RGB = [36, 38, 48];
const WOOD: RGB = [176, 118, 72];
const TOPC: RGB = [246, 243, 236];
const YELLOW: RGB = [250, 206, 40];
const STEEL: RGB = [168, 174, 184];
const NAVY: RGB = [38, 58, 104];
const ORANGE: RGB = [214, 104, 44];

export function renderDesk(canvas: HTMLCanvasElement, scene: DeskScene, t = 0, scale = 1) {
  hiResRender(canvas, DESK_W, DESK_H, scale, (base) => drawHall(base, scene, t));
}

/** Evenly spread numbers 0–1 for the i-th of many things. */
const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/* ---------- People ---------- */

type Look = { skin: RGB; hair: RGB; top: RGB; legs: RGB; shoes?: RGB; style?: "short" | "bun" | "long" | "bald" | "curly"; cap?: RGB; scarf?: RGB; pack?: RGB; skirt?: boolean; stripes?: RGB; glasses?: boolean; headset?: boolean };
type Pose = { /** Seen from behind. */ back?: boolean; /** Facing left. */ left?: boolean; /** Frame of the walk. */ step?: number; sit?: boolean; small?: boolean; /** The arm is up: waving, pointing, reading. */ arm?: "up" | "fwd" | "book"; bob?: number; blink?: boolean };

/** A person of about 34 pixels, feet on the canvas point (u, v). Every block first gets a dark edge. */
function figure(ctx: CanvasRenderingContext2D, u: number, v: number, l: Look, p: Pose = {}) {
  const X = Math.round(u) - 6;
  const Y = Math.round(v) - (p.bob ?? 0);
  type B = [number, number, number, number, RGB, boolean?];
  const list: B[] = [];
  let back = 0;
  const b = (x: number, y: number, w: number, h: number, c: RGB, flat = false) => list.push([p.left ? 13 - x - back - w : x + back, y, w, h, c, flat]);
  const { skin, hair, top, legs } = l;
  const shoes = l.shoes ?? [44, 44, 52];
  const dark = shade(top, 0.8);
  const h0 = p.small ? 4 : 0; // a child has shorter legs and body
  const step = p.step === undefined ? 0 : [0, 1, 0, -1][((p.step % 4) + 4) % 4];

  let hip = -12 + h0;
  if (p.sit) {
    // Thighs on the seat towards the knees, shins down to the floor; the body sits further back.
    hip = -14;
    b(9, -9, 3, 8, shade(legs, 0.84));
    b(9, -2, 4, 2, shoes);
    b(1, hip, 9, 4, legs);
    b(5, hip + 2, 7, 4, legs);
    b(5, -9, 3, 9, legs);
    b(5, -1, 4, 2, shoes);
    back = -6;
  } else {
    b(7, hip, 3, 12 - h0 - (step > 0 ? 2 : 0), shade(legs, 0.84));
    b(3, hip, 3, 12 - h0 - (step < 0 ? 2 : 0), legs);
    b(7, -2 - (step > 0 ? 2 : 0), p.back ? 3 : 4, 2, shoes);
    b(3, -2 - (step < 0 ? 2 : 0), p.back ? 3 : 4, 2, shoes);
    if (l.skirt) b(2, hip - 1, 9, 6, legs);
  }
  const th = p.small ? 9 : 12;
  const y0 = hip - th + 1; // shoulders
  // Far arm, body, near arm.
  if (p.arm === "up") b(10, y0 - 5, 2, 8, dark), b(10, y0 - 7, 2, 2, skin);
  else b(11, y0 + 1 + Math.max(0, -step), 2, th - 4, dark), b(11, y0 + th - 3 + Math.max(0, -step), 2, 2, skin);
  b(2, y0, 9, th, top);
  b(9, y0 + 1, 2, th - 1, dark, true);
  b(2, y0, 1, 1, dark, true);
  if (l.stripes) for (let i = 3; i < th; i += 3) b(2, y0 + i, 9, 1, l.stripes, true);
  if (!p.back) {
    if (l.scarf) b(5, y0, 4, 2, l.scarf, true), b(7, y0 + 2, 2, 3, l.scarf, true);
    else b(5, y0, 4, 1, mix(top, [255, 255, 255], 0.55), true);
  }
  if (l.pack) {
    if (p.back) b(3, y0 + 1, 7, th - 3, l.pack), b(4, y0 + 5, 5, 3, shade(l.pack, 0.8), true), b(4, y0 + 1, 5, 1, mix(l.pack, [255, 255, 255], 0.3), true);
    else b(0, y0 + 1, 2, th - 4, l.pack), b(3, y0, 1, 6, shade(l.pack, 0.8), true);
  }
  if (p.arm === "fwd" || p.arm === "book") b(3, y0 + 4, 7, 2, mix(top, [255, 255, 255], 0.08)), b(9, y0 + 4, 2, 2, skin);
  else b(0, y0 + 1 + Math.max(0, step), 2, th - 4, mix(top, [255, 255, 255], 0.08)), b(0, y0 + th - 3 + Math.max(0, step), 2, 2, skin);
  if (p.arm === "book") b(8, y0 + 1, 5, 5, [240, 236, 226]), b(8, y0 + 1, 1, 5, [190, 70, 60], true);
  // Head.
  const hy = y0 - 9;
  b(5, hy + 7, 3, 3, shade(skin, 0.86));
  b(3, hy, 7, 8, skin);
  if (p.back) b(3, hy + (l.style === "bald" ? 5 : 0), 7, l.style === "bald" ? 2 : 6, hair, true);
  else {
    b(9, hy + 1, 1, 6, shade(skin, 0.9), true);
    if (!p.blink) b(6, hy + 3, 1, 2, INK, true), b(9, hy + 3, 1, 2, INK, true);
    else b(6, hy + 4, 1, 1, shade(skin, 0.7), true), b(9, hy + 4, 1, 1, shade(skin, 0.7), true);
    b(7, hy + 6, 2, 1, shade(skin, 0.68), true);
    if (l.glasses) b(5, hy + 3, 3, 1, INK, true), b(8, hy + 3, 2, 1, INK, true);
    if (l.style !== "bald") b(3, hy, 2, 5, hair, true), b(3, hy, 7, 2, hair, true);
  }
  if (l.style !== "bald") b(3, hy - 2, 7, 2, hair), b(4, hy - 2, 4, 1, mix(hair, [255, 255, 255], 0.2), true);
  if (l.style === "bun") b(p.back ? 5 : 1, hy - (p.back ? 5 : 2), 3, 3, hair);
  if (l.style === "long") b(2, hy, 2, 11, hair), p.back && b(3, hy, 7, 11, hair);
  if (l.style === "curly") b(2, hy - 2, 2, 6, hair), b(9, hy - 2, 2, 3, hair), b(4, hy - 4, 5, 2, hair);
  if (l.cap) b(3, hy - 3, 7, 3, l.cap), b(3, hy - 1, p.back ? 7 : 9, 1, shade(l.cap, 0.7), true), !p.back && b(8, hy - 3, 1, 1, YELLOW, true);
  if (l.headset) b(4, hy + 2, 2, 3, INK, true), b(5, hy + 5, 3, 1, INK, true);

  ctx.fillStyle = rgb(INK);
  for (const [x, y, w, h, , flat] of list) if (!flat) ctx.fillRect(X + x - 1, Y + y, w + 2, h), ctx.fillRect(X + x, Y + y - 1, w, h + 2);
  for (const [x, y, w, h, c] of list) {
    ctx.fillStyle = rgb(c);
    ctx.fillRect(X + x, Y + y, w, h);
  }
}

/* ---------- Things ---------- */

const quadX = (s: Iso, x0: number, x1: number, y: number, z0: number, z1: number, c: RGB) => s.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], c);
const quadY = (s: Iso, x: number, y0: number, y1: number, z0: number, z1: number, c: RGB) => s.poly([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], c);
const oct = (x: number, y: number, r: number) => circle(x, y, r, 12);
const pr = (s: Iso, pts: P2[], z0: number, z1: number, c: RGB) => s.prism(pts, z0, z1, mix(c, [255, 255, 255], 0.1), shade(c, 0.9), shade(c, 0.72));
const shadow = (s: Iso, x: number, y: number, r: number) => s.flat(oct(x, y, r), 0.03, [190, 187, 180]);

function plant(s: Iso, x: number, y: number, seed: number, h = 1) {
  shadow(s, x + 0.2, y + 0.2, 1.15);
  withOutline(s, { x0: x - 2, y0: y - 2, x1: x + 2, y1: y + 2, z0: 0, z1: 6 * h }, (l) => {
    pr(l, oct(x, y, 0.78), 0, 1.35, [240, 238, 232]);
    l.flat(oct(x, y, 0.64), 1.36, [92, 66, 46]);
    // Arching leaves, back to front.
    for (let i = 0; i < 20; i++) {
      const a = (i * 0.382 + rnd(i, seed) * 0.1) * Math.PI * 2;
      const len = 0.8 + rnd(i, seed + 20) * 0.9;
      const up = (2.2 + rnd(i, seed + 40) * 2.2) * h;
      const c = mix([44, 118, 72], [128, 190, 92], rnd(i, seed + 60));
      for (let j = 0; j <= 20; j++) {
        const f = j / 20;
        const w = f < 0.2 ? 1 : f > 0.85 ? 2 : 4;
        l.px(x + Math.cos(a) * len * f, y + Math.sin(a) * len * f, 1.4 + up * Math.sin(f * 2.1), w, 3, j % 5 > 2 ? shade(c, 0.82) : c);
      }
    }
  });
}

function suitcase(s: Iso, x: number, y: number, c: RGB, h = 1.5) {
  shadow(s, x + 0.35, y + 0.25, 0.6);
  withOutline(s, { x0: x - 0.2, y0: y - 0.2, x1: x + 1.1, y1: y + 0.8, z0: 0, z1: h + 1.2 }, (l) => {
    for (const a of [0.1, 0.7]) l.cube(x + a, y + 0.42, x + a + 0.14, y + 0.54, 0, 0.18, INK);
    l.cube(x, y, x + 0.95, y + 0.55, 0.16, h, c);
    for (const a of [0.25, 0.5, 0.75]) quadX(l, x + a - 0.03, x + a + 0.03, y + 0.55, 0.3, h - 0.12, shade(c, 0.68));
    quadY(l, x + 0.95, y + 0.1, y + 0.44, h * 0.45, h * 0.62, shade(c, 0.5));
    l.cube(x + 0.22, y + 0.2, x + 0.28, y + 0.26, h, h + 0.85, STEEL);
    l.cube(x + 0.66, y + 0.2, x + 0.72, y + 0.26, h, h + 0.85, STEEL);
    l.cube(x + 0.2, y + 0.18, x + 0.74, y + 0.28, h + 0.82, h + 0.95, INK);
  });
}

/** A post with its belt to the next one. */
function post(s: Iso, x: number, y: number) {
  shadow(s, x + 0.08, y + 0.08, 0.5);
  pr(s, oct(x, y, 0.36), 0, 0.12, [92, 98, 110]);
  pr(s, circle(x, y, 0.1, 8), 0.12, 1.75, [214, 218, 226]);
  pr(s, circle(x, y, 0.17, 8), 1.6, 1.85, INK);
}
function belt(s: Iso, a: P2, b: P2) {
  const N = 12;
  const at = (i: number): [number, number, number] => [a[0] + ((b[0] - a[0]) * i) / N, a[1] + ((b[1] - a[1]) * i) / N, 1.62 - Math.sin((i / N) * Math.PI) * 0.16];
  for (let i = 0; i < N; i++) {
    const [p, q] = [at(i), at(i + 1)];
    s.poly([[p[0], p[1], p[2] - 0.24], [q[0], q[1], q[2] - 0.24], q, p], a[0] === b[0] ? shade(ORANGE, 0.82) : ORANGE);
  }
}

/** A round sign with a white "i", stamped on a wall that faces +y. */
function roundel(ctx: CanvasRenderingContext2D, u: number, v: number, r: number, bg: RGB, fg: RGB) {
  for (let dx = -r; dx <= r; dx++)
    for (let dy = -r; dy <= r; dy++) {
      if (dx * dx + dy * dy > r * r + 1) continue;
      const w = Math.max(1, Math.round(r * 0.16));
      const [d0, d1, s0, s1] = [-0.68, -0.36, -0.12, 0.66].map((q) => Math.round(r * q));
      const dot = Math.abs(dx) <= w && dy >= d0 && dy <= d1;
      const stem = (Math.abs(dx) <= w && dy >= s0 && dy <= s1) || (dx <= 0 && dx >= -w * 2 - 1 && dy >= s0 && dy <= s0 + w) || (Math.abs(dx) <= w * 2 + 1 && dy > s1 - w - 1 && dy <= s1);
      ctx.fillStyle = rgb(dot || stem ? fg : bg);
      ctx.fillRect(Math.round(u + dx), Math.round(v + dy + dx * 0.5), 1, 1);
    }
}

/* ---------- The hall ---------- */

const FLIGHTS: [string, string, string][] = [["ROME", "A2", "BOARDING"], ["LISBON", "B1", "ON TIME"], ["OSLO", "C4", "ON TIME"], ["ATHENS", "D3", "GO TO GATE"], ["MADRID", "A5", "ON TIME"], ["PORTO", "B3", "LAST CALL"], ["VIENNA", "C1", "ON TIME"]];

function sky(hour: number): { hi: RGB; lo: RGB; apron: RGB; grass: RGB; glow: number } {
  if (hour < 6.5 || hour >= 20.5) return { hi: [22, 32, 62], lo: [52, 66, 108], apron: [70, 76, 94], grass: [44, 74, 66], glow: 1 };
  if (hour < 8.5) return { hi: [126, 170, 214], lo: [252, 208, 164], apron: [168, 162, 160], grass: [124, 172, 104], glow: 0.35 };
  if (hour >= 17) return { hi: [92, 92, 150], lo: [244, 158, 108], apron: [142, 134, 144], grass: [104, 134, 88], glow: 0.6 };
  return { hi: [104, 176, 226], lo: [206, 234, 248], apron: [166, 172, 178], grass: [126, 194, 108], glow: 0 };
}

/** Top of the desk. */
const DESK_TOP = 2;
/** Where a sent message is, `g` 0–1 of its flight: up from the desk, over the queue, out through the doors to the gates. */
const flightAt = (g: number): [number, number, number] => {
  const e = g * g * (3 - 2 * g);
  return [12.8 - e * 13.4, 9 + 9.5 * Math.sin((e * Math.PI) / 2), DESK_TOP + 0.5 + Math.sin(Math.min(1, e * 1.25) * Math.PI * 0.62) * 3.6 - e * 2.6];
};

function drawHall(canvas: HTMLCanvasElement, scene: DeskScene, t: number) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, DESK_W, DESK_H);
  const s = new Iso(ctx, SY * K + PAD, TOP, K);
  const frameNo = Math.floor(t * 8);
  const light = sky(scene.hour);

  /* ---- Floor ---- */
  s.box(-0.7, -0.7, SX, SY, -1.3, -0.4, C.earthL, C.earthL, C.earthR);
  s.box(-0.7, -0.7, SX, SY, -0.4, 0, [232, 229, 220], [206, 202, 190], [178, 173, 160]);
  for (let x = 0; x < SX; x += 2.5)
    for (let y = 0; y < SY; y += 2.5) {
      const c = mix([228, 225, 216], [240, 238, 231], rnd(x, y));
      s.flat([[x, y], [Math.min(SX, x + 2.44), y], [Math.min(SX, x + 2.44), Math.min(SY, y + 2.44)], [x, Math.min(SY, y + 2.44)]], 0.005, c);
    }
  for (let i = 0; i < 620; i++) s.px(0.3 + rnd(i, 1) * (SX - 0.6), 0.3 + rnd(i, 2) * (SY - 0.6), 0.01, 1, 1, i % 3 ? [212, 207, 195] : [196, 178, 158]);
  // Light of the windows on the floor.
  if (light.glow < 1)
    for (let x = 0.6; x < 12; x += 3.5) {
      s.flat([[x, 0.1], [x + 2.9, 0.1], [Math.min(SX, x + 5.2), 4.8], [x + 2.3, 4.8]], 0.012, mix([247, 246, 240], light.lo, 0.16));
      s.flat([[x + 1.4, 0.1], [x + 1.6, 0.1], [x + 3.9, 4.8], [x + 3.7, 4.8]], 0.013, [234, 231, 222]);
    }
  // Carpet of the waiting area, and the yellow guiding path.
  s.flat([[14.2, 0.5], [24.4, 0.5], [24.4, 4.4], [14.2, 4.4]], 0.016, [94, 118, 152]);
  s.flat([[14.5, 0.8], [24.1, 0.8], [24.1, 4.1], [14.5, 4.1]], 0.017, [112, 138, 172]);
  for (let i = 0; i < 90; i++) s.px(14.7 + rnd(i, 3) * 9.2, 0.9 + rnd(i, 4) * 3.1, 0.02, 2, 1, i % 2 ? [124, 150, 184] : [102, 126, 160]);
  const path = (x0: number, y0: number, x1: number, y1: number) => {
    s.flat([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 0.018, [240, 200, 66]);
    for (let x = x0 + 0.2; x < x1; x += 0.4) for (let y = y0 + 0.2; y < y1; y += 0.4) s.px(x, y, 0.02, 1, 1, [206, 160, 40]);
  };
  path(0, 18.1, SX, 18.9);
  path(6.4, 10.9, 7.2, 18.1);
  path(7.2, 10.9, 9.6, 11.7);

  // Shadow of a message that flies past, under everything that stands on the floor.
  if (scene.sent != null && scene.sent < FLY_S) {
    const g = Math.max(0, scene.sent) / FLY_S;
    const [a, b] = [flightAt(g), flightAt(Math.min(1, g + 0.02))];
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = n < 0.01 ? [-0.8, 0.6] : [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
    if (a[0] > 1.4) s.flat([[a[0] + dx * 1.4, a[1] + dy * 1.4], [a[0] - dx * 1.1 - dy, a[1] - dy * 1.1 + dx], [a[0] - dx * 1.1 + dy, a[1] - dy * 1.1 - dx]], 0.019, [204, 200, 191]);
  }

  /* ---- Glass wall (right): the apron behind it ---- */
  s.box(-0.7, -0.7, SX, 0, 0, H, [240, 238, 232], [222, 218, 208], [190, 185, 172]);
  const [GX0, GX1, GZ0, GZ1] = [0.5, SX - 0.5, 0.7, 8.3];
  ctx.save();
  ctx.beginPath();
  for (const [x, z] of [[GX0, GZ0], [GX1, GZ0], [GX1, GZ1], [GX0, GZ1]] as P2[]) ctx.lineTo(...s.p(x, 0, z));
  ctx.clip();
  // Bands that follow the wall: sky, far trees, runway, grass, apron.
  for (let i = 0; i < 9; i++) quadX(s, 0, SX, 0, 5.4 + i * 0.36, 9, mix(light.lo, light.hi, i / 8));
  if (light.glow === 1) for (let i = 0; i < 40; i++) s.px(rnd(i, 5) * SX, 0, 6.3 + rnd(i, 6) * 2, 1, 1, [226, 230, 246]);
  for (let i = 0; i < 5; i++) {
    const x = ((i * 6.3 + t * 0.12) % (SX + 6)) - 3;
    const z = 6.7 + rnd(i, 7) * 1.1;
    const c = mix(light.hi, [255, 255, 255], light.glow === 1 ? 0.12 : 0.86);
    for (const [dx, w, dz] of [[0, 34, 0], [-0.3, 20, 0.28], [0.1, 10, 0.5]] as [number, number, number][]) quadX(s, x + dx - w / 24, x + dx + w / 24, 0, z + dz, z + dz + 0.3, c);
  }
  for (let i = 0; i < 60; i++) quadX(s, i * 0.43, i * 0.43 + 0.45, 0, 5, 5.55 + rnd(i, 8) * 0.4, mix(light.grass, [30, 70, 50], 0.35 + rnd(i, 9) * 0.3));
  quadX(s, 0, SX, 0, 0, 5.4, light.grass);
  quadX(s, 0, SX, 0, 4.3, 4.9, shade(light.apron, 0.62));
  for (let x = 0.4; x < SX; x += 1.6) quadX(s, x, x + 0.8, 0, 4.57, 4.63, [236, 236, 230]);
  quadX(s, 0, SX, 0, 0, 3.8, light.apron);
  quadX(s, 0, SX, 0, 2.2, 2.28, YELLOW);
  for (let i = 0; i < 90; i++) s.px(rnd(i, 10) * SX, 0, rnd(i, 11) * 3.7, 2, 1, shade(light.apron, 0.94));
  // An airliner taxis past, very slowly. It is small enough to stay whole inside the glass.
  {
    const m = getModel("b737", 4);
    const span = SX + 14;
    const x = ((t * 0.35 + 14) % span) - 1; // nose first
    drawPlaneOutlined(new Iso(ctx, ...s.p(x, 0, 2.3), 5.5), 0, 0, Math.PI, m, { livery: liveryFor("desk", m, null), noText: true });
    // A baggage tug on the service road, close to the glass.
    const tx = ((t * 1.3) % (SX + 18)) - 9;
    const q = new Iso(ctx, ...s.p(tx, 0, 1.1), 7);
    for (const a of [-3.6, -1.8]) q.cube(a, -0.5, a + 1.4, 0.5, 0.2, 0.4, [90, 96, 108]), q.cube(a + 0.1, -0.45, a + 1.3, 0.45, 0.4, 1.1, a < -2 ? [200, 74, 60] : [70, 116, 176]);
    q.cube(0, -0.5, 1.7, 0.5, 0.2, 0.8, YELLOW);
    q.cube(0.1, -0.45, 0.8, 0.45, 0.8, 1.6, [70, 84, 104]);
  }
  // Reflections, on the glass itself.
  ctx.globalAlpha = 0.13;
  for (let x = 1; x < SX; x += 7) s.poly([[x, 0, GZ0], [x + 1.4, 0, GZ0], [x + 3.4, 0, GZ1], [x + 2, 0, GZ1]], [255, 255, 255]);
  ctx.restore();
  // Frame of the glass.
  const steel: RGB = [92, 100, 116];
  quadX(s, GX0, GX1, 0.02, GZ0 - 0.12, GZ0, shade(steel, 0.9));
  for (let x = GX0; x <= GX1 + 0.01; x += 3.5) if (x < GX1 - 0.3 || x > GX1 - 0.1) s.cube(x - 0.1, 0, x + 0.1, 0.22, 0.5, GZ1 + 0.1, steel);
  s.cube(GX1 - 0.1, 0, GX1 + 0.1, 0.22, 0.5, GZ1 + 0.1, steel);
  quadX(s, GX0, GX1, 0.1, 6.02, 6.14, steel);
  quadX(s, GX0, GX1, 0.1, GZ1, GZ1 + 0.16, steel);
  for (let x = 1; x < SX; x += 0.5) quadX(s, x, x + 0.06, 0.02, 0.05, 0.5, [186, 181, 168]); // heater grille
  {
    const [u, v] = s.p(20.9, 0.02, 9.2);
    drawText(ctx, "WELCOME ABOARD", u, v, [64, 74, 96], 1, 0.5);
  }

  /* ---- Left wall: wood, the departures board and the way to the gates ---- */
  s.box(-0.7, 0, 0, SY, 0, H, [240, 238, 232], [214, 209, 197], [204, 198, 184]);
  quadY(s, 0.01, 0, SY, 0, 3, shade(WOOD, 0.98));
  for (let y = 0.25; y < SY; y += 0.42) quadY(s, 0.02, y, y + 0.1, 0.35, 2.92, shade(WOOD, 0.8));
  quadY(s, 0.02, 0, SY, 0, 0.32, [84, 74, 70]);
  quadY(s, 0.03, 0, SY, 2.95, 3.08, [255, 228, 160]); // light strip
  quadY(s, 0.02, 0, SY, 3.08, 3.5, [226, 218, 200]);
  // Way to the gates.
  quadY(s, 0.03, 16.4, 20.6, 0, 5.4, STEEL);
  quadY(s, 0.04, 16.7, 20.3, 0.1, 5.1, [70, 84, 112]);
  // They open for a message that leaves.
  const since = scene.sent ?? 99;
  const open = Math.max(0, Math.min(1, (since - 1.2) / 0.6, (FLY_S + 0.5 - since) / 0.5)) * 1.45;
  if (open > 0) quadY(s, 0.045, 16.8, 20.2, 0.1, 5, [196, 206, 214]), quadY(s, 0.046, 16.8, 20.2, 0.1, 1.5, [168, 172, 178]);
  for (const [y0, side] of [[16.7, -1], [18.55, 1]]) {
    // An open leaf is behind the wall: only the rest of it shows.
    const y = side < 0 ? y0 : y0 + open;
    if (open > 0) {
      const [a, b] = side < 0 ? [y0 + 0.1, y0 + 1.65 - open] : [y0 + 0.1 + open, y0 + 1.65];
      quadY(s, 0.05, a, b, 0.35, 4.95, [132, 172, 200]);
      quadY(s, 0.06, a, b, 2.1, 2.3, [214, 218, 226]);
      continue;
    }
    // Two sliding glass doors, with a push bar and a reflection that follows the wall.
    quadY(s, 0.05, y + 0.12, y + 1.63, 0.35, 4.95, [132, 172, 200]);
    s.poly([[0.055, y + 1.5, 0.5], [0.055, y + 1.0, 0.5], [0.055, y + 0.4, 4.8], [0.055, y + 0.9, 4.8]], [160, 196, 218]);
    quadY(s, 0.06, y + 0.12, y + 1.63, 2.1, 2.3, [214, 218, 226]);
  }
  s.cube(0, 16.3, 0.35, 20.7, 5.7, 7.2, YELLOW);
  {
    const [u, v] = s.p(0.36, 18.5, 6.45);
    drawText(ctx, "GATES", u, v, INK, 1, -0.5);
  }
  // The board.
  s.cube(0, 2.4, 0.4, 14, 3.9, 9, [30, 32, 40]);
  quadY(s, 0.41, 2.6, 13.8, 8.05, 8.85, [44, 48, 60]);
  const line = (str: string, y: number, z: number, c: RGB) => {
    const [u, v] = s.p(0.42, y, z);
    // Left-aligned: the wall runs from y = 13.8 (left) to 2.6 (right).
    drawText(ctx, str, u + (str.length * 6 - 1) / 2, v - ((str.length * 6 - 1) / 2) * 0.5, c, 1, -0.5);
  };
  line("DEPARTURES", 13.4, 8.4, YELLOW);
  const min0 = Math.floor(scene.hour * 60);
  const first = Math.floor(t / 14);
  for (let i = 0; i < 4; i++) {
    const [city, gate, st] = FLIGHTS[(first + i) % FLIGHTS.length];
    const m = (Math.ceil(min0 / 5) * 5 + 10 + i * 25) % 1440;
    const flip = t % 14 < 0.5 && t > 14;
    const z = 7.35 - i * 0.9;
    quadY(s, 0.41, 2.6, 13.8, z - 0.36, z + 0.42, i % 2 ? [36, 38, 48] : [42, 45, 56]);
    line(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, 13.4, z, [236, 236, 228]);
    line(flip ? "......" : city, 10.4, z, [255, 200, 84]);
    line(gate, 6.6, z, [236, 236, 228]);
    const c: RGB = st === "ON TIME" ? [120, 220, 150] : st === "LAST CALL" ? [255, 112, 96] : frameNo % 8 < 5 ? [255, 214, 100] : [140, 120, 70];
    quadY(s, 0.42, 3.5, 4.5, z - 0.2, z + 0.28, c);
  }

  plant(s, 1.2, 15.1, 3, 0.62);

  /* ---- Waiting area under the windows ---- */
  plant(s, 1.5, 1.6, 1, 0.85);
  const seats = (x0: number, n: number, y: number) => {
    s.flat([[x0 - 0.1, y], [x0 + n * 1.45, y], [x0 + n * 1.45, y + 1.5], [x0 - 0.1, y + 1.5]], 0.022, [84, 106, 138]);
    withOutline(s, { x0: x0 - 0.4, y0: y - 0.4, x1: x0 + n * 1.45 + 0.4, y1: y + 1.8, z0: 0, z1: 3 }, (l) => {
      l.cube(x0, y + 0.6, x0 + n * 1.45 - 0.1, y + 0.8, 0.45, 0.62, [120, 126, 138]);
      for (const x of [x0 + 0.4, x0 + n * 1.45 - 0.7]) l.cube(x, y + 0.2, x + 0.2, y + 1.3, 0, 0.45, [104, 110, 122]);
      for (let i = 0; i < n; i++) {
        const x = x0 + i * 1.45;
        l.cube(x, y + 0.05, x + 1.25, y + 0.25, 0.9, 2.15, NAVY);
        l.cube(x, y + 0.2, x + 1.25, y + 1.3, 0.62, 0.95, mix(NAVY, [120, 150, 210], 0.25));
        l.cube(x + 1.27, y + 0.3, x + 1.37, y + 1.2, 0.9, 1.4, STEEL);
      }
    });
  };
  seats(15, 5, 1.3);
  const sitter = (x: number, look: Look, pose: Pose = {}) => figure(ctx, ...s.p(x, 2.75, 0), look, { sit: true, left: true, ...pose });
  sitter(16.1, { skin: [240, 200, 166], hair: [206, 170, 104], top: [92, 150, 130], legs: [74, 82, 108], style: "long" }, { arm: "book", blink: frameNo % 37 === 0 });
  sitter(20.5, { skin: [150, 102, 72], hair: [40, 32, 30], top: [232, 178, 74], legs: [58, 66, 90], style: "curly", glasses: true }, { blink: frameNo % 29 === 0 });
  suitcase(s, 21.3, 3.0, [92, 160, 150], 1.3);
  plant(s, 23.6, 1.8, 2, 0.9);

  /* ---- Behind the desk ---- */
  // Back cabinet with folders and a printer.
  s.flat([[7.6, 4.0], [17, 4.0], [17, 5.0], [7.6, 5.0]], 0.022, [206, 202, 192]);
  withOutline(s, { x0: 7, y0: 2.8, x1: 14, y1: 4.8, z0: 0, z1: 4 }, (l) => {
    l.cube(7.6, 3.2, 13.4, 4.4, 0.15, 1.7, [214, 206, 192]);
    for (let x = 7.7; x < 13.2; x += 1.42) quadX(l, x, x + 1.3, 4.41, 0.3, 1.55, [236, 230, 218]), quadX(l, x + 1.0, x + 1.16, 4.42, 0.95, 1.05, [120, 112, 100]);
    l.cube(7.5, 3.1, 13.5, 4.5, 1.7, 1.86, WOOD);
    for (let i = 0; i < 9; i++) l.cube(7.9 + i * 0.26, 3.4, 8.12 + i * 0.26, 4.1, 1.86, 2.75 + (i % 3) * 0.12, ([[200, 74, 60], [70, 116, 176], [240, 200, 80], [96, 160, 110]] as RGB[])[i % 4]);
    l.cube(11.2, 3.3, 12.8, 4.3, 1.86, 2.6, [226, 228, 232]);
    quadX(l, 11.4, 12.6, 4.31, 1.98, 2.12, INK);
    quadX(l, 11.5, 12.5, 4.33, 1.7, 2.0, [255, 255, 255]);
  });
  const agent = (x: number, look: Look, pose: Pose) => figure(ctx, ...s.p(x, 6.5, 0.5), look, { left: true, ...pose });
  const talk = Math.floor(t / 3) % 3;
  agent(10.4, { skin: [242, 204, 172], hair: [122, 62, 34], top: NAVY, legs: [44, 48, 66], style: "bun", scarf: ORANGE, headset: true }, { arm: talk === 0 ? "up" : "fwd", blink: frameNo % 31 === 0, bob: talk === 1 && frameNo % 6 < 3 ? 1 : 0 });
  agent(14.6, { skin: [128, 84, 58], hair: [34, 28, 28], top: NAVY, legs: [44, 48, 66], style: "short", scarf: ORANGE, cap: [48, 70, 122] }, { arm: "fwd", blink: frameNo % 43 === 5, bob: talk === 2 && frameNo % 6 < 3 ? 1 : 0 });

  /* ---- The desk: rounded ends, wood slats, light under the top ---- */
  const DY0 = 7.2, DY1 = 9.4, DX0 = 8.4, DX1 = 17.2, DZ = DESK_TOP - 0.25;
  const outline = (g: number): P2[] => {
    const r = (DY1 - DY0) / 2;
    const cy = (DY0 + DY1) / 2;
    const pts: P2[] = [];
    for (let i = 0; i <= 14; i++) pts.push([DX1 + Math.cos(-Math.PI / 2 + (i / 14) * Math.PI) * (r + g), cy + Math.sin(-Math.PI / 2 + (i / 14) * Math.PI) * (r + g)]);
    for (let i = 0; i <= 14; i++) pts.push([DX0 + Math.cos(Math.PI / 2 + (i / 14) * Math.PI) * (r + g), cy + Math.sin(Math.PI / 2 + (i / 14) * Math.PI) * (r + g)]);
    return pts;
  };
  s.flat(outline(0.55).map(([x, y]) => [x + 0.15, y + 0.25] as P2), 0.022, [200, 196, 186]);
  withOutline(s, { x0: DX0 - 2, y0: DY0 - 1, x1: DX1 + 2, y1: DY1 + 1, z0: 0, z1: DZ + 0.6 }, (l) => {
    pr(l, outline(-0.18), 0, 0.3, [70, 62, 60]);
    l.prism(outline(0), 0.3, DZ, WOOD, shade(WOOD, 1.02), shade(WOOD, 0.74));
    // Slats: on the straight front, and around the visible round end.
    for (let x = DX0; x < DX1; x += 0.36) quadX(l, x, x + 0.1, DY1 + 0.01, 0.34, DZ - 0.24, shade(WOOD, 0.76)), quadX(l, x + 0.1, x + 0.15, DY1 + 0.01, 0.34, DZ - 0.24, shade(WOOD, 1.2));
    const round = outline(0.01).slice(4, 15);
    round.forEach(([x, y], i) => i && l.poly([[x, y, 0.34], [x + (round[i - 1][0] - x) * 0.3, y + (round[i - 1][1] - y) * 0.3, 0.34], [x + (round[i - 1][0] - x) * 0.3, y + (round[i - 1][1] - y) * 0.3, DZ - 0.24], [x, y, DZ - 0.24]], shade(WOOD, 0.62)));
    l.prism(outline(0.03), DZ - 0.22, DZ, [255, 232, 160], [255, 226, 150], [236, 196, 116]);
    l.prism(outline(0.26), DZ, DZ + 0.24, TOPC, [220, 215, 204], [192, 186, 174]);
    l.flat(outline(-0.02), DZ + 0.245, [252, 250, 245]);
  });
  {
    const [u, v] = s.p(12.8, DY1 + 0.03, 0.92);
    roundel(ctx, u, v, 9, INK, INK);
    roundel(ctx, u, v, 8, YELLOW, INK);
  }
  // On the desk.
  const z = DZ + 0.25;
  const monitor = (x: number) => {
    s.cube(x + 0.3, 7.75, x + 0.8, 8.15, z, z + 0.06, INK);
    s.cube(x + 0.5, 7.9, x + 0.6, 8, z, z + 0.35, INK);
    s.cube(x, 7.88, x + 1.15, 8.0, z + 0.3, z + 1.1, [56, 60, 74]);
    quadX(s, x + 0.06, x + 1.09, 8.01, z + 0.36, z + 1.04, [72, 78, 94]);
    drawLogo(ctx, "circle", ...s.p(x + 0.58, 8.02, z + 0.7), 1, YELLOW);
  };
  monitor(9.4);
  monitor(15.2);
  // Leaflets, bell, coffee, a small globe.
  s.cube(16.7, 8.75, 17.7, 9.05, z, z + 0.12, STEEL);
  for (let i = 0; i < 4; i++) s.cube(16.75 + i * 0.24, 8.8 + (i % 2) * 0.05, 16.94 + i * 0.24, 9, z + 0.1, z + 0.75, ([[200, 74, 60], [70, 116, 176], [96, 160, 110], [240, 200, 80]] as RGB[])[i]);
  pr(s, circle(12.8, 8.75, 0.24, 10), z, z + 0.08, INK);
  pr(s, circle(12.8, 8.75, 0.19, 10), z + 0.08, z + 0.26, [236, 188, 60]);
  s.px(12.8, 8.75, z + 0.36, 2, 2, [255, 236, 160]);
  pr(s, circle(11.7, 8.1, 0.15, 8), z, z + 0.34, [255, 255, 255]);
  s.px(11.7, 8.1, z + 0.35, 3, 1, [110, 70, 46]);
  for (let i = 0; i < 2; i++) s.px(11.7 + Math.sin(t * 2 + i) * 0.08, 8.1, z + 0.55 + ((t * 0.5 + i * 0.5) % 1) * 0.5, 1, 2, [255, 255, 255]);
  s.flat([[13.6, 8.3], [14.5, 8.3], [14.5, 8.9], [13.6, 8.9]], z + 0.01, [255, 255, 255]);
  for (let i = 0; i < 3; i++) s.flat([[13.7, 8.4 + i * 0.15], [14.3, 8.4 + i * 0.15], [14.3, 8.45 + i * 0.15], [13.7, 8.45 + i * 0.15]], z + 0.02, [150, 156, 170]);

  // The sign over the desk stands on two posts, fixed on the counter.
  for (const x of [8.1, 17.8]) s.cube(x - 0.22, 7.86, x + 0.22, 8.3, z, z + 0.1, [104, 110, 124]), s.cube(x - 0.09, 7.98, x + 0.09, 8.16, z + 0.1, 7.4, [150, 156, 168]);
  withOutline(s, { x0: 7, y0: 7.6, x1: 19, y1: 8.6, z0: 7, z1: 10 }, (l) => {
    l.cube(7.3, 7.9, 18.3, 8.25, 7.4, 9.4, YELLOW);
    quadX(l, 15.4, 18.12, 8.26, 7.58, 9.22, INK);
  });
  {
    const [iu, iv] = s.p(8.35, 8.27, 8.4);
    roundel(ctx, iu, iv, 8, INK, YELLOW);
    const [u, v] = s.p(12.2, 8.27, 8.4);
    drawText(ctx, "INFORMATION", u, v, INK, 1, 0.5);
    const [cu, cv] = s.p(16.76, 8.27, 8.4);
    drawText(ctx, scene.clock, cu, cv, [255, 206, 90], 1, 0.5);
  }

  /* ---- Check-in machine, trolley ---- */
  shadow(s, 21.8, 8.6, 1.05);
  withOutline(s, { x0: 20.6, y0: 7.4, x1: 22.8, y1: 9.4, z0: 0, z1: 4.6 }, (l) => {
    l.cube(21, 7.9, 22.4, 8.9, 0, 0.25, [70, 76, 90]);
    l.cube(21.15, 8, 22.25, 8.75, 0.25, 3.6, [236, 236, 232]);
    quadX(l, 21.27, 22.13, 8.76, 1.95, 3.35, INK);
    quadX(l, 21.35, 22.05, 8.77, 2.05, 3.27, mix([74, 150, 214], [120, 196, 240], (Math.sin(t * 2) + 1) / 2));
    quadX(l, 21.45, 21.95, 8.78, 2.85, 3.05, [255, 255, 255]);
    quadX(l, 21.45, 21.95, 8.78, 2.25, 2.5, [250, 206, 40]);
    quadX(l, 21.4, 22.0, 8.77, 1.45, 1.58, INK);
    quadX(l, 21.5, 21.9, 8.8, 1.15, 1.5, [255, 255, 255]);
    l.cube(21.15, 8, 22.25, 8.75, 3.6, 4.15, ORANGE);
  });

  /* ---- Travellers at the desk (seen from behind) ---- */
  const at = (x: number, y: number, r = 0.5) => (shadow(s, x + 0.1, y + 0.05, r), s.p(x, y, 0));
  figure(ctx, ...at(11, 11), { skin: [236, 190, 150], hair: [84, 54, 36], top: [72, 128, 96], legs: [70, 84, 122], style: "short", pack: [206, 84, 62] }, { back: true, arm: talk === 1 ? "up" : undefined });
  suitcase(s, 12.1, 11.2, [66, 112, 176]);
  figure(ctx, ...at(16.2, 11), { skin: [246, 214, 184], hair: [230, 190, 110], top: [196, 92, 116], legs: [58, 60, 84], style: "long", skirt: true }, { back: true, bob: talk === 0 && frameNo % 8 < 4 ? 1 : 0 });
  // Child with a balloon.
  {
    const [u, v] = at(17.9, 11.3, 0.4);
    figure(ctx, u, v, { skin: [246, 214, 184], hair: [214, 168, 92], top: [250, 206, 40], legs: [72, 104, 160], stripes: [214, 104, 44] }, { small: true, arm: "up", bob: frameNo % 6 < 3 ? 1 : 0 });
    // The balloon sways above the hand.
    const [bx, by] = [Math.round(u) + 6 + Math.round(Math.sin(t * 1.3) * 1.5), Math.round(v) - 56];
    for (let i = 0; i < 24; i++) ctx.fillStyle = rgb([120, 124, 134]), ctx.fillRect(Math.round(u + 5 + ((bx - u - 5) * (24 - i)) / 24), by + 8 + i, 1, 1);
    for (const [r, c] of [[8, INK], [7, [224, 74, 62]]] as [number, RGB][]) for (let dy = -r; dy <= r + 1; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx * 1.25 + dy * dy <= r * r) ctx.fillStyle = rgb(dx + dy > 5 ? shade(c, 0.84) : c), ctx.fillRect(bx + dx, by + dy, 1, 1);
    ctx.fillStyle = rgb([255, 190, 180]);
    ctx.fillRect(bx - 3, by - 4, 2, 3);
  }

  /* ---- The queue ---- */
  const Q: P2[] = [[9, 13.4], [13.2, 13.4], [17.4, 13.4], [17.4, 17], [13.2, 17], [9, 17]];
  belt(s, Q[0], Q[1]);
  belt(s, Q[1], Q[2]);
  for (const p of Q.slice(0, 3)) post(s, ...p);
  figure(ctx, ...at(12.3, 14.9), { skin: [178, 122, 86], hair: [30, 26, 28], top: [120, 96, 170], legs: [52, 56, 74], style: "bun", glasses: true }, { blink: frameNo % 33 === 3, arm: "book" });
  suitcase(s, 13.2, 15.1, [226, 146, 62], 1.35);
  figure(ctx, ...at(16.4, 14.9), { skin: [240, 200, 168], hair: [200, 200, 204], top: [104, 116, 132], legs: [92, 78, 66], style: "bald", glasses: true }, { blink: frameNo % 41 === 9 });
  s.cube(17.0, 15.3, 17.7, 15.7, 0.05, 0.75, [122, 82, 54]);
  s.cube(17.25, 15.45, 17.45, 15.55, 0.75, 0.92, INK);
  belt(s, Q[4], Q[3]);
  belt(s, Q[5], Q[4]);
  for (const p of [Q[5], Q[4], Q[3]]) post(s, ...p);

  // A round bench with a small tree.
  shadow(s, 22.6, 12.9, 2.3);
  withOutline(s, { x0: 19.4, y0: 9.6, x1: 25.4, y1: 15.6, z0: 0, z1: 7.5 }, (l) => {
    pr(l, circle(22.4, 12.6, 1.75, 24), 0, 0.5, [92, 98, 110]);
    pr(l, circle(22.4, 12.6, 1.95, 24), 0.5, 0.8, WOOD);
    for (let i = 0; i < 24; i++) {
      const [c, d] = [Math.cos((i / 24) * Math.PI * 2), Math.sin((i / 24) * Math.PI * 2)];
      for (let q = 1.1; q < 1.9; q += 0.06) l.px(22.4 + c * q, 12.6 + d * q, 0.81, 1, 1, shade(WOOD, 0.86));
    }
    pr(l, circle(22.4, 12.6, 1.05, 18), 0.8, 1.3, [240, 238, 232]);
    l.flat(circle(22.4, 12.6, 0.9, 18), 1.31, [92, 66, 46]);
    l.cube(22.25, 12.45, 22.55, 12.75, 1.3, 3.2, [128, 88, 58]);
    for (let i = 0; i < 260; i++) {
      // Leaves on a ball, the lower ones first; light comes from the top left.
      const h = -1 + (2 * i) / 260;
      const w = Math.sqrt(1 - h * h);
      const a = i * 2.4;
      const [dx, dy] = [Math.cos(a) * w, Math.sin(a) * w];
      if (dx + dy < -0.9) continue;
      l.px(22.4 + dx * 1.2, 12.6 + dy * 1.2, 4.1 + h * 1.35, 7, 6, mix([50, 122, 74], [150, 204, 104], Math.max(0, Math.min(1, 0.42 + h * 0.4 + (dy - dx) * 0.22 + (rnd(i, 70) - 0.5) * 0.3))));
    }
  });
  figure(ctx, ...s.p(21.5, 14.8, 0), { skin: [204, 150, 110], hair: [52, 36, 32], top: [84, 140, 190], legs: [60, 64, 84], style: "short", headset: true }, { sit: true, left: true, arm: "book", blink: frameNo % 39 === 11 });

  /* ---- Someone walks past with a case ---- */
  {
    const span = SX - 3;
    const p = (t * 1.5) % (span * 2 + 8);
    const right = p < span + 4;
    const x = 1.5 + Math.max(0, Math.min(span, right ? p : span * 2 + 8 - p));
    const rest = (right ? p : p - span - 4) > span;
    if (right) suitcase(s, x - 1.7, 19.8, [120, 74, 140], 1.35);
    figure(ctx, ...at(x, 20.1), { skin: [232, 186, 148], hair: [60, 42, 34], top: [226, 222, 212], legs: [66, 78, 112], style: "short", scarf: [70, 140, 160] }, { left: !right, step: rest ? undefined : frameNo });
    if (!right) suitcase(s, x + 1.1, 19.8, [120, 74, 140], 1.35);
  }

  /* ---- A message was sent: it flies from the desk to the gates, as a folded paper plane ---- */
  if (scene.sent != null && scene.sent < FLY_S) {
    const f = Math.max(0, scene.sent) / FLY_S;
    // Its trail: short dashes along the path.
    for (let i = 2; i < 13; i++) {
      const [g0, g1] = [f - i * 0.03, f - i * 0.03 + 0.014];
      if (g0 <= 0) continue;
      const [a, b] = [flightAt(g0), flightAt(g1)];
      s.poly([a, b, [b[0], b[1], b[2] + 0.14], [a[0], a[1], a[2] + 0.14]], ORANGE);
    }
    const [px, py, pz] = flightAt(f);
    const [qx, qy, qz] = flightAt(Math.min(1, f + 0.02));
    const n = Math.hypot(qx - px, qy - py) || 1;
    const [dx, dy] = f < 0.02 || f > 0.97 ? [-0.8, 0.6] : [(qx - px) / n, (qy - py) / n];
    const climb = f > 0.97 ? 0 : Math.max(-0.35, Math.min(0.45, (qz - pz) / n));
    if (px > 0.2) {
      /** a: forwards, b: to its left, h: up. */
      const P = (a: number, b: number, h: number): [number, number, number] => [px + dx * a - dy * b, py + dy * a + dx * b, pz + a * climb + h];
      const [nose, tail, keel] = [P(1.5, 0, 0), P(-1.2, 0, 0), P(-1.2, 0, -0.62)];
      withOutline(s, { x0: px - 2, y0: py - 2, x1: px + 2, y1: py + 2, z0: pz - 2, z1: pz + 2 }, (l) => {
        const far = -dy + dx > 0 ? -1 : 1; // the wing away from the viewer comes first
        l.poly([nose, P(-1.2, far * 0.2, 0.05), P(-1.2, far * 1.15, 0.3)], [226, 231, 240]);
        l.poly([nose, tail, keel], [150, 160, 180]);
        l.poly([nose, P(-1.2, -far * 0.2, 0.05), P(-1.2, -far * 1.15, 0.3)], [255, 255, 255]);
      });
    }
  }
  snapAlpha(ctx, DESK_W, DESK_H);
}
