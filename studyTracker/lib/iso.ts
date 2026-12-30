/**
 * Pixel-art isometric renderer for the airport.
 *
 * Everything is drawn as simple "prisms" (a flat footprint extruded up) on a
 * canvas that the page shows with `image-rendering: pixelated`. After drawing,
 * alpha is snapped to 0/255 so every edge stays crisp.
 *
 * World axes: x runs to the screen's right-down, y to its left-down, z is up.
 * `k` is the number of canvas pixels per world unit: a bigger k gives smaller
 * pixels and more detail.
 */

import { PLANE_MODELS, findModel, type PlaneModel } from "@/config/plane-models";
import { PLANE_CLASSES } from "@/config/planes";
import { liveryFor, type Livery, type LogoShape } from "@/config/airlines";
import type { WarTag } from "./war";

/** Find a model by id; falls back to the first model of the class with that size. */
import { contours, makeLand, type Disc, type IslandId, type Land } from "./island";
import { SLAB, drawBridge, drawLand, drawRunway, drawWaters, fillLoops, sightObjects, sightsOf, treeObjects } from "./island-draw";
import { drawMapCar } from "./studying";
import { islandHoliday } from "./holiday-scene";
export function getModel(id: string | null | undefined, size: number): PlaneModel {
  const found = findModel(id);
  if (found) return found;
  const cls = PLANE_CLASSES.find((c) => c.size === size) ?? PLANE_CLASSES[0];
  return (PLANE_MODELS[cls.id] ?? Object.values(PLANE_MODELS)[0])[0];
}

export type IsoWeek = {
  key: string;
  code: string;
  status: "future" | "unopened" | "building" | "parked" | "wreck";
  size: number;
  number: number;
  /** Plane model id (see config/plane-models.ts). */
  model: string | null;
  /** Blocus week (military paint). */
  war?: WarTag | null;
  /** Its owner is studying right now: a follow-me car stands behind the plane. */
  studying?: boolean;
};
export type IsoSatellite = { letter: string; month: string; built: boolean; weeks: IsoWeek[] };
export type IsoTerminal = { name: string; built: boolean; satellites: IsoSatellite[] };
export type IsoModel = { terminals: IsoTerminal[]; /** The current week is in a blocus: war skin for the whole island. Past blocus gates keep it on their own. */ war?: boolean; /** Shape of the land, given to the account when it was created. */ island?: IslandId };

export type HitSpot = { key: string; x: number; y: number; r: number }; // percent of canvas size
export type LabelSpot = { text: string; x: number; y: number; kind: "terminal" | "satellite"; built: boolean };

export type P2 = [number, number];
export type RGB = [number, number, number];

export const C = {
  grass: [118, 190, 104] as RGB,
  grassL: [86, 156, 82] as RGB,
  grassR: [64, 124, 70] as RGB,
  earthL: [134, 98, 66] as RGB,
  earthR: [104, 74, 50] as RGB,
  water: [92, 178, 196] as RGB,
  waterL: [58, 128, 150] as RGB,
  waterR: [44, 104, 126] as RGB,
  tarmac: [150, 156, 163] as RGB,
  tarmacD: [138, 144, 151] as RGB,
  runway: [78, 83, 92] as RGB,
  white: [245, 245, 240] as RGB,
  found: [198, 202, 207] as RGB,
  foundEdge: [226, 228, 231] as RGB,
  term: [236, 232, 222] as RGB,
  termL: [206, 199, 184] as RGB,
  termR: [170, 161, 142] as RGB,
  glass: [104, 166, 214] as RGB,
  glassL: [80, 136, 186] as RGB,
  glassR: [58, 110, 160] as RGB,
  window: [38, 52, 74] as RGB,
  fin: [214, 110, 55] as RGB,
  finD: [180, 82, 38] as RGB,
  shadow: [118, 124, 131] as RGB,
  scaffold: [250, 196, 60] as RGB,
  scaffoldD: [206, 150, 36] as RGB,
  stand: [250, 210, 60] as RGB,
  trunk: [120, 80, 50] as RGB,
  leaf: [70, 150, 80] as RGB,
  leafD: [48, 112, 58] as RGB,
  debris: [120, 120, 118] as RGB,
  debrisD: [92, 92, 90] as RGB,
  scorch: [104, 100, 96] as RGB,
  cone: [250, 140, 40] as RGB,
  outline: [36, 40, 48] as RGB,
  primer: [156, 190, 138] as RGB,
  primerD: [128, 160, 114] as RGB,
  blueprint: [150, 190, 230] as RGB,
};

/** War mode (blocus): drab, dusty colours for the whole airport. */
const WAR_COLORS: Partial<Record<keyof typeof C, RGB>> = {
  grass: [126, 136, 88],
  grassL: [98, 108, 66],
  grassR: [78, 86, 52],
  earthL: [116, 96, 70],
  earthR: [92, 76, 56],
  water: [84, 132, 150],
  waterL: [58, 98, 116],
  waterR: [44, 80, 98],
  tarmac: [132, 134, 128],
  tarmacD: [120, 122, 116],
  runway: [72, 74, 70],
  found: [170, 168, 150],
  foundEdge: [196, 192, 172],
  term: [168, 160, 128],
  termL: [138, 130, 102],
  termR: [110, 104, 82],
  glass: [86, 104, 98],
  glassL: [66, 84, 80],
  glassR: [52, 68, 64],
  leaf: [86, 110, 62],
  leafD: [64, 84, 46],
  cone: [196, 160, 70],
};
const PEACE_COLORS: Partial<Record<keyof typeof C, RGB>> = Object.fromEntries(Object.keys(WAR_COLORS).map((k) => [k, C[k as keyof typeof C]]));

/** Run `fn` with the war palette when `war` is true (and restore the normal one after). */
export function withPalette<T>(war: boolean, fn: () => T): T {
  if (!war) return fn();
  Object.assign(C, WAR_COLORS);
  try {
    return fn();
  } finally {
    Object.assign(C, PEACE_COLORS);
  }
}

export const rgb = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;
export const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const shade = (c: RGB, f: number): RGB => [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(c[i] * f)))) as RGB;

export class Iso {
  /** ox/oy: screen origin, k: pixels per world unit. */
  constructor(public ctx: CanvasRenderingContext2D, public ox: number, public oy: number, public k = 1) {}
  /** Camera turn around a vertical axis at (rcx, rcy), in radians. Keep it within ±0.7. */
  rot = 0;
  rcx = 0;
  rcy = 0;
  private rc = 1;
  private rs = 0;
  /** Turn the camera: the world is rotated by `rot` around (cx, cy) before projection. */
  turn(rot: number, cx: number, cy: number) {
    this.rot = rot;
    this.rcx = cx;
    this.rcy = cy;
    this.rc = Math.cos(rot);
    this.rs = Math.sin(rot);
    return this;
  }
  /** Same camera on another canvas / origin. */
  like(ctx: CanvasRenderingContext2D, ox = this.ox, oy = this.oy) {
    return new Iso(ctx, ox, oy, this.k).turn(this.rot, this.rcx, this.rcy);
  }
  /** A world direction as seen after the camera turn (for face culling). */
  dir(nx: number, ny: number): P2 {
    return this.rot ? [nx * this.rc - ny * this.rs, nx * this.rs + ny * this.rc] : [nx, ny];
  }
  p(x: number, y: number, z = 0): P2 {
    if (this.rot) {
      const dx = x - this.rcx;
      const dy = y - this.rcy;
      x = this.rcx + dx * this.rc - dy * this.rs;
      y = this.rcy + dx * this.rs + dy * this.rc;
    }
    return [this.ox + (x - y) * this.k, this.oy + ((x + y) / 2 - z) * this.k];
  }
  poly(pts: [number, number, number][], fill: RGB) {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y, z], i) => {
      const [u, v] = this.p(x, y, z);
      if (i) c.lineTo(u, v);
      else c.moveTo(u, v);
    });
    c.closePath();
    c.fillStyle = rgb(fill);
    c.fill();
  }
  flat(pts: P2[], z: number, fill: RGB) {
    this.poly(pts.map(([x, y]) => [x, y, z]), fill);
  }
  /** Extrude a convex footprint from z0 to z1. */
  prism(pts: P2[], z0: number, z1: number, top: RGB, left: RGB, right: RGB) {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      let nx = b[1] - a[1];
      let ny = -(b[0] - a[0]);
      const mx = (a[0] + b[0]) / 2 - cx;
      const my = (a[1] + b[1]) / 2 - cy;
      if (nx * mx + ny * my < 0) {
        nx = -nx;
        ny = -ny;
      }
      [nx, ny] = this.dir(nx, ny);
      if (nx + ny <= 0) continue;
      const t = (nx / (Math.abs(nx) + Math.abs(ny)) + 1) / 2; // 0 = faces +y (left), 1 = faces +x (right)
      this.poly([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], mix(left, right, t));
    }
    this.flat(pts, z1, top);
  }
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, top: RGB, left: RGB, right: RGB) {
    this.prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, top, left, right);
  }
  /** Shaded box from a single colour. */
  cube(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: RGB) {
    this.box(x0, y0, x1, y1, z0, z1, c, shade(c, 0.84), shade(c, 0.68));
  }
  /** A pixel-snapped rectangle of w×h canvas pixels at a world point. */
  px(x: number, y: number, z: number, w: number, h: number, c: RGB) {
    const [u, v] = this.p(x, y, z);
    this.ctx.fillStyle = rgb(c);
    this.ctx.fillRect(Math.round(u - w / 2), Math.round(v - h / 2), w, h);
  }
}

export const circle = (cx: number, cy: number, r: number, n = 24): P2[] =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r] as P2);

/** Local frame: a along the plane (from its nose), b across it. */
export function frame(nx: number, ny: number, ang: number) {
  const d: P2 = [Math.cos(ang), Math.sin(ang)];
  const q: P2 = [-Math.sin(ang), Math.cos(ang)];
  const at = (a: number, b: number): P2 => [nx + d[0] * a + q[0] * b, ny + d[1] * a + q[1] * b];
  const rect = (a0: number, a1: number, b0: number, b1: number): P2[] => [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)];
  return { at, rect };
}

export function planeDims(size: number) {
  return { L: 5 + size * 2.4, fw: 0.7 + size * 0.22, ws: 1.4 + size * 0.8 };
}

export function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Snap alpha so every edge is a hard pixel edge. */
export function snapAlpha(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  ctx.putImageData(img, 0, 0);
}

/* ---------- Tiny 3×5 pixel font (registrations, names, signs) ---------- */

const GLYPHS: Record<string, string> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", E: "111100110100111",
  F: "111100110100100", G: "011100101101011", H: "101101111101101", I: "111010010010111", J: "001001001101010",
  K: "101101110101101", L: "100100100100111", M: "101111111101101", N: "110101101101101", O: "010101101101010",
  P: "110101110100100", Q: "010101101110011", R: "110101110101101", S: "011100010001110", T: "111010010010010",
  U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101", Y: "101101010010010",
  Z: "111001010100111", "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
  "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010", "8": "111101111101111",
  "9": "111101111001110", "-": "000000111000000", ".": "000000000000010", " ": "000000000000000", "·": "000000010000000", "+": "000010111010000", ":": "000010000010000",
};

/* A finer 5×7 font for scene text. Scenes that call beginText() queue their
 * text instead of drawing it; the text is then drawn on top of the scene at a
 * finer pixel size (half-size pixels on a retina screen), so it reads better
 * while keeping the pixel-art look. */
export const FONT7: Record<string, string> = {
  "A": "01110100011000111111100011000110001",
  "B": "11110100011000111110100011000111110",
  "C": "01110100011000010000100001000101110",
  "D": "11110100011000110001100011000111110",
  "E": "11111100001000011110100001000011111",
  "F": "11111100001000011110100001000010000",
  "G": "01110100011000010111100011000101111",
  "H": "10001100011000111111100011000110001",
  "I": "01110001000010000100001000010001110",
  "J": "00111000100001000010000101001001100",
  "K": "10001100101010011000101001001010001",
  "L": "10000100001000010000100001000011111",
  "M": "10001110111010110101100011000110001",
  "N": "10001100011100110101100111000110001",
  "O": "01110100011000110001100011000101110",
  "P": "11110100011000111110100001000010000",
  "Q": "01110100011000110001101011001001101",
  "R": "11110100011000111110101001001010001",
  "S": "01111100001000001110000010000111110",
  "T": "11111001000010000100001000010000100",
  "U": "10001100011000110001100011000101110",
  "V": "10001100011000110001100010101000100",
  "W": "10001100011000110101101011010101010",
  "X": "10001100010101000100010101000110001",
  "Y": "10001100010101000100001000010000100",
  "Z": "11111000010001000100010001000011111",
  "0": "01110100011001110101110011000101110",
  "1": "00100011000010000100001000010001110",
  "2": "01110100010000100010001000100011111",
  "3": "11111000100010000010000011000101110",
  "4": "00010001100101010010111110001000010",
  "5": "11111100001111000001000011000101110",
  "6": "00110010001000011110100011000101110",
  "7": "11111000010001000100010000100001000",
  "8": "01110100011000101110100011000101110",
  "9": "01110100011000101111000010001001100",
  "-": "00000000000000011111000000000000000",
  ".": "00000000000000000000000000110001100",
  " ": "00000000000000000000000000000000000",
  "·": "00000000000000001100011000000000000",
  "+": "00000001000010011111001000010000000",
  ":": "00000011000110000000011000110000000",
};
type QueuedText = { text: string; cx: number; cy: number; color: RGB; g: number; slope: number; curve?: (dx: number) => number; /** Shrunk with the camera (zooming out). */ zoom?: number };
let textQueue: QueuedText[] | null = null;
let textScale = 1;
let textOff: [number, number] = [0, 0];
const px7 = (g: number, scale: number) => Math.max(1, Math.round(g * scale * (g >= 2 ? 0.75 : 1)));
export function beginText(scale: number) {
  textQueue = [];
  textScale = scale;
}
export function takeText() {
  const q = textQueue ?? [];
  textQueue = null;
  return q;
}
export function queueTexts(list: QueuedText[]) {
  textQueue?.push(...list);
}
export function textQueueLength() {
  return textQueue?.length ?? 0;
}
export function textQueueSlice(from: number) {
  return textQueue ? textQueue.slice(from) : [];
}
/** Size of a text in canvas pixels, for the font that will actually be used. */
export function textSize(text: string, g = 1) {
  if (!textQueue) return { w: textWidth(text, g), h: 5 * g };
  const p = px7(g, textScale);
  return { w: ((text.length * 6 - 1) * p) / textScale, h: (7 * p) / textScale };
}
function flushText(ctx: CanvasRenderingContext2D, list: QueuedText[], scale: number) {
  for (const t of list) {
    const p = px7(t.g, scale) * (t.zoom ?? 1);
    if (p < 0.45) continue; // too far away to read
    const chars = [...t.text.toUpperCase()];
    const w = (chars.length * 6 - 1) * p;
    const x0 = Math.round(t.cx * scale - w / 2);
    const y0 = t.cy * scale - (7 * p) / 2;
    ctx.fillStyle = rgb(t.color);
    chars.forEach((ch, i) => {
      const gl = FONT7[ch] ?? FONT7[" "];
      for (let c = 0; c < 5; c++) {
        const X = x0 + (i * 6 + c) * p;
        const dx = X + p / 2 - (x0 + w / 2);
        const Y = Math.round(y0 + (t.curve ? t.curve(dx / scale) * scale : t.slope * dx));
        for (let r = 0; r < 7; r++) if (gl[r * 5 + c] === "1") ctx.fillRect(X, Y + r * p, p, p);
      }
    });
  }
}

/** What is drawn on the full-size canvas after the scene, in canvas pixels × `scale`. */
type FinePainter = (ctx: CanvasRenderingContext2D, scale: number) => void;
let fineLayer: FinePainter[] | null = null;
/** Draw something finer than the pixels of the scene, on top of it (only inside `hiResRender`). */
export function onFineLayer(fn: FinePainter) {
  fineLayer?.push(fn);
}

let baseCanvas: HTMLCanvasElement | null = null;
/**
 * Draw a scene on a base canvas of w×h, copy it `scale` times bigger to `out`
 * (hard pixels), then draw its text at the finer resolution.
 */
export function hiResRender(out: HTMLCanvasElement, w: number, h: number, scale: number, draw: (base: HTMLCanvasElement) => void) {
  baseCanvas ??= document.createElement("canvas");
  if (baseCanvas.width !== w) baseCanvas.width = w;
  if (baseCanvas.height !== h) baseCanvas.height = h;
  beginText(scale);
  let q: QueuedText[] = [];
  let fine: FinePainter[] = [];
  fineLayer = [];
  try {
    draw(baseCanvas);
  } finally {
    q = takeText();
    fine = fineLayer;
    fineLayer = null;
  }
  const W = Math.round(w * scale);
  const H = Math.round(h * scale);
  if (out.width !== W) out.width = W;
  if (out.height !== H) out.height = H;
  const o = out.getContext("2d")!;
  o.imageSmoothingEnabled = false;
  o.clearRect(0, 0, W, H);
  o.drawImage(baseCanvas, 0, 0, w, h, 0, 0, W, H);
  flushText(o, q, scale);
  for (const f of fine) f(o, scale);
}

/** 2 on retina-class screens, 1 otherwise. */
export const textScaleFor = () => (typeof window !== "undefined" && window.devicePixelRatio >= 1.5 ? 2 : 1);

export function textWidth(text: string, g = 1) {
  return Math.max(0, text.length * 4 - 1) * g;
}

/**
 * Draw pixel text centred on (cx, cy) in canvas pixels. `slope` shears it so
 * it follows a surface (0.5 for a wall along x, -0.5 along y).
 */
export function drawText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, color: RGB, g = 1, slope = 0, curve?: (dx: number) => number, zoom = 1) {
  if (textQueue) {
    textQueue.push({ text, cx: cx + textOff[0], cy: cy + textOff[1], color, g, slope, curve, zoom });
    return;
  }
  const w = textWidth(text, g);
  const x0 = Math.round(cx - w / 2);
  const y0 = cy - (5 * g) / 2;
  ctx.fillStyle = rgb(color);
  [...text.toUpperCase()].forEach((ch, i) => {
    const gl = GLYPHS[ch] ?? GLYPHS[" "];
    for (let c = 0; c < 3; c++) {
      const X = x0 + (i * 4 + c) * g;
      const Y = Math.round(y0 + (curve ? curve(X - x0 - w / 2) : slope * (X - x0 - w / 2)));
      for (let r = 0; r < 5; r++) if (gl[r * 3 + c] === "1") ctx.fillRect(X, Y + r * g, g, g);
    }
  });
}

/** A logo stamped in canvas pixels, centred on (cx, cy), about `r` pixels across. */
export function drawLogo(ctx: CanvasRenderingContext2D, shape: LogoShape, cx: number, cy: number, r: number, color: RGB) {
  ctx.fillStyle = rgb(color);
  const R = Math.max(1, Math.round(r));
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x, y);
      let on = false;
      if (shape === "disc") on = d <= R;
      else if (shape === "ring") on = d <= R && d >= R - Math.max(1, R * 0.45);
      else if (shape === "diamond") on = Math.abs(x) + Math.abs(y) <= R;
      else if (shape === "bars") on = Math.abs(y) <= R && (Math.round(y + R) % 3 !== 2) && Math.abs(x) <= R - Math.abs(y) * 0.3;
      else if (shape === "star") on = Math.abs(x) * Math.abs(y) <= R * 0.35 && d <= R;
      else if (shape === "bird") on = Math.abs(y + Math.abs(x) * 0.6 - R * 0.2) <= Math.max(0.6, R * 0.25) && Math.abs(x) <= R;
      if (on) ctx.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
    }
}

/* ---------- Plane drawing ---------- */

/** Build steps of a plane, in order. A plane with `parts = 10` is finished. */
export const PART_NAMES = [
  "Landing gear",
  "Nose section",
  "Centre fuselage",
  "Rear fuselage",
  "Left wing",
  "Right wing",
  "Tail",
  "Engines",
  "Cockpit and windows",
  "Paint and livery",
] as const;
export const PART_COUNT: number = PART_NAMES.length;

export type PlaneOpts = {
  /** Paint job. Defaults to the livery of the seed "demo". */
  livery?: Livery | null;
  /** How many build steps are done (0–10). Default: finished. */
  parts?: number;
  /** Old "scaffolding" look used on the island for the current week. */
  building?: boolean;
  /** Draw only these parts (used to put a tailplane or wing back over a truck). No text. */
  only?: ReadonlySet<PlanePart>;
  /** Leave out the painted titles and registration (moving planes). */
  noText?: boolean;
};
/** Parts of a plane by side: L = left wing side (+b), R = right. */
export type PlanePart = "body" | "fin" | "gear" | "wingL" | "wingR" | "engL" | "engR" | "stabL" | "stabR";

// The plane models themselves live in ./plane.ts (round fuselage, engines, gear, doors).
export { bodyProfile, planeZ, planeDoors, planeGeom, planeHit, planeHitPart, drawPlaneShadow, drawCastShadow, drawPlane } from "./plane";
import { bodyProfile, drawPlane, drawPlaneShadow } from "./plane";

/* ---------- Outlined layers ---------- */

let scratch: HTMLCanvasElement | null = null;

/**
 * Draw something on its own layer and give it a one-pixel dark outline, so
 * planes stand out from the tarmac. `box` is the world box it fits in.
 */
export function withOutline(s: Iso, box: { x0: number; y0: number; x1: number; y1: number; z0: number; z1: number }, draw: (layer: Iso) => void, color: RGB = C.outline) {
  const pts: P2[] = [];
  for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) for (const z of [box.z0, box.z1]) pts.push(s.p(x, y, z));
  const bx = Math.floor(Math.min(...pts.map((p) => p[0]))) - 2;
  const by = Math.floor(Math.min(...pts.map((p) => p[1]))) - 2;
  const bw = Math.ceil(Math.max(...pts.map((p) => p[0]))) - bx + 3;
  const bh = Math.ceil(Math.max(...pts.map((p) => p[1]))) - by + 3;
  if (bw <= 0 || bh <= 0 || bw > 4000 || bh > 4000) return;
  if (!scratch) scratch = document.createElement("canvas");
  if (scratch.width < bw) scratch.width = bw;
  if (scratch.height < bh) scratch.height = bh;
  const c = scratch.getContext("2d", { willReadFrequently: true })!;
  c.clearRect(0, 0, bw, bh);
  const layer = s.like(c, s.ox - bx, s.oy - by);
  const prevOff = textOff;
  textOff = [prevOff[0] + bx, prevOff[1] + by];
  try {
    draw(layer);
  } finally {
    textOff = prevOff;
  }
  const img = c.getImageData(0, 0, bw, bh);
  const d = img.data;
  const solid = new Uint8Array(bw * bh);
  for (let i = 0; i < bw * bh; i++) {
    solid[i] = d[i * 4 + 3] >= 110 ? 1 : 0;
    d[i * 4 + 3] = solid[i] ? 255 : 0;
  }
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < bw - 1 && solid[i + 1]) || (y > 0 && solid[i - bw]) || (y < bh - 1 && solid[i + bw])) {
        d[i * 4] = color[0];
        d[i * 4 + 1] = color[1];
        d[i * 4 + 2] = color[2];
        d[i * 4 + 3] = 255;
      }
    }
  c.putImageData(img, 0, 0);
  s.ctx.drawImage(scratch, 0, 0, bw, bh, bx, by, bw, bh);
}

/** World box around a plane with its nose at (nx, ny). */
export function planeBox(nx: number, ny: number, m: PlaneModel, lift = 0) {
  const R = m.length + m.wing.span + 1;
  return { x0: nx - R, y0: ny - R, x1: nx + R, y1: ny + R, z0: -0.5 + lift, z1: m.height + 6 + lift };
}

/** Plane with shadow and outline in one call. */
export function drawPlaneOutlined(s: Iso, nx: number, ny: number, ang: number, m: PlaneModel, opts: PlaneOpts = {}) {
  const parts = opts.parts ?? PART_COUNT;
  drawPlaneShadow(s, nx, ny, ang, m, 0.8, parts);
  if (parts <= 0) return;
  withOutline(s, planeBox(nx, ny, m), (l) => drawPlane(l, nx, ny, ang, m, opts));
}

/** Pale outline of the whole plane painted on the floor: "it will look like this". */
export function drawBlueprint(s: Iso, nx: number, ny: number, ang: number, m: PlaneModel, color: RGB = [174, 186, 198]) {
  const f = frame(nx, ny, ang);
  const { L, fw } = bodyProfile(m);
  const W = m.wing;
  const aw = L * W.pos;
  const ct = W.chord * 0.42;
  const wing = (sg: number): P2[] => {
    const tip = aw + W.sweep * W.span;
    return [f.at(aw, 0), f.at(tip, sg * W.span), f.at(tip + ct, sg * W.span), f.at(aw + W.chord, 0)];
  };
  s.flat(f.rect(0.2, L, -fw - 0.15, fw + 0.15), 0.02, color);
  s.flat(wing(1), 0.02, color);
  s.flat(wing(-1), 0.02, color);
  s.flat(f.rect(L - 2.4, L - 0.3, -W.span * 0.36, W.span * 0.36), 0.02, color);
}

export function drawScaffold(s: Iso, nx: number, ny: number, ang: number, size: number) {
  const { L, ws } = planeDims(Math.max(size, 2));
  const f = frame(nx, ny, ang);
  const h = 4 + size * 0.6;
  const posts = [f.at(L * 0.2, -ws - 0.8), f.at(L * 0.2, ws + 0.8), f.at(L * 0.8, -ws - 0.8), f.at(L * 0.8, ws + 0.8)];
  for (const [x, y] of posts) s.box(x - 0.25, y - 0.25, x + 0.25, y + 0.25, 0, h, C.scaffold, C.scaffoldD, C.scaffoldD);
  s.prism(f.rect(L * 0.2 - 0.2, L * 0.2 + 0.2, -ws - 0.8, ws + 0.8), h - 0.4, h, C.scaffold, C.scaffoldD, C.scaffoldD);
  s.prism(f.rect(L * 0.8 - 0.2, L * 0.8 + 0.2, -ws - 0.8, ws + 0.8), h - 0.4, h, C.scaffold, C.scaffoldD, C.scaffoldD);
}

/** Easter egg: a week with no study leaves a wrecked plane at its gate. */
export function drawWreck(s: Iso, nx: number, ny: number, ang: number, seed: string) {
  const f = frame(nx, ny, ang);
  const r = hash(seed);
  const [sx, sy] = f.at(6, 0);
  s.flat(circle(sx, sy, 6.5, 14).map(([x, y], i) => [x + Math.sin(i * 2.1) * 0.8, y] as P2), 0.04, C.scorch);
  const piece = (a: number, b: number, len: number, w: number, rot: number, h: number) => {
    const g = frame(...f.at(a, b), ang + rot);
    s.prism(g.rect(0, len, -w, w), 0.3, 0.3 + h, C.debris, C.debrisD, C.debrisD);
  };
  piece(1, -0.5, 5, 1.2, 0.4 + r * 0.3, 1.8);
  piece(7, 1.5, 4.5, 1.1, -0.7 - r * 0.4, 1.6);
  piece(4.5, -4, 5, 0.6, 1.3, 0.4); // snapped wing
  const fin = frame(...f.at(10.5, -1), ang + 2.2);
  s.prism(fin.rect(0, 2.4, -0.4, 0.4), 0, 1.2, C.fin, C.finD, C.finD);
  for (const [a, b] of [[0, -6], [0, 6], [12, -6], [12, 6]] as P2[]) {
    const [x, y] = f.at(a, b);
    s.prism(circle(x, y, 0.7, 6), 0, 2, C.cone, [220, 110, 30], [200, 95, 25]);
  }
  const [px, py] = f.at(3, 0);
  for (let i = 0; i < 4; i++) {
    const g = 128 + i * 22;
    s.prism(circle(px + i * 0.5, py - i * 0.3, 1.3 + i * 0.35, 8), 3 + i * 3, 5 + i * 3.2, [g, g, g], [g - 18, g - 18, g - 18], [g - 28, g - 28, g - 28]);
  }
}

/* ---------- Props ---------- */

const RED: RGB = [214, 58, 46];
const REDD: RGB = [170, 40, 32];

export function drawCone(s: Iso, x: number, y: number, h = 2) {
  s.prism(circle(x, y, 0.8, 6), 0, h * 0.45, C.cone, [220, 110, 30], [200, 95, 25]);
  s.prism(circle(x, y, 0.6, 6), h * 0.45, h * 0.65, C.white, [220, 220, 214], [200, 200, 194]);
  s.prism(circle(x, y, 0.4, 6), h * 0.65, h, C.cone, [220, 110, 30], [200, 95, 25]);
}

/** Red/white striped barrier between two points. */
export function drawBarrier(s: Iso, ax: number, ay: number, bx: number, by: number) {
  const len = Math.hypot(bx - ax, by - ay);
  const ang = Math.atan2(by - ay, bx - ax);
  const f = frame(ax, ay, ang);
  for (const a of [0.3, len - 0.3]) {
    const [x, y] = f.at(a, 0);
    s.box(x - 0.3, y - 0.3, x + 0.3, y + 0.3, 0, 2.6, [90, 90, 90], [70, 70, 70], [60, 60, 60]);
  }
  const n = Math.max(2, Math.round(len / 1.6));
  for (let i = 0; i < n; i++) {
    const red = i % 2 === 0;
    s.prism(f.rect((i / n) * len, ((i + 1) / n) * len, -0.25, 0.25), 1.6, 2.4, red ? RED : C.white, red ? REDD : [214, 214, 208], red ? REDD : [196, 196, 190]);
  }
}

/** A ring of barriers around a closed site, with one gap. */
export function drawFenceRing(s: Iso, cx: number, cy: number, r: number, n = 8, gap = 0) {
  const pts: P2[] = Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);
  const segs = pts.map((p, i) => [p, pts[(i + 1) % n], i] as const).filter(([, , i]) => i !== gap);
  segs.sort((a, b) => a[0][0] + a[0][1] + a[1][0] + a[1][1] - (b[0][0] + b[0][1] + b[1][0] + b[1][1]));
  for (const [a, b] of segs) drawBarrier(s, a[0], a[1], b[0], b[1]);
}

/** "Closed" sign on a post. */
export function drawSign(s: Iso, x: number, y: number) {
  s.box(x - 0.2, y - 0.2, x + 0.2, y + 0.2, 0, 4, [90, 90, 90], [70, 70, 70], [60, 60, 60]);
  s.box(x - 1.6, y - 0.15, x + 1.6, y + 0.15, 3.2, 5.4, RED, REDD, REDD);
  s.box(x - 1.1, y + 0.1, x + 1.1, y + 0.2, 4.0, 4.6, C.white, C.white, C.white);
}

/** Tower crane. armAng turns the jib, hook (0..1) moves the hook up and down. Returns the hook position. */
export function drawCrane(s: Iso, x: number, y: number, h: number, armAng = 0.6, hook = 0.5, load?: (hx: number, hy: number, hz: number) => void) {
  const Y: RGB = [250, 196, 60];
  const YL: RGB = [222, 162, 40];
  const YR: RGB = [190, 132, 30];
  s.box(x - 1.4, y - 1.4, x + 1.4, y + 1.4, 0, 1, [120, 120, 120], [96, 96, 96], [80, 80, 80]);
  for (let z = 1; z < h; z += 2) {
    s.box(x - 0.7, y - 0.7, x + 0.7, y + 0.7, z, z + 1.4, Y, YL, YR);
    s.box(x - 0.45, y - 0.45, x + 0.45, y + 0.45, z + 1.4, z + 2, YR, YR, YR);
  }
  const f = frame(x, y, armAng);
  s.prism(f.rect(-5, 0, -0.5, 0.5), h, h + 0.9, Y, YL, YR);
  const [cx, cy] = f.at(-4.5, 0);
  s.box(cx - 0.9, cy - 0.9, cx + 0.9, cy + 0.9, h - 1.2, h, [120, 120, 120], [96, 96, 96], [80, 80, 80]);
  s.prism(f.rect(0, h * 0.95, -0.4, 0.4), h + 0.1, h + 0.8, Y, YL, YR);
  s.box(x - 0.6, y - 0.6, x + 0.6, y + 0.6, h, h + 2.2, Y, YL, YR);
  const [hx, hy] = f.at(h * 0.7, 0);
  const hz = 2 + (h - 4) * hook;
  s.box(hx - 0.08, hy - 0.08, hx + 0.08, hy + 0.08, hz, h, [60, 60, 60], [60, 60, 60], [60, 60, 60]);
  s.box(hx - 0.6, hy - 0.6, hx + 0.6, hy + 0.6, hz - 0.8, hz, [70, 70, 70], [56, 56, 56], [46, 46, 46]);
  load?.(hx, hy, hz - 0.8);
}

export function drawTree(s: Iso, x: number, y: number, v = 0) {
  s.box(x - 0.6, y - 0.6, x + 0.6, y + 0.6, 0, 2.2, C.trunk, [100, 65, 40], [90, 55, 35]);
  const leaf = mix(C.leaf, [120, 180, 90], v * 0.5);
  s.box(x - 1.8, y - 1.8, x + 1.8, y + 1.8, 2.2, 5.2, leaf, shade(leaf, 0.76), shade(leaf, 0.6));
  s.box(x - 1.1, y - 1.1, x + 1.1, y + 1.1, 5.2, 6.8, mix(leaf, [255, 255, 255], 0.12), shade(leaf, 0.8), shade(leaf, 0.64));
}

/** Little person in canvas pixels. `step` animates the legs. */
export function drawPerson(s: Iso, x: number, y: number, z: number, shirt: RGB, step = 0, scale = 1) {
  const [u, v] = s.p(x, y, z);
  const g = Math.max(1, Math.round((s.k / 6) * scale));
  const c = s.ctx;
  const X = Math.round(u - g);
  const Y = Math.round(v);
  c.fillStyle = rgb([40, 44, 60]);
  const leg = step % 2;
  c.fillRect(X, Y - 2 * g, g, 2 * g - leg * g);
  c.fillRect(X + g, Y - 2 * g, g, 2 * g - (1 - leg) * g);
  c.fillStyle = rgb(shirt);
  c.fillRect(X, Y - 5 * g, 2 * g, 3 * g);
  c.fillStyle = rgb([236, 196, 160]);
  c.fillRect(X, Y - 7 * g, 2 * g, 2 * g);
}

/* ---------- The island (Airport page) ---------- */

/** Hubs of the terminals, from the first open one. */
const hubAt = (i: number): P2 => [80 + i * 142, 100 + Math.min(i, 2) * 5];
const HUB_R = 9;
const SAT_DIST = 34;
const SAT_R = 9;
/** Land around each satellite, always there: a double-decker fits, with room behind it. */
const ROOM_R = 44;
/** The apron of a satellite has room for an airliner, more when bigger planes come. */
const ROOM_L = 22;
/** Planes are drawn bigger than the buildings so they read well on the island. */
export const ISLAND_PS = 1.5;
/** Pixels per world unit on the island. 3 gives fine pixels with room to zoom in. */
export const ISLAND_K = 3;

const SANDBAG: RGB = [176, 158, 112];

/**
 * A satellite where some weeks were in a blocus. Its round building is drawn
 * slice by slice: the slices in front of a war gate wear the war colours.
 */
function drawMixedSatellite(s: Iso, sx: number, sy: number, gates: { ga: number; war: boolean }[]) {
  const N = 32;
  const gap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const isWar = Array.from({ length: N }, (_, i) => {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    return gates.reduce((best, g) => (gap(g.ga, a) < gap(best.ga, a) ? g : best)).war;
  });
  const ring = (r: number, z0: number, z1: number, color: () => [RGB, RGB, RGB]) => {
    const pts = circle(sx, sy, r, N);
    // Walls first, then the top: the top hides the walls of the far side.
    pts.forEach((a, i) => {
      const mid = ((i + 0.5) / N) * Math.PI * 2;
      const [nx, ny] = s.dir(Math.cos(mid), Math.sin(mid));
      if (nx + ny <= 0) return;
      const b = pts[(i + 1) % N];
      const [, l, rr] = withPalette(isWar[i], color);
      s.poly([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], mix(l, rr, (nx / (Math.abs(nx) + Math.abs(ny)) + 1) / 2));
    });
    for (const war of [false, true]) {
      const top = withPalette(war, color)[0];
      // Runs of slices with the same colours are filled in one go (no seams).
      if (!war) s.flat(pts, z1, top);
      else
        for (let i = 0; i < N; i++) {
          if (!isWar[i] || isWar[(i + N - 1) % N]) continue;
          const run: P2[] = [[sx, sy], pts[i]];
          for (let j = i; isWar[j % N] && j < i + N; j++) run.push(pts[(j + 1) % N]);
          s.flat(run, z1, top);
        }
    }
  };
  ring(SAT_R, 0, 4.2, () => [C.term, C.termL, C.termR]);
  ring(SAT_R + 0.1, 4.2, 5.2, () => [C.glass, C.glassL, C.glassR]);
  ring(SAT_R - 0.4, 5.2, 6.4, () => [C.term, C.termL, C.termR]);
  ring(SAT_R - 2.5, 6.45, 6.45, () => [C.termL, C.termL, C.termL]);
}

type GatePlace = { w: IsoWeek; nx: number; ny: number; ga: number; L: number; visible: boolean };
type SatPlace = { sat: IsoSatellite; sx: number; sy: number; ang: number; gates: GatePlace[] };
type TermPlace = { t: IsoTerminal; ti: number; hx: number; hy: number; sats: SatPlace[]; show: boolean; site: boolean };

/** Where every terminal, satellite and gate goes (stable as the year fills up). */
function layoutIsland(model: IsoModel): TermPlace[] {
  const anyBuilt = model.terminals.some((t) => t.built);
  const firstSite = anyBuilt ? -1 : 0;
  // An airport opened in the middle of the year starts at the first spot too.
  const first = Math.max(0, model.terminals.findIndex((t) => t.built));
  return model.terminals.map((t, ti) => {
    const [hx, hy] = hubAt(Math.max(0, ti - first));
    const n = t.satellites.length;
    const slots = Math.max(n, 3);
    // Satellites fan out from the side facing the viewer, so their planes stay visible.
    const sats = t.satellites.map((sat, si) => {
      const ang = Math.PI / 4 + (si - (n - 1) / 2) * ((Math.PI * 2) / slots);
      const sx = hx + Math.cos(ang) * SAT_DIST;
      const sy = hy + Math.sin(ang) * SAT_DIST;
      // Each gate takes the room its plane needs; earlier gates never move.
      const R = SAT_R + 0.8;
      let cursor = ang - (sat.weeks.length * 0.95) / 2;
      const gates = sat.weeks.map((w) => {
        const m = w.size > 0 ? getModel(w.model, w.size) : null;
        const L = (m?.length ?? planeDims(2).L) * ISLAND_PS;
        const span = (m?.wing.span ?? 4) * ISLAND_PS;
        const width = Math.min(1.7, Math.max(0.7, (span * 1.7) / (R + L * 0.4)));
        const ga = cursor + width / 2;
        cursor += width;
        const nx = sx + Math.cos(ga) * R;
        const ny = sy + Math.sin(ga) * R;
        return { w, nx, ny, ga, L, visible: w.status !== "future" && w.status !== "unopened" };
      });
      return { sat, sx, sy, ang, gates };
    });
    return { t, ti, hx, hy, sats, show: t.built || ti === firstSite, site: !t.built };
  });
}

/** Where a visitor parks: the closest stand to `gate` on its satellite with clear ground around it. */
function freeStand(sp: SatPlace, gate: GatePlace, shown: TermPlace[]) {
  const VISITOR = 24;
  const R = SAT_R + 0.8;
  const walls = shown.flatMap((tp) => [{ x: tp.hx, y: tp.hy }, ...tp.sats.filter((q) => q.sat.built && q !== sp).map((q) => ({ x: q.sx, y: q.sy }))]);
  const parked = shown.flatMap((tp) => tp.sats.flatMap((q) => q.gates.filter((g) => g.visible)));
  const clear = (a: number) => {
    let d = 99;
    for (let u = 4; u <= VISITOR + 8; u += 4) {
      const x = sp.sx + Math.cos(a) * (R + u);
      const y = sp.sy + Math.sin(a) * (R + u);
      for (const w of walls) d = Math.min(d, Math.hypot(x - w.x, y - w.y) - HUB_R - 4);
      // The walkway to the hub is as bad as a wall.
      const back = Math.atan2(Math.sin(a - sp.ang - Math.PI), Math.cos(a - sp.ang - Math.PI));
      if (Math.abs(back) < 0.6) d = Math.min(d, -5);
      for (const g of parked) for (let v = 2; v <= g.L; v += 4) d = Math.min(d, Math.hypot(x - g.nx - Math.cos(g.ga) * v, y - g.ny - Math.sin(g.ga) * v) - 5);
    }
    return d;
  };
  let best = { a: gate.ga + 0.95, score: -1e9 };
  for (let i = 0; i < 40; i++) {
    const off = (i / 40) * Math.PI * 2;
    const turn = Math.min(off, Math.PI * 2 - off);
    // Enough room first, then the shortest way from the gate.
    const score = Math.min(4, clear(gate.ga + off)) * 10 - turn;
    if (score > best.score) best = { a: gate.ga + off, score };
  }
  return { x: sp.sx + Math.cos(best.a) * R, y: sp.sy + Math.sin(best.a) * R, ang: best.a };
}

export function renderIsland(canvas: HTMLCanvasElement, model: IsoModel, k = ISLAND_K, opts: IslandOpts = {}) {
  return withPalette(!!model.war, () => drawIsland(canvas, model, k, opts));
}

export type IslandOpts = {
  /** Draw the island only, with foam around it, to put it in a sea (world view). */
  sea?: boolean;
  /** Week whose plane is not drawn (it is flying). */
  hide?: string | null;
  /** Split the picture by depth, so a moving plane can pass behind buildings (see renderIslandLayers). */
  layers?: { canvas: HTMLCanvasElement; depth: number }[];
};

/** Where things are on an island, in island units (used to taxi on it, see lib/flight.ts). */
export type IslandGeo = {
  /** Screen origin and scale of the picture: pixel = (ox + (x − y)·k, oy + ((x + y)/2 − z)·k). */
  ox: number;
  oy: number;
  k: number;
  width: number;
  height: number;
  island: { x0: number; y0: number; x1: number; y1: number };
  tarmac: { x0: number; y0: number; x1: number; y1: number };
  runway: { x0: number; x1: number; y: number };
  /** Middle of the taxiway between the tarmac and the runway. */
  link: number;
  /** Is this spot paved? */
  paved: (x: number, y: number) => boolean;
  /** Is it land, a little away from the coast? */
  dry: (x: number, y: number) => boolean;
  /** Buildings to go around: round ones, and the walkways between them. */
  round: { x: number; y: number; r: number }[];
  walks: { a: P2; b: P2 }[];
  /** `root`, `tip`: how far behind the nose the wing starts and ends. `wing`: from the middle of the plane to a wing tip. */
  gates: { key: string; x: number; y: number; ang: number; length: number; root: number; tip: number; wing: number }[];
  /** First free stand after this week's gate: where a visitor parks. */
  free: { x: number; y: number; ang: number } | null;
};

const wingOf = (m: PlaneModel) => {
  const root = (m.length * m.wing.pos + m.wing.chord / 2) * ISLAND_PS;
  return { root, tip: root + (m.wing.sweep * m.wing.span - m.wing.chord / 4) * ISLAND_PS, wing: m.wing.span * ISLAND_PS };
};

/** The island in slices, back to front: `ground`, then layers with the depth (x + y) they reach. */
export function renderIslandLayers(model: IsoModel, k: number, opts: { hide?: string | null } = {}) {
  const ground = document.createElement("canvas");
  const layers: { canvas: HTMLCanvasElement; depth: number }[] = [];
  const { geo } = renderIsland(ground, model, k, { sea: true, hide: opts.hide, layers });
  return { ground, layers, geo };
}
const LAYERS = 9;

function drawIsland(canvas: HTMLCanvasElement, model: IsoModel, k: number, opts: IslandOpts) {
  const places = layoutIsland(model);

  /* The land: room for every terminal that is open, whatever is built yet. It only
   * changes when a new terminal opens. */
  const shown = places.filter((tp) => tp.show);
  const room: Disc[] = [];
  const apron: Disc[] = [];
  for (const tp of shown) {
    room.push({ x: tp.hx, y: tp.hy, r: HUB_R + 10 });
    apron.push({ x: tp.hx, y: tp.hy, r: HUB_R + 8 });
    for (const sp of tp.sats) {
      const reach = Math.max(ROOM_L, ...sp.gates.filter((g) => g.visible).map((g) => g.L));
      room.push({ x: sp.sx, y: sp.sy, r: ROOM_R });
      if (sp.sat.built) apron.push({ x: sp.sx, y: sp.sy, r: SAT_R + reach + 8 });
    }
  }
  shown.slice(1).forEach((tp, i) => {
    const [mx, my] = [(shown[i].hx + tp.hx) / 2, (shown[i].hy + tp.hy) / 2];
    for (const dx of [-16, 0, 16]) room.push({ x: mx + dx, y: my, r: 24 }, { x: mx + dx, y: my - 38, r: 12 });
  });
  const [h0x, h0y] = [shown[0]?.hx ?? hubAt(0)[0], shown[0]?.hy ?? hubAt(0)[1]];
  const island = model.island ?? { shape: 0, seed: 1 };
  const land: Land = makeLand(island, [h0x, h0y], room, Math.max(1, shown.length));
  const runway = land.runways[0];
  const RY = (runway.y0 + runway.y1) / 2;

  /* The apron grows with the satellites, and is joined to the runway. */
  const roadTop = land.strait ? land.strait[1] : runway.y1 + 4;
  const seg = (x: number, y: number, a: P2, b: P2) => {
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1)));
    return Math.hypot(x - a[0] - (b[0] - a[0]) * t, y - a[1] - (b[1] - a[1]) * t);
  };
  const paved = (x: number, y: number) => {
    let d = 1e9;
    const add = (v: number) => {
      const h = Math.max(14 - Math.abs(d - v), 0) / 14;
      d = Math.min(d, v) - h * h * 3.5;
    };
    for (const a of apron) add(Math.hypot(x - a.x, y - a.y) - a.r);
    add(seg(x, y, [land.link, roadTop + 6], [land.link, h0y - 22]) - 5.5);
    add(seg(x, y, [land.link, h0y - 22], [h0x, h0y]) - 5.5);
    // Between two terminals: a wide taxiway, and one behind them.
    shown.slice(1).forEach((tp, i) => {
      const o = shown[i];
      add(seg(x, y, [o.hx, o.hy], [tp.hx, tp.hy]) - 20);
      add(seg(x, y, [o.hx + 30, o.hy - 38], [tp.hx - 30, tp.hy - 38]) - 7);
    });
    return Math.max(d, runway.y1 + 5 - y, land.at(x, y) + 2);
  };
  const AX0 = Math.min(land.link - 8, ...apron.map((a) => a.x - a.r - 6));
  const AX1 = Math.max(...apron.map((a) => a.x + a.r + 6));
  const AY1 = Math.max(...apron.map((a) => a.y + a.r + 6));
  const tarmac = contours(paved, { x0: AX0, y0: runway.y1 + 3, x1: AX1, y1: AY1 }, 2);

  /* Canvas size: the island and its tallest things, with some water around on the Airport page. */
  const sea = !!opts.sea;
  const B = { x0: Math.floor(land.box.x0), y0: Math.floor(land.box.y0), x1: Math.ceil(land.box.x1), y1: Math.ceil(land.box.y1) };
  const probe = new Iso(null as unknown as CanvasRenderingContext2D, 0, 0, k);
  const corners = land.shallow.flat().map(([x, y]) => probe.p(x, y, -SLAB));
  for (const l of land.coast) for (const [x, y] of l) corners.push(probe.p(x, y, 8));
  for (const q of sightsOf(land)) corners.push(probe.p(q.x, q.y, q.h + 10), probe.p(q.x + 30, q.y, 0), probe.p(q.x, q.y + 30, 0));
  corners.push(probe.p(land.tower[0], land.tower[1], 28));
  const WM = sea ? 2 : 9 * k; // water margin, in pixels
  const left = Math.min(...corners.map((c) => c[0])) - WM;
  const right = Math.max(...corners.map((c) => c[0])) + WM;
  const top = Math.min(...corners.map((c) => c[1])) - WM;
  const bottom = Math.max(...corners.map((c) => c[1])) + WM;
  const CW = Math.ceil(right - left);
  const CH = Math.ceil(bottom - top);
  const ctx = canvas.getContext("2d")!;
  canvas.width = CW;
  canvas.height = CH;
  ctx.clearRect(0, 0, CW, CH);
  const s = new Iso(ctx, -left, -top, k);
  const hits: HitSpot[] = [];
  const labels: LabelSpot[] = [];
  const pct = (u: number, v: number) => ({ x: (u / CW) * 100, y: (v / CH) * 100 });

  // Water with a few wave pixels, then the island: sand, earth, grass, tarmac.
  if (!sea) {
    ctx.fillStyle = rgb(C.water);
    ctx.fillRect(0, 0, CW, CH);
    const n = (CW * CH) / (260 * k * k);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = rgb(i % 2 ? [150, 214, 226] : [116, 195, 210]);
      ctx.fillRect(Math.round(hash(`wx${i}`) * CW), Math.round(hash(`wy${i}`) * CH), Math.round((2 + hash(`ww${i}`) * 3) * k), Math.max(1, Math.round(k * 0.6)));
    }
  }
  drawLand(s, land);
  drawWaters(s, land);
  drawBridge(s, land);
  for (const [a, b] of land.roads) {
    const f = frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]));
    s.flat(f.rect(-4, Math.hypot(b[0] - a[0], b[1] - a[1]) + 4, -4, 4), 0.01, C.tarmac);
  }
  s.flat([[land.link - 5.5, runway.y1 - 1], [land.link + 5.5, runway.y1 - 1], [land.link + 5.5, roadTop + 8], [land.link - 5.5, roadTop + 8]], 0.01, C.tarmac);
  fillLoops(s, tarmac, 0.01, C.tarmac);
  const specks = Math.min(1200, ((AX1 - AX0) * (AY1 - runway.y1)) / 70);
  for (let i = 0; i < specks; i++) {
    const x = AX0 + hash(`tx${i}`) * (AX1 - AX0);
    const y = runway.y1 + 6 + hash(`ty${i}`) * (AY1 - runway.y1 - 6);
    if (paved(x, y) < -1.5) s.px(x, y, 0.02, 1 + (i % 2), 1, C.tarmacD);
  }
  for (const r of land.runways) drawRunway(s, r);
  // Yellow line from the runway to the apron.
  for (let y = runway.y1 + 1; y < h0y - 24; y += 4) s.flat([[land.link - 0.35, y], [land.link + 0.35, y], [land.link + 0.35, y + 2.4], [land.link - 0.35, y + 2.4]], 0.04, C.stand);

  type Obj = { depth: number; draw: () => void };
  const objs: Obj[] = [];
  const planeIsos: Iso[] = [];
  const geo: IslandGeo = {
    ox: s.ox,
    oy: s.oy,
    k,
    width: CW,
    height: CH,
    island: B,
    tarmac: { x0: AX0, y0: runway.y1 + 6, x1: AX1, y1: AY1 },
    runway: { x0: runway.x0, x1: runway.x1, y: RY },
    link: land.link,
    dry: (x, y) => land.at(x, y) < -4,
    paved: (x, y) => paved(x, y) < -1 || (Math.abs(x - land.link) < 4 && y < roadTop + 8),
    round: [],
    walks: [],
    gates: [],
    free: null,
  };

  // Control tower behind the runway; trees and sights around.
  const [twx, twy] = land.tower;
  objs.push({
    depth: twx + twy,
    draw: () => {
      s.prism(circle(twx, twy, 1.8, 10), 0, 20, [226, 226, 220], [198, 198, 192], [168, 168, 162]);
      s.box(twx - 2.6, twy - 2.6, twx + 2.6, twy + 2.6, 20, 24, C.glass, C.glassL, C.glassR);
      s.box(twx - 3, twy - 3, twx + 3, twy + 3, 24, 25, [90, 95, 105], [70, 74, 82], [60, 64, 70]);
      s.px(twx, twy, 26.5, 1, 2, [230, 60, 50]);
    },
  });
  const strip = (x: number, y: number) =>
    land.runways.some((r) => x > r.x0 - 4 && x < r.x1 + 4 && y > r.y0 - 4 && y < r.y1 + 4) ||
    land.roads.some(([a, b]) => seg(x, y, a, b) < 7) ||
    (Math.abs(x - land.link) < 9 && y > runway.y0 && y < h0y) ||
    Math.hypot(x - twx, y - twy) < 6;
  objs.push(...sightObjects(s, land));
  objs.push(
    ...treeObjects(s, land, island.seed, (x, y) => {
      if (strip(x, y) || paved(x, y) < 3.5) return false;
      // Few trees where satellites are still to come.
      return !room.some((d) => Math.hypot(x - d.x, y - d.y) < d.r - 4) || hash(`rt${Math.round(x)}|${Math.round(y)}`) < 0.3;
    }),
  );

  for (const tp of places) {
    if (!tp.show) continue;
    const { t, ti, hx, hy } = tp;
    geo.round.push({ x: hx, y: hy, r: HUB_R });
    const hubTop = s.p(hx, hy, t.built ? 9 : 0);
    labels.push({ text: `T${ti + 1}`, ...pct(hubTop[0], hubTop[1] - (t.built ? 4 * k : 0)), kind: "terminal", built: t.built });

    for (const sp of tp.sats) {
      const { sat, sx, sy, ang } = sp;
      if (!sat.built) continue;
      geo.round.push({ x: sx, y: sy, r: SAT_R });
      geo.walks.push({ a: [hx, hy], b: [sx, sy] });
      const lastGate = [...sp.gates].reverse().find((g) => g.visible);
      if (lastGate) geo.free = freeStand(sp, lastGate, shown);
      // Walkway from the hub.
      const link = frame(hx, hy, ang).rect(HUB_R - 1, SAT_DIST - SAT_R + 1, -1.3, 1.3);
      objs.push({ depth: -1000, draw: () => s.prism(link, 2.5, 4, C.term, C.termL, C.termR) });
      objs.push({
        depth: sx + sy,
        draw: () => {
          const gates = sp.gates.filter((g) => g.visible).map((g) => ({ ga: g.ga, war: !!g.w.war }));
          if (!model.war && gates.some((g) => g.war)) return drawMixedSatellite(s, sx, sy, gates);
          s.prism(circle(sx, sy, SAT_R), 0, 4.2, C.term, C.termL, C.termR);
          s.prism(circle(sx, sy, SAT_R + 0.1), 4.2, 5.2, C.glass, C.glassL, C.glassR);
          s.prism(circle(sx, sy, SAT_R - 0.4), 5.2, 6.4, C.term, C.termL, C.termR);
          s.flat(circle(sx, sy, SAT_R - 2.5, 16), 6.45, C.termL);
        },
      });
      const lp = s.p(sx, sy, 6.4);
      labels.push({ text: `${sat.letter}·${sat.month.slice(0, 3).toUpperCase()}`, ...pct(lp[0], lp[1] - 5 * k), kind: "satellite", built: true });

      for (const g of sp.gates) {
        if (!g.visible) continue;
        const { w, nx, ny, ga, L } = g;
        geo.gates.push({ key: w.key, x: nx, y: ny, ang: ga, length: L, ...wingOf(getModel(w.model, w.size)) });
        const cxp = nx + Math.cos(ga) * L * 0.5;
        const cyp = ny + Math.sin(ga) * L * 0.5;
        objs.push({ depth: -500, draw: () => s.flat(frame(nx, ny, ga).rect(0.5, 2.5, -0.25, 0.25), 0.05, C.stand) });
        if (w.war) {
          // A blocus week keeps its military stand for good: drab ground, sandbags, flag.
          const colors = w.war.colors;
          const st = frame(nx, ny, ga);
          const half = Math.max(5, (getModel(w.model, Math.max(1, w.size)).wing.span) * ISLAND_PS * 0.8);
          if (!model.war) objs.push({ depth: -600, draw: () => s.flat(st.rect(0.4, L + 2, -half, half), 0.03, WAR_COLORS.tarmacD!) });
          for (const sg of [-1, 1])
            for (const a of [L + 1, L - 1.2]) {
              const [bx, by] = st.at(a, sg * (half - 0.6));
              objs.push({
                depth: bx + by,
                draw: () => {
                  s.cube(bx - 0.9, by - 0.9, bx + 0.9, by + 0.9, 0, 0.9, SANDBAG);
                  s.cube(bx - 0.6, by - 0.6, bx + 0.6, by + 0.6, 0.9, 1.6, shade(SANDBAG, 1.08));
                },
              });
            }
          const [fx, fy] = st.at(1.2, half - 0.8);
          objs.push({
            depth: fx + fy,
            draw: () => {
              s.cube(fx - 0.12, fy - 0.12, fx + 0.12, fy + 0.12, 0, 7.5, [90, 92, 88]);
              colors.forEach((c, i) => s.cube(fx + 0.12 + i, fy - 0.1, fx + 1.12 + i, fy + 0.1, 5.4, 7.4, hex(c)));
            },
          });
        }
        const party = w.model ? getModel(w.model, 1).holiday : null;
        if (party) {
          // A holiday week without study: snow and fir trees, or sand, water and palms.
          const { ground, props } = islandHoliday(party, frame(nx, ny, ga), L, Math.max(5, getModel(w.model, 1).wing.span * ISLAND_PS * 0.8));
          objs.push({ depth: -600, draw: () => ground(s) });
          for (const p of props) objs.push({ depth: p.x + p.y, draw: () => p.draw(s) });
        }
        if (w.studying) {
          const [x, y] = frame(nx, ny, ga).at(L + 3, 0);
          objs.push({ depth: x + y + 4, draw: () => drawMapCar(s, x, y) });
        }
        const sp = new Iso(ctx, s.ox, s.oy, k * ISLAND_PS);
        planeIsos.push(sp);
        const px = nx / ISLAND_PS;
        const py = ny / ISLAND_PS;
        objs.push({
          depth: cxp + cyp,
          draw: () => {
            if (w.key === opts.hide) return;
            if (w.status === "wreck") drawWreck(sp, px, py, ga, w.key);
            else if (w.size > 0) {
              const m = getModel(w.model, w.size);
              // This week's gate shows the plane reached so far, finished and painted.
              drawPlaneOutlined(sp, px, py, ga, m, { livery: liveryFor(w.key, m, w.war) });
            } else if (w.status === "building") {
              drawCone(s, cxp - 1.5, cyp, 1.6);
              drawCone(s, cxp + 1.5, cyp, 1.6);
            }
          },
        });
        const [u, v] = s.p(cxp, cyp, 2);
        hits.push({ key: w.key, ...pct(u, v), r: ((L * 0.6 * k) / CW) * 100 });
      }
    }

    objs.push({
      depth: hx + hy,
      draw: () => {
        if (t.built) {
          s.prism(circle(hx, hy, HUB_R, 28), 0, 5.5, C.term, C.termL, C.termR);
          s.prism(circle(hx, hy, HUB_R + 0.1, 28), 5.5, 6.8, C.glass, C.glassL, C.glassR);
          s.prism(circle(hx, hy, HUB_R - 0.5, 28), 6.8, 8.4, C.term, C.termL, C.termR);
          s.flat(circle(hx, hy, HUB_R - 3.5, 20), 8.45, C.termL);
          s.flat(circle(hx, hy, HUB_R - 4.5, 20), 8.5, C.term);
        } else {
          s.flat(circle(hx, hy, HUB_R + 0.8, 28), 0.03, C.foundEdge);
          s.flat(circle(hx, hy, HUB_R - 0.4, 28), 0.04, C.found);
          drawFenceRing(s, hx, hy, HUB_R + 2, 10, 3);
          drawSign(s, hx + HUB_R + 3, hy + 3);
          drawCrane(s, hx - 2, hy - 2, 22, 0.9 + ti * 0.7, 0.4);
        }
      },
    });
  }

  objs.sort((a, b) => a.depth - b.depth);
  if (opts.layers) {
    // Flat paint goes with the ground; the rest is cut in slices of about as many objects.
    snapAlpha(ctx, CW, CH);
    const solid = objs.filter((o) => o.depth > -500);
    objs.filter((o) => o.depth <= -500 && o.depth > -1000).forEach((o) => o.draw());
    const walks = objs.filter((o) => o.depth === -1000);
    const per = Math.ceil(solid.length / LAYERS);
    for (let i = 0; i < solid.length; i += per) {
      const layer = document.createElement("canvas");
      layer.width = CW;
      layer.height = CH;
      const lc = layer.getContext("2d")!;
      for (const iso of [s, ...planeIsos]) iso.ctx = lc;
      if (i === 0) walks.forEach((o) => o.draw());
      const part = solid.slice(i, i + per);
      part.forEach((o) => o.draw());
      snapAlpha(lc, CW, CH);
      opts.layers.push({ canvas: layer, depth: part[part.length - 1].depth });
    }
  } else {
    objs.forEach((o) => o.draw());
    snapAlpha(ctx, CW, CH);
  }
  return { hits, labels, width: CW, height: CH, geo };
}

/* ---------- Single plane thumbnail (hangar gallery, plane card) ---------- */

export const THUMB_W = 240;
export const THUMB_H = 150;

/** Draw one model alone, at a fixed scale so bigger planes look bigger. */
export function renderPlaneThumb(canvas: HTMLCanvasElement, modelId: string, seed = "hangar", scale = 1, war: WarTag | null = null) {
  hiResRender(canvas, THUMB_W, THUMB_H, scale, (base) => drawPlaneThumb(base, modelId, seed, war));
}

function drawPlaneThumb(canvas: HTMLCanvasElement, modelId: string, seed: string, war: WarTag | null) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, THUMB_W, THUMB_H);
  const m = getModel(modelId, 1);
  const k = 14 / (1 + m.length / 14);
  const s = new Iso(ctx, THUMB_W / 2, THUMB_H / 2 + 8, k);
  const ang = Math.PI * 0.7;
  const d: P2 = [Math.cos(ang), Math.sin(ang)];
  const mid = m.length * 0.45;
  drawPlaneOutlined(s, -d[0] * mid, -d[1] * mid, ang, m, { livery: liveryFor(seed, m, war) });
  snapAlpha(ctx, THUMB_W, THUMB_H);
}
