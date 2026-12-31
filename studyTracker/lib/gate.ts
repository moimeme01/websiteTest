/**
 * Dashboard scene: this week's gate, as built so far.
 *
 * It shows what you have ACHIEVED this week: the plane of the class you
 * reached, parked nose-in at a curved satellite gate, with everything a real
 * gate needs for that plane. The equipment grows with the plane class, the
 * way it does at a real airport:
 *
 *  - Bush plane:   walk out, a hand ladder, a baggage trolley, a fuel cart.
 *  - Turboprop:    walk out on a painted path, airstairs at the rear door,
 *                  one baggage cart, ground power, a small fuel truck.
 *  - Regional jet: two stair trucks, a belt loader, a baggage train, a tug.
 *  - Airliner:     one jet bridge to the front left door, belt loaders, a
 *                  catering truck, a fuel truck, a toilet service truck.
 *  - Jumbo jet:    two jet bridges, container loaders and dollies, two
 *                  catering trucks, fuel hydrant dispensers, conditioned air.
 *  - A380 (jumbo class, double-decker): three jet bridges (two main deck, one upper deck over the
 *                  wing root), a high-lift catering truck for the upper deck.
 *
 * Real-world layout used here: passengers board through the LEFT doors
 * (bridges, stairs); catering, baggage, fuel and toilet service work from the
 * RIGHT side; the tug waits in front of the nose for push-back; nothing parks
 * inside the red equipment restraint line until the plane is chocked; a
 * service road runs along the terminal, under the bridges.
 *
 * World axes as in lib/iso.ts. The plane points at the terminal (nose at low
 * x) with its left side (+y) facing the viewer, so the bridges are in view.
 */
import { liveryFor } from "@/config/airlines";
import { splitSeed } from "./paint";
import { branchStyle, type WarTag } from "./war";
const hexRgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
import { discsOf, moveAt, planTraffic, slots, touch, type Env, type Phase, type Pose, type Traffic, type Unit } from "./ground-traffic";
import { holidayGround, holidayLights, holidayPeople, holidayProps, snowfall, treeLights } from "./holiday-scene";
import { drawStudyCar } from "./studying";
import { drawRoofPanel, type RoofPanel } from "./roof-panel";
import type { PlaneModel } from "@/config/plane-models";
import {
  C,
  Iso,
  bodyProfile,
  drawPerson,
  drawPlane,
  drawPlaneShadow,
  drawText,
  frame,
  getModel,
  hash,
  mix,
  planeBox,
  planeDoors,
  planeGeom,
  planeHit,
  planeHitPart,
  type PlanePart,
  planeZ,
  shade,
  snapAlpha,
  hiResRender,
  queueTexts,
  textQueueLength,
  textQueueSlice,
  textSize,
  withOutline,
  withPalette,
  type P2,
  type RGB,
} from "./iso";

export type GateScene = {
  status: "building" | "parked" | "closed";
  /** Plane of the class reached this week (null: nothing reached yet). */
  model: string | null;
  /** Index of that class, 0 = smallest; -1 when there is no plane. */
  tier: number;
  /** Week key, for the livery and the flight number. */
  seed: string;
  /** Gate code, like "A2". */
  code: string | null;
  /** Blocus week: military base skin and paint. */
  war?: WarTag | null;
  /** Paint of the plane when it is not this airport's own (a visitor). Default: same as `war`. */
  paint?: WarTag | null;
  /** Its owner is studying: a follow-me car shows this timer (ms) next to the plane. */
  studyMs?: number | null;
  /** What its owner is studying: a sign on the terminal roof (two gates only). */
  panel?: RoofPanel | null;
  /** New-week transition and arrival animations (see components/Gate.tsx). */
  anim?: GateAnim | null;
};

/**
 * Where the ground vehicles are, `t` seconds into a phase (see lib/ground-traffic.ts):
 *  - "clear": they leave the plane for their slots in the waiting area.
 *  - "serve": they drive from the slots to the plane.
 *  - "park": the stand is empty, they arrive by the service road and park.
 * `taxi`: the plane rolls onto the stand first, during that many seconds (t < 0).
 * `rot` turns the camera around the satellite (radians). `dock`: how far the jet
 * bridges are out (1 = on the doors). `away`: the plane is not on the stand (the
 * film in lib/gate-swap.ts draws it itself, and its tug too).
 */
export type GateAnim = { phase: Phase; t: number; taxi?: number; rot?: number; dock?: number; away?: boolean; tug?: boolean };

/** Everybody parked in the waiting area of an empty stand. */
export const PARKED: GateAnim = { phase: "park", t: 1e6 };

/** Seconds the plane takes to roll onto its stand. */
const TAXI_IN = 3;
/** A plane arrives and the services drive to it: the picture at `t` seconds. */
export function arriving(scene: GateScene, t: number): GateAnim {
  return { phase: "serve", t: t < TAXI_IN ? t - TAXI_IN : (t - TAXI_IN) * serveRate(scene), taxi: TAXI_IN, dock: Math.max(0, Math.min(1, (t - TAXI_IN - 0.3) / 1.5)) };
}
/** The vehicles take 12 seconds at most: a full stand goes a little faster. */
const serveRate = (scene: GateScene) => Math.max(1, trafficSeconds(scene, "serve") / 12);
export const arrivingSeconds = (scene: GateScene) => TAXI_IN + trafficSeconds(scene, "serve") / serveRate(scene);

/** Default canvas size; the dashboard sizes the canvas to its box (one canvas pixel per CSS pixel). */
export const GATE_W = 800;
export const GATE_H = 520;
export const GATE_RATIO = GATE_H / GATE_W;

/** What the gate offers at each class (shown under the scene). */
/** War mode: what the stand has around a military plane (no jet bridges, crew instead of seats). */
export const WAR_KIT = [
  { seats: 2, bridges: 0, line: "Revetment stand · crew ladder · fuel bowser · sandbags" },
  { seats: 6, bridges: 0, line: "Crew stairs · rear ramp with forklift and pallets · ground power · fuel truck" },
  { seats: 1, bridges: 0, line: "Cockpit ladder · munitions trailer · fire extinguisher · fuel truck · tug" },
  { seats: 12, bridges: 0, line: "Crew stairs · cargo loader · fuel truck · ground power · tug" },
  { seats: 20, bridges: 0, line: "Crew stairs · rear ramp · heavy forklift · 2 fuel trucks · tug" },
  { seats: 24, bridges: 0, line: "Crew stairs · rear ramp · heavy forklift · 2 fuel trucks · tug" },
];

/** Around a holiday plane there are no ground vehicles at all. */
export const HOLIDAY_KIT = {
  winter: "Gifts on board · cleared snow · Christmas tree · sleigh train",
  summer: "Two floats · wooden jetty · lagoon · parasols",
};

export const GATE_KIT = [
  { seats: 3, bridges: 0, line: "Walk-out stand · hand ladder · baggage trolley · fuel cart" },
  { seats: 70, bridges: 0, line: "Walk-out path · rear airstairs · baggage cart · ground power · fuel truck" },
  { seats: 90, bridges: 0, line: "2 stair trucks · belt loader · baggage train · tug · fuel truck" },
  { seats: 180, bridges: 1, line: "1 jet bridge · 2 belt loaders · 2 baggage trains · catering · fuel · toilet service" },
  { seats: 410, bridges: 2, line: "2 jet bridges · container loaders · 2 catering trucks · hydrant fuel · conditioned air" },
  { seats: 550, bridges: 3, line: "3 jet bridges (upper deck too) · upper-deck catering · container trains · 2 hydrant dispensers" },
];

/**
 * Equipment level for a plane: its class index, except that a double-decker
 * (A380) in the jumbo class gets the top level, with a third bridge to the upper deck.
 */
export function gateTier(m: PlaneModel, classIndex: number) {
  if (m.holiday) return 1; // a turboprop, without the ground vehicles
  const t = Math.max(0, Math.min(GATE_KIT.length - 2, classIndex));
  return m.doubleDeck ? GATE_KIT.length - 1 : t;
}

const DESTS = [
  ["SPA", "OSTEND", "KORTRIJK"],
  ["LUXEMBOURG", "AMSTERDAM", "LILLE"],
  ["MUNICH", "GENEVA", "BORDEAUX"],
  ["LISBON", "ROME", "MADRID", "ATHENS"],
  ["NEW YORK", "SINGAPORE", "MONTREAL"],
  ["DUBAI", "SYDNEY", "TOKYO"],
];

/* ---------- Colours (peace; setPalette switches them for war mode) ---------- */
const PEACE = {
  ASPHALT: [138, 144, 151] as RGB,
  CONCRETE: [176, 180, 184] as RGB,
  JOINT: [160, 165, 170] as RGB,
  ROAD: [104, 110, 118] as RGB,
  PAINT_Y: [250, 206, 56] as RGB,
  PAINT_R: [206, 64, 52] as RGB,
  PAINT_W: [236, 238, 236] as RGB,
  GSE_Y: [244, 190, 52] as RGB,
  GSE_W: [234, 236, 232] as RGB,
  BRIDGE: [214, 218, 224] as RGB,
  VEST: [[250, 140, 40], [236, 214, 60]] as RGB[],
};
const WARTIME: typeof PEACE = {
  ASPHALT: [122, 124, 118],
  CONCRETE: [156, 156, 146],
  JOINT: [140, 140, 130],
  ROAD: [96, 98, 92],
  PAINT_Y: [232, 226, 200],
  PAINT_R: [180, 70, 50],
  PAINT_W: [222, 220, 206],
  GSE_Y: [150, 140, 96],
  GSE_W: [104, 114, 74],
  BRIDGE: [170, 168, 150],
  VEST: [[90, 104, 60], [120, 110, 78]],
};
let ASPHALT = PEACE.ASPHALT;
let CONCRETE = PEACE.CONCRETE;
let JOINT = PEACE.JOINT;
let ROAD = PEACE.ROAD;
let PAINT_Y = PEACE.PAINT_Y;
let PAINT_R = PEACE.PAINT_R;
let PAINT_W = PEACE.PAINT_W;
let GSE_Y = PEACE.GSE_Y;
let GSE_W = PEACE.GSE_W;
let BRIDGE = PEACE.BRIDGE;
let VEST = PEACE.VEST;
function setPalette(war: boolean) {
  const p = war ? WARTIME : PEACE;
  ({ ASPHALT, CONCRETE, JOINT, ROAD, PAINT_Y, PAINT_R, PAINT_W, GSE_Y, GSE_W, BRIDGE, VEST } = p);
}
const CHASSIS: RGB = [74, 78, 88];
const TYRE: RGB = [34, 34, 38];
const CABGLASS: RGB = [62, 96, 132];
const METAL: RGB = [190, 196, 204];
const BRIDGE_GLASS: RGB = [92, 146, 192];
const BELLOWS: RGB = [58, 60, 68];
const BAGS: RGB[] = [[200, 60, 50], [40, 80, 150], [40, 40, 44], [230, 160, 40], [70, 140, 90], [150, 70, 140], [120, 120, 128]];

/* ---------- Small helpers ---------- */
type Frame = ReturnType<typeof frame>;
const pr = (s: Iso, pts: P2[], z0: number, z1: number, c: RGB) => s.prism(pts, z0, z1, c, shade(c, 0.84), shade(c, 0.68));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Four-sided block whose bottom and top heights can differ per corner (sloped tunnels, ramps). */
function box3(s: Iso, c: P2[], zb: number[], zt: number[], col: RGB) {
  const cx = c.reduce((a, p) => a + p[0], 0) / 4;
  const cy = c.reduce((a, p) => a + p[1], 0) / 4;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const [a, b] = [c[i], c[j]];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    [nx, ny] = s.dir(nx, ny);
    if (nx + ny <= 0) continue;
    const t = (nx / (Math.abs(nx) + Math.abs(ny)) + 1) / 2;
    s.poly([[a[0], a[1], zb[i]], [b[0], b[1], zb[j]], [b[0], b[1], zt[j]], [a[0], a[1], zt[i]]], mix(shade(col, 0.84), shade(col, 0.68), t));
  }
  s.poly(c.map((p, i) => [p[0], p[1], zt[i]] as [number, number, number]), col);
}

/** True when the side at +b (sg = 1) or -b (sg = -1) of a frame faces the viewer. */
function sideVisible(ang: number, sg: number) {
  const qx = -Math.sin(ang) * sg;
  const qy = Math.cos(ang) * sg;
  return qx + qy > 0;
}

function wheels(s: Iso, f: Frame, as: number[], bw: number, r = 0.2) {
  for (const a of as) for (const sg of [-1, 1]) pr(s, f.rect(a - r, a + r, sg * bw - 0.11, sg * bw + 0.11), 0, r * 2, TYRE);
}

function cone(s: Iso, x: number, y: number) {
  s.prism([[x - 0.2, y - 0.2], [x + 0.2, y - 0.2], [x + 0.2, y + 0.2], [x - 0.2, y + 0.2]], 0, 0.05, [60, 60, 60], [50, 50, 50], [40, 40, 40]);
  const o: RGB = [250, 130, 40];
  pr(s, [[x - 0.13, y - 0.13], [x + 0.13, y - 0.13], [x + 0.13, y + 0.13], [x - 0.13, y + 0.13]], 0.05, 0.2, o);
  pr(s, [[x - 0.1, y - 0.1], [x + 0.1, y - 0.1], [x + 0.1, y + 0.1], [x - 0.1, y + 0.1]], 0.2, 0.28, C.white);
  pr(s, [[x - 0.07, y - 0.07], [x + 0.07, y - 0.07], [x + 0.07, y + 0.07], [x - 0.07, y + 0.07]], 0.28, 0.42, o);
}

/* ---------- Ground vehicles. Each takes its front point and the direction it extends in. ---------- */

function tractor(s: Iso, x: number, y: number, ang: number, col: RGB = GSE_Y) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.3, 1.15], 0.4);
  pr(s, f.rect(0, 1.45, -0.44, 0.44), 0.2, 0.55, col);
  pr(s, f.rect(0, 0.55, -0.4, 0.4), 0.55, 0.78, shade(col, 0.95));
  pr(s, f.rect(0.75, 1.15, -0.3, 0.3), 0.55, 0.85, CHASSIS);
  for (const [a, b] of [[0.62, -0.38], [0.62, 0.38], [1.38, -0.38], [1.38, 0.38]] as P2[]) pr(s, f.rect(a - 0.04, a + 0.04, b - 0.04, b + 0.04), 0.55, 1.32, CHASSIS);
  pr(s, f.rect(0.56, 1.44, -0.44, 0.44), 1.32, 1.4, col);
  pr(s, f.rect(1.45, 1.85, -0.04, 0.04), 0.26, 0.31, CHASSIS);
}

function cart(s: Iso, x: number, y: number, ang: number, seed: string, covered = false) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.25, 1.25], 0.4, 0.17);
  pr(s, f.rect(0, 1.5, -0.45, 0.45), 0.3, 0.38, [120, 124, 132]);
  for (let i = 0; i < 6; i++) {
    const a = 0.1 + (i % 3) * 0.45;
    const b = -0.4 + Math.floor(i / 3) * 0.42;
    if (hash(`${seed}b${i}`) < 0.18) continue;
    const h = 0.18 + hash(`${seed}h${i}`) * 0.2;
    pr(s, f.rect(a, a + 0.38, b, b + 0.36), 0.38, 0.38 + h, BAGS[Math.floor(hash(`${seed}c${i}`) * BAGS.length)]);
  }
  if (covered) {
    for (const [a, b] of [[0.04, -0.42], [0.04, 0.42], [1.46, -0.42], [1.46, 0.42]] as P2[]) pr(s, f.rect(a - 0.03, a + 0.03, b - 0.03, b + 0.03), 0.38, 1.0, CHASSIS);
    pr(s, f.rect(0, 1.5, -0.46, 0.46), 1.0, 1.06, [60, 110, 170]);
  }
  pr(s, f.rect(-0.4, 0, -0.03, 0.03), 0.26, 0.3, CHASSIS);
}

/** Dolly with an LD3 container (widebody baggage). */
function dolly(s: Iso, x: number, y: number, ang: number, seed: string) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.3, 1.4], 0.55, 0.17);
  pr(s, f.rect(0, 1.7, -0.62, 0.62), 0.3, 0.38, [110, 114, 122]);
  if (hash(seed) > 0.12) {
    // Contoured container: the lower outer edge is cut at an angle.
    box3(s, f.rect(0.12, 1.58, -0.55, 0.55), [0.38, 0.38, 0.38, 0.38], [1.0, 1.0, 1.0, 1.0], METAL);
    const sg = sideVisible(ang, 1) ? 1 : -1;
    s.poly([[...f.at(0.5, sg * 0.555), 0.45] as [number, number, number], [...f.at(1.2, sg * 0.555), 0.45] as [number, number, number], [...f.at(1.2, sg * 0.555), 0.93] as [number, number, number], [...f.at(0.5, sg * 0.555), 0.93] as [number, number, number]], [150, 156, 166]);
  }
  pr(s, f.rect(-0.4, 0, -0.03, 0.03), 0.26, 0.3, CHASSIS);
}

/** Belt loader: foot at (x, y), the belt rising along `ang` to the hold door at height `top`. No bags on it without `t`. */
function beltLoader(s: Iso, x: number, y: number, ang: number, top: number, t: number | null, len = 3) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.5, len - 0.6], 0.38);
  pr(s, f.rect(0.25, len - 0.25, -0.42, 0.42), 0.2, 0.55, GSE_W);
  pr(s, f.rect(0.3, 1.0, -0.42, -0.02), 0.55, 1.15, GSE_Y);
  pr(s, f.rect(0.32, 0.36, -0.4, -0.04), 0.7, 1.1, CABGLASS);
  const z0 = 0.75;
  const zAt = (a: number) => lerp(z0, top, (a - 0.1) / (len - 0.1));
  pr(s, f.rect(len - 0.9, len - 0.8, -0.28, 0.28), 0.55, zAt(len - 0.85) - 0.05, CHASSIS);
  box3(s, f.rect(0.1, len, -0.32, 0.32), [z0 - 0.1, top - 0.1, top - 0.1, z0 - 0.1], [z0, top, top, z0], [64, 68, 76]);
  for (let i = 0; t !== null && i < 4; i++) {
    const p = (((hash(`belt${i}`) + t * 0.22) % 1) + 1) % 1;
    const a = 0.3 + p * (len - 0.6);
    pr(s, f.rect(a - 0.16, a + 0.16, -0.18, 0.18), zAt(a), zAt(a) + 0.24, BAGS[i % BAGS.length]);
  }
  for (const sg of [-1, 1]) box3(s, f.rect(0.1, len, sg * 0.36 - 0.03, sg * 0.36 + 0.03), [z0, top, top, z0], [z0 + 0.22, top + 0.22, top + 0.22, z0 + 0.22], GSE_Y);
}

/** Container loader (widebodies): a scissor platform at the cargo door. */
function kLoader(s: Iso, x: number, y: number, ang: number, top: number, seed: string) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.6, 3.6], 0.8);
  pr(s, f.rect(0.2, 4.2, -0.9, 0.9), 0.2, 0.5, [120, 124, 134]);
  pr(s, f.rect(0.2, 1.0, 0.45, 0.9), 0.5, 1.35, GSE_Y);
  pr(s, f.rect(0.22, 0.26, 0.5, 0.86), 0.8, 1.25, CABGLASS);
  for (const sg of [-1, 1]) pr(s, f.rect(2.6, 4.0, sg * 0.7 - 0.05, sg * 0.7 + 0.05), 0.5, top - 0.15, CHASSIS);
  pr(s, f.rect(2.4, 4.3, -0.9, 0.9), top - 0.15, top, GSE_Y);
  pr(s, f.rect(1.1, 2.4, -0.8, 0.8), 0.9, 1.0, GSE_Y);
  for (const sg of [-1, 1]) pr(s, f.rect(2.4, 4.3, sg * 0.88 - 0.03, sg * 0.88 + 0.03), top, top + 0.35, GSE_Y);
  if (hash(seed) > 0.2) box3(s, f.rect(2.7, 3.9, -0.6, 0.6), [top, top, top, top], [top + 0.66, top + 0.66, top + 0.66, top + 0.66], METAL);
  box3(s, f.rect(1.2, 2.3, -0.55, 0.55), [1.0, 1.0, 1.0, 1.0], [1.6, 1.6, 1.6, 1.6], METAL);
}

/** Catering truck: cab away from the plane, the box raised on a scissor lift to the door. */
function catering(s: Iso, x: number, y: number, ang: number, sill: number, stripe: RGB) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.5, 3.3], 0.48);
  pr(s, f.rect(0, 3.9, -0.5, 0.5), 0.22, 0.45, CHASSIS);
  pr(s, f.rect(0, 1.1, -0.55, 0.55), 0.45, 1.3, GSE_W);
  pr(s, f.rect(0.02, 0.4, -0.5, 0.5), 0.85, 1.22, CABGLASS);
  const b0 = sill - 0.06;
  for (const sg of [-1, 1]) {
    box3(s, f.rect(1.5, 3.6, sg * 0.4 - 0.04, sg * 0.4 + 0.04), [0.45, b0, b0, 0.45], [0.55, b0, b0, 0.55], [150, 154, 160]);
    box3(s, f.rect(1.5, 3.6, sg * 0.4 - 0.04, sg * 0.4 + 0.04), [b0 - 0.1, 0.45, 0.45, b0 - 0.1], [b0, 0.55, 0.55, b0], [150, 154, 160]);
  }
  pr(s, f.rect(1.3, 3.8, -0.62, 0.62), b0, b0 + 1.1, GSE_W);
  const sg = sideVisible(ang, 1) ? 1 : -1;
  s.poly([[...f.at(1.3, sg * 0.625), b0 + 0.55] as [number, number, number], [...f.at(3.8, sg * 0.625), b0 + 0.55] as [number, number, number], [...f.at(3.8, sg * 0.625), b0 + 0.72] as [number, number, number], [...f.at(1.3, sg * 0.625), b0 + 0.72] as [number, number, number]], stripe);
  pr(s, f.rect(3.8, 4.25, -0.45, 0.45), b0 - 0.05, b0, [150, 154, 160]);
  for (const b of [-0.43, 0.43]) pr(s, f.rect(3.8, 4.25, b - 0.03, b + 0.03), b0, b0 + 0.45, GSE_Y);
}

/** Fuel tanker (narrowbodies and smaller). */
function tanker(s: Iso, x: number, y: number, ang: number, scale = 1) {
  const f = frame(x, y, ang);
  const L = 4.3 * scale;
  wheels(s, f, [0.5, L - 1.2, L - 0.5], 0.5);
  pr(s, f.rect(0, L, -0.5, 0.5), 0.22, 0.45, CHASSIS);
  pr(s, f.rect(0, 1.1, -0.56, 0.56), 0.45, 1.35, [214, 60, 48]);
  pr(s, f.rect(0.02, 0.36, -0.5, 0.5), 0.9, 1.28, CABGLASS);
  pr(s, f.rect(1.2, L - 0.05, -0.45, 0.45), 0.45, 0.6, GSE_W);
  pr(s, f.rect(1.2, L - 0.05, -0.58, 0.58), 0.6, 1.3, GSE_W);
  pr(s, f.rect(1.25, L - 0.1, -0.42, 0.42), 1.3, 1.48, GSE_W);
  const sg = sideVisible(ang, 1) ? 1 : -1;
  s.poly([[...f.at(1.2, sg * 0.585), 0.85] as [number, number, number], [...f.at(L - 0.05, sg * 0.585), 0.85] as [number, number, number], [...f.at(L - 0.05, sg * 0.585), 0.98] as [number, number, number], [...f.at(1.2, sg * 0.585), 0.98] as [number, number, number]], [214, 60, 48]);
}

/** Hydrant dispenser (widebodies): a low truck with a lifting platform under the wing. */
function dispenser(s: Iso, x: number, y: number, ang: number, up = 1) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.45, 2.5], 0.5);
  pr(s, f.rect(0, 3, -0.55, 0.55), 0.22, 0.55, [214, 60, 48]);
  pr(s, f.rect(0, 0.9, -0.55, 0.55), 0.55, 1.25, GSE_W);
  pr(s, f.rect(0.02, 0.34, -0.5, 0.5), 0.8, 1.18, CABGLASS);
  const z = lerp(0.62, 1.15, up);
  pr(s, f.rect(1.6, 1.7, -0.1, 0.1), 0.55, z, CHASSIS);
  pr(s, f.rect(1.3, 2.8, -0.5, 0.5), z, z + 0.07, GSE_Y);
  for (const b of [-0.48, 0.48]) pr(s, f.rect(1.3, 2.8, b - 0.03, b + 0.03), z + 0.07, z + 0.4, GSE_Y);
}

/** Thin hose or cable between two points (drawn as small blocks). */
function hose(s: Iso, a: [number, number, number], b: [number, number, number], col: RGB, r = 0.06) {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.18));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = lerp(a[0], b[0], t);
    const y = lerp(a[1], b[1], t);
    const z = lerp(a[2], b[2], t) - Math.sin(t * Math.PI) * 0.15;
    pr(s, [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], Math.max(0, z - r), z + r, col);
  }
}

const stairsLength = (top: number, motor: boolean) => (motor ? Math.max(2.2, top * 1.25) : Math.max(0.6, top * 0.9));

/** Mobile airstairs: bottom at (x, y), rising along `ang` to a platform at height `top`. */
function stairs(s: Iso, x: number, y: number, ang: number, top: number, motor = true, len = stairsLength(top, motor)) {
  const f = frame(x, y, ang);
  const base = motor ? 0.5 : 0.05;
  if (motor) {
    wheels(s, f, [0.4, len], 0.42);
    pr(s, f.rect(0, len + 0.6, -0.48, 0.48), 0.2, 0.5, GSE_W);
    pr(s, f.rect(0.05, 0.85, 0.12, 0.48), 0.5, 1.15, GSE_W);
    pr(s, f.rect(0.07, 0.11, 0.14, 0.46), 0.7, 1.1, CABGLASS);
  }
  const n = motor ? Math.max(3, Math.round((top - base) / 0.22)) : 3;
  const sg = sideVisible(ang, 1) ? 1 : -1;
  // Solid side panel on the far side, then the steps, then the near side panel.
  box3(s, f.rect(0, len, -sg * 0.42 - 0.03, -sg * 0.42 + 0.03), [base, base, base, base], [base + 0.15, top, top, base + 0.15], [206, 210, 214]);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * len;
    const z = base + ((i + 1) / n) * (top - base);
    pr(s, f.rect(a0, a0 + len / n + 0.02, -0.38, 0.38), z - 0.07, z, [150, 154, 160]);
  }
  if (motor) pr(s, f.rect(len, len + 0.6, -0.42, 0.42), top - 0.08, top, [150, 154, 160]);
  box3(s, f.rect(0, len, sg * 0.42 - 0.03, sg * 0.42 + 0.03), [base, base, base, base], [base + 0.15, top, top, base + 0.15], motor ? GSE_W : [214, 218, 222]);
  if (motor) for (const b of [-0.42, 0.42]) {
    box3(s, f.rect(0, len + 0.6, b - 0.025, b + 0.025), [base + 0.5, top + 0.5, top + 0.5, base + 0.5], [base + 0.55, top + 0.55, top + 0.55, base + 0.55], [230, 232, 234]);
    pr(s, f.rect(len + 0.55, len + 0.6, b - 0.025, b + 0.025), top, top + 0.55, [230, 232, 234]);
  }
}

function gpu(s: Iso, x: number, y: number, ang: number) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.25, 1.0], 0.36, 0.16);
  pr(s, f.rect(0, 1.25, -0.42, 0.42), 0.18, 0.82, [196, 204, 186]);
  const sg = sideVisible(ang, 1) ? 1 : -1;
  s.poly([[...f.at(0.2, sg * 0.425), 0.35] as [number, number, number], [...f.at(0.7, sg * 0.425), 0.35] as [number, number, number], [...f.at(0.7, sg * 0.425), 0.68] as [number, number, number], [...f.at(0.2, sg * 0.425), 0.68] as [number, number, number]], [90, 100, 92]);
}

export function pushTug(s: Iso, x: number, y: number, ang: number, big: boolean) {
  const f = frame(x, y, ang);
  const L = big ? 3 : 2.2;
  const W = big ? 0.95 : 0.7;
  wheels(s, f, [0.5, L - 0.5], W - 0.1, 0.24);
  pr(s, f.rect(0, L, -W, W), 0.2, big ? 0.85 : 0.7, GSE_Y);
  pr(s, f.rect(L - 0.9, L - 0.2, -W * 0.7, W * 0.7), big ? 0.85 : 0.7, big ? 1.6 : 1.35, shade(GSE_Y, 0.96));
  pr(s, f.rect(L - 0.92, L - 0.88, -W * 0.6, W * 0.6), big ? 1.0 : 0.85, big ? 1.5 : 1.25, CABGLASS);
  s.ctx.globalAlpha = 1;
}

function serviceVan(s: Iso, x: number, y: number, ang: number, tank: RGB) {
  const f = frame(x, y, ang);
  wheels(s, f, [0.4, 2.1], 0.44);
  pr(s, f.rect(0, 2.6, -0.46, 0.46), 0.2, 0.42, CHASSIS);
  pr(s, f.rect(0, 0.95, -0.48, 0.48), 0.42, 1.2, GSE_W);
  pr(s, f.rect(0.02, 0.32, -0.44, 0.44), 0.78, 1.12, CABGLASS);
  pr(s, f.rect(1.05, 2.55, -0.44, 0.44), 0.42, 1.05, tank);
}

/* ---------- Layout ---------- */

/** Depth of the equipment waiting area along the right edge of the stand. */
const WAIT_D = 5.6;

export function layout(m: PlaneModel | null, tier: number) {
  const L = m?.length ?? 12;
  const span = m?.wing.span ?? 7.4;
  const fw = (m?.width ?? 2) / 2;
  const kit = GATE_KIT[Math.max(0, tier)] ?? GATE_KIT[0];
  const nb = tier >= 0 && !m?.military ? kit.bridges : 0; // no jet bridges for military planes
  const XF = 6; // facade, at the plane's axis
  const road: [number, number] = [XF + 2.3, XF + 4.5];
  const XN = road[1] + (tier >= 4 ? 3.4 : 2.8); // nose (room for the tug)
  const x1 = XN + L + 3.8; // room behind the tail for the vehicles that go around it
  // Extra room on the right for the equipment waiting area.
  const starboard = Math.max(span + 1.8, fw + 9) + WAIT_D;
  const port = nb ? Math.max(span + 2.2, fw + 6.5 + 1.9 * nb) : Math.max(span + 4.2, fw + 7);
  const YP = starboard;
  const y1 = YP + port;
  return { L, span, fw, XF, road, XN, x1, YP, y1, nb };
}

/* ---------- Scene ---------- */

const sideCache = new Map<string, { front: boolean; over: PlanePart[] }>();
const partCache = new Map<string, HTMLCanvasElement>();
let maskCanvas: HTMLCanvasElement | null = null;
/** Things around a holiday plane, behind and in front of it (outlined, so drawn once). */
const propCache = new Map<string, HTMLCanvasElement[]>();
const planeCache = new Map<string, { canvas: HTMLCanvasElement; texts: ReturnType<typeof textQueueSlice> }>();

/**
 * Is a box around the plane (a0..a1 along it, b0..b1 across, up to h) in front
 * of the plane or behind it? See `place` in drawGate.
 */
function sideOf(m: PlaneModel, a0: number, a1: number, b0: number, b1: number, h: number) {
  const key = `${m.id}|${a0.toFixed(2)}|${a1.toFixed(2)}|${b0.toFixed(2)}|${b1.toFixed(2)}|${h.toFixed(2)}`;
  let side = sideCache.get(key);
  if (!side) {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 3; j++) for (let q = 1; q <= 3; q++) pts.push([a0 + ((a1 - a0) * i) / 2, b0 + ((b1 - b0) * j) / 3, (h * q) / 3]);
    side = look(m, pts, 0.15);
    sideCache.set(key, side);
  }
  return side;
}

/** Same for a vehicle on the move, at any angle (its place is rounded, to look only once). */
function sideAt(m: PlaneModel, [a, b, ang]: [number, number, number], len: number, w: number, h: number) {
  const r = (v: number, n: number) => Math.round(v * n) / n;
  const [qa, qb, qg] = [r(a, 3), r(b, 3), r(ang, 6)];
  const key = `~${m.id}|${qa}|${qb}|${qg}|${len}|${w}|${h}`;
  let side = sideCache.get(key);
  if (!side) {
    const pts: [number, number, number][] = [];
    const [c, s] = [Math.cos(qg), Math.sin(qg)];
    for (const i of [-0.5, 0, 0.5]) for (const j of [-0.5, 0.5]) for (const z of [0.3, h * 0.6, h]) pts.push([qa + c * i * len - s * j * w, qb + s * i * len + c * j * w, z]);
    side = look(m, pts, 0.24);
    if (sideCache.size > 6000) sideCache.clear();
    sideCache.set(key, side);
  }
  return side;
}

/** The service road along the terminals, from y0 to y1. */
export function drawRoad(s: Iso, road: [number, number], y0: number, y1: number) {
  const strip = (a: number, b: number, c: number, d: number, z: number, col: RGB) => s.flat([[a, c], [b, c], [b, d], [a, d]], z, col);
  strip(road[0], road[1], y0, y1, 0.025, ROAD);
  for (const x of [road[0] + 0.08, road[1] - 0.12]) strip(x, x + 0.05, y0, y1, 0.03, PAINT_W);
  const mid = (road[0] + road[1]) / 2;
  for (let y = y0 + 0.5; y < y1 - 0.5; y += 1.4) strip(mid - 0.03, mid + 0.03, y, y + 0.7, 0.03, PAINT_W);
}

/** Follow the view ray through each point: what is in front of it, and what is behind? */
function look(m: PlaneModel, pts: [number, number, number][], step: number) {
  const geo = planeGeom(m);
  let hidden = 0;
  let hides = 0;
  const over = new Set<PlanePart>();
  for (const [a, b, z] of pts) {
    for (let d = step; d < 12; d += step) {
      const part = planeHitPart(m, a + d, b + d, z + d, geo);
      if (part) {
        hidden++;
        over.add(part);
        break;
      }
    }
    for (let d = step; d < 12 && z - d > 0; d += step) {
      if (planeHit(m, a - d, b - d, z - d, geo)) {
        hides++;
        break;
      }
    }
  }
  // Something that covers part of the plane is drawn after it; the plane
  // parts that in turn cover it (a tailplane, a wing) are put back on top.
  return hides > 0 ? { front: true, over: [...over] } : { front: hidden === 0, over: [] };
}

/** Floor of the passenger level in the terminal. */
const GLASS_Z0 = 1.8;

/* ---------- Jet bridges ---------- */

type Bridge = { yr: number; xr: number; floor: number; door: { a: number; sill: number }; upper: boolean };
function bridgesOf(m: PlaneModel | null, tier: number): Bridge[] {
  const { nb, YP, XN, fw } = layout(m, tier);
  if (!m || !nb) return [];
  const doors = planeDoors(m);
  const list = [doors.main[0], ...(nb >= 2 ? [doors.main[1] ?? doors.rear] : []), ...(nb >= 3 ? [doors.upper[0] ?? doors.rear] : [])];
  return list.map((d, i) => ({ yr: YP + fw + 4.6 + 1.9 * i, xr: XN + d.a - 1.3, floor: d.deck === "upper" ? 4.3 : GLASS_Z0 + 0.1, door: d, upper: d.deck === "upper" }));
}
/** The cab at the end of a bridge. Off the door, the tunnel pulls back towards the rotunda. */
function cabOf(b: Bridge, m: PlaneModel, lay: ReturnType<typeof layout>, dock: number) {
  const wAt = bodyProfile(m).w(b.door.a) * (b.upper ? 0.78 : 1);
  const cabY0 = lay.YP + wAt + 0.28 + (1 - dock) * Math.min(2.2, b.yr - lay.YP - wAt - 2.6);
  const cabY1 = cabY0 + 1.5;
  return { wAt, cabY0, cabY1, cx: lay.XN + b.door.a - (1 - dock) * 0.2, cy: (cabY0 + cabY1) / 2 };
}
/** Columns under the fixed corridor; none on the service road. */
function columnsOf(x0: number, xr: number, road: [number, number]) {
  const out: number[] = [];
  for (let x = x0 + 2.2; x < xr - 0.8; x += 3) if (x < road[0] - 0.3 || x > road[1] + 0.8) out.push(x);
  return out;
}

/* ---------- Equipment: every vehicle of a stand ---------- */

/** Seconds a loader, a belt or a flight of stairs takes to go up or down. */
const LIFT = 0.9;

/**
 * One thing that drives. `unit` is its place at the plane; `car` says which
 * trailer of the unit it is. `side`: behind the plane, in front of it, or a box
 * to find out (see `place`). `draw` gets how far it is raised (`up`, 0 to 1);
 * hoses and cables are only there at 1.
 */
type Item = {
  unit: Unit;
  car?: number;
  side: "back" | "front" | [number, number, number, number, number];
  draw: (s: Iso, p: Pose, up: number, t: number) => void;
};
const placeOf = (it: Item): Pose => {
  const { unit: u, car } = it;
  const d = car === undefined ? 0 : u.cars![car];
  return { x: u.x + Math.cos(u.ang) * d, y: u.y + Math.sin(u.ang) * d, ang: u.ang };
};

const equipmentCache = new Map<string, Item[]>();
function equipment(m: PlaneModel, tier: number, seed: string): Item[] {
  const key = `${m.id}|${tier}|${seed}`;
  let list = equipmentCache.get(key);
  if (!list) {
    if (equipmentCache.size > 40) equipmentCache.clear();
    list = makeEquipment(m, tier, seed);
    equipmentCache.set(key, list);
  }
  return list;
}

function makeEquipment(m: PlaneModel, tier: number, seed: string): Item[] {
  if (m.holiday) return [];
  const { L, span, fw, XN, YP } = layout(m, tier);
  const doors = planeDoors(m);
  const geo = planeGeom(m);
  const prof = bodyProfile(m);
  const pz = planeZ(m);
  const mil = !!m.military;
  const big = tier >= 4;
  const holdZ = pz + m.height * 0.18;
  const P = (a: number, b: number): P2 => [XN + a, YP + b];
  const LE = geo.LE;
  const out: Item[] = [];
  const add = (id: string, side: Item["side"], a: number, b: number, ang: number, [len, w, h]: [number, number, number], draw: Item["draw"], more: Partial<Unit> = {}) => {
    const [x, y] = P(a, b);
    const unit: Unit = { id, x, y, ang, len, w, h, ...more };
    out.push({ unit, side, draw });
    return unit;
  };
  /** Is the box free of the plane (no wing, tail or engine inside it)? */
  const free = (a0: number, a1: number, b0: number, b1: number, h: number) => {
    for (let a = a0; a <= a1; a += 0.25) for (let b = b0; b <= b1; b += 0.25) for (let z = 0.2; z <= h; z += 0.25) if (planeHit(m, a, b, z, geo)) return false;
    return true;
  };

  // Tug in front of the nose, ready for push-back (tier 2 and up), with its tow bar.
  if (tier >= 2)
    add("tug", "back", -0.5, 0, Math.PI, big ? [3, 1.9, 1.6] : [2.2, 1.4, 1.35], (s, p, up) => {
      pushTug(s, p.x, p.y, p.ang, big);
      if (up >= 1) pr(s, frame(XN, YP, 0).rect(-0.55, prof.nose * 0.7, -0.04, 0.04), 0.3, 0.36, CHASSIS);
    }, { turn: 1.1 }); // steers with all its wheels
  // Ground power on the right of the nose.
  if (tier >= 1)
    add("gpu", "back", 0.2, -fw - 1.7, 0, [1.25, 0.84, 0.85], (s, p, up) => {
      gpu(s, p.x, p.y, p.ang);
      if (up >= 1) hose(s, [p.x + 0.6, p.y + 0.4, 0.6], [...P(prof.nose * 0.6, -fw * 0.4), pz + 0.2] as [number, number, number], [30, 30, 34], 0.04);
    });
  // Fuel: right wing, ahead of the leading edge (and the left wing too on widebodies).
  if (tier >= 4) {
    // A dispenser under the left wing, outside the engines, the cab towards the wingtip.
    for (const side of [1]) {
      let b = fw + span * 0.42;
      const at = () => LE(b + 1.2) + 0.7;
      while (b < span - 1.5 && !free(at() - 0.65, at() + 0.65, ...(side < 0 ? [-b - 3.1, -b] : [b, b + 3.1]) as [number, number], 1.4)) b += 0.2;
      const a = at();
      // Under the left wing: drawn before the plane so the wing and engines cover it.
      add(side < 0 ? "fuel" : "fuel2", "back", a, side * (b + 3), (-side * Math.PI) / 2, [3, 1.1, 1.3], (s, p, up) => {
        dispenser(s, p.x, p.y, p.ang, up);
        if (up >= 1) hose(s, [...P(a, side * (b + 1)), 1.3] as [number, number, number], [...P(a + 0.2, side * (b + 0.7)), pz + m.height * 0.12] as [number, number, number], [34, 34, 38], 0.05);
      });
    }
  }
  {
    const b = -(fw + (tier >= 4 ? Math.max(span * 0.5, 5.1) : span * 0.5));
    const len = tier >= 4 ? 3 : tier === 0 ? 1.6 : 4.3 * (tier <= 1 ? 0.7 : 1);
    const [w, h] = tier >= 4 ? [1.1, 1.3] : tier === 0 ? [0.8, 0.8] : [1.16, 1.5];
    let a1 = LE(b) - 0.4;
    while (a1 > len - 2 && !free(a1 - len, a1, b - w / 2 - 0.1, b + w / 2 + 0.1, h)) a1 -= 0.2;
    add(
      "fuel",
      "back",
      a1 - len,
      b,
      0,
      [len, w, h],
      (s, p, up) => {
        if (tier === 0) {
          const f = frame(p.x, p.y, p.ang);
          wheels(s, f, [0.4, 1.2], 0.36, 0.16);
          pr(s, f.rect(0, 1.6, -0.4, 0.4), 0.18, 0.3, CHASSIS);
          pr(s, f.rect(0.2, 1.5, -0.34, 0.34), 0.3, 0.8, [214, 60, 48]);
        } else if (tier >= 4) dispenser(s, p.x, p.y, p.ang, up);
        else tanker(s, p.x, p.y, p.ang, tier <= 1 ? 0.7 : 1);
        if (up >= 1) hose(s, [...P(a1 - 0.3, b), tier >= 4 ? 1.3 : 0.8] as [number, number, number], [...P(LE(b) + 0.6, b + 0.4), pz + m.height * 0.12] as [number, number, number], [34, 34, 38], 0.05);
      },
      { hand: tier === 0 },
    );
  }
  // Baggage: belt loaders and carts (small planes), container loaders and dollies (widebodies).
  // Cargo doors on the right side, where the real types have them.
  const fwdHold = doors.cargo.fwd;
  const aftHold = doors.cargo.aft;
  if (tier >= 2 && !mil) {
    const belt = (z: number, dt: number): Item["draw"] => (s, p, up, t) => beltLoader(s, p.x, p.y, p.ang, lerp(0.95, z, up), up >= 1 ? t + dt : null);
    // The front loader leaves room for the catering truck at the first door.
    const beside = big ? Math.max(fwdHold, doors.main[0].a + 1.7) : fwdHold;
    const front = beside === fwdHold || free(beside - 1.1, beside + 1.1, -fw - 5, -fw - 0.25, 1.4) ? beside : fwdHold;
    (tier === 2 ? [aftHold] : [front, aftHold]).forEach((hold, i) => {
      // A little to the side when an engine is too close to drive past.
      const a = hold + (big ? ([0, -0.1, -0.2, -0.3, -0.4, 0.1, 0.2, 0.3].find((d) => free(hold + d - 1.05, hold + d + 1.05, -fw - 5, -fw - 0.6, 1.4)) ?? 0) : 0);
      if (big) add(`loader${i}`, "back", a, -fw - 4.3, Math.PI / 2, [4.3, tier >= 5 ? 1.85 : 1.7, 1.4], (s, p, up) => kLoader(s, p.x, p.y, p.ang, lerp(1, holdZ + 0.15, up), `${seed}k${i}`));
      else add(`loader${i}`, "back", a, -fw - 3.1, Math.PI / 2, [3, 0.86, 1.2], belt(holdZ + 0.2, 0));
    });
    if (tier === 4 && Math.abs(doors.rear.a - aftHold - 2.2) > 1.2 && free(aftHold + 1.6, aftHold + 2.8, -fw - 3.4, -fw - 0.2, holdZ + 0.6)) add("belt", "back", aftHold + 2.2, -fw - 3.1, Math.PI / 2, [3, 0.86, 1.2], belt(holdZ + 0.2, 0.5));
    // A baggage train next to the rear hold.
    const cars: number[] = [];
    for (let i = 0; i < (tier === 2 ? 2 : 3); i++) {
      const d = 1.9 + i * (big ? 2.1 : 1.9);
      if (aftHold - 1.6 + d + 1.7 < L + 2) cars.push(d);
    }
    // Far enough out to pass the engines.
    let out1 = fw + (big ? 6.6 : 5.4);
    while (out1 < fw + 9 && !free(aftHold - 5, aftHold + 6, -out1 - 0.8, -out1 + 0.8, 1.4)) out1 += 0.2;
    const train = add("train", "back", aftHold - 1.6, -out1, 0, [1.85, big ? 1.24 : 0.92, 1.4], (s, p) => tractor(s, p.x, p.y, p.ang), { cars });
    cars.forEach((_, i) => out.push({ unit: train, car: i, side: "back", draw: (s, p) => (big ? dolly(s, p.x, p.y, p.ang, `${seed}d${i}`) : cart(s, p.x, p.y, p.ang, `${seed}c${i}`, i % 2 === 1)) }));
  }
  // Catering at the right doors (box lifted to the door sill).
  if (tier >= 3 && !mil) {
    const front = { a: doors.main[0].a, z: doors.main[0].sill };
    const spots = [{ a: doors.rear.a, z: doors.rear.sill }];
    if (big) spots.push({ ...front });
    if (tier >= 5 && doors.upper[0]) spots.push({ a: doors.rear.a - 1.7, z: doors.upper[0].sill });
    // A truck only goes where its box can reach the door without touching an
    // engine or the tailplane; otherwise it serves the front door instead.
    const ok = (a: number, z: number) => free(a - 0.6, a + 0.6, -fw - 4.8, -fw - 0.25, z + 0.3);
    const good = spots.map((sp) => (ok(sp.a, sp.z) ? sp : front));
    good
      .filter((sp, i) => good.findIndex((q) => q.a === sp.a && q.z === sp.z) === i)
      .forEach((sp, i) => add(`catering${i}`, "back", sp.a, -fw - 4.35, Math.PI / 2, [4.25, 1.24, 1.85], (s, p, up) => catering(s, p.x, p.y, p.ang, lerp(0.8, sp.z, up), i % 2 ? [200, 70, 60] : [60, 110, 170])));
    // Toilet service at the back.
    add("toilet", "back", Math.max(L - 0.2, doors.rear.a + 3.5), -fw - 1.2, Math.PI, [2.6, 0.96, 1.2], (s, p) => serviceVan(s, p.x, p.y, p.ang, [70, 120, 190]));
  }
  if (tier >= 4 && !mil) add("water", [L - 0.4, L + 1.2, fw - 0.6, fw + 0.9, 1.6], L + 0.4, fw + 0.3, Math.PI / 2, [2.6, 0.96, 1.2], (s, p) => serviceVan(s, p.x, p.y, p.ang, [226, 230, 236]));

  // Stairs and ladders on the left side, at the real boarding point.
  const airstairs = (id: string, d: { a: number; sill: number }) => {
    const len = stairsLength(d.sill, true);
    add(id, [d.a - 0.5, d.a + 0.5, fw + 0.3, fw + 1.2 + len, d.sill + 0.6], d.a, fw + 0.62 + len, -Math.PI / 2, [len + 0.6, 0.96, Math.min(1.35, d.sill) + 0.5], (s, p, up) => stairs(s, p.x, p.y, p.ang, lerp(Math.min(1.35, d.sill), d.sill, up), true, len));
  };
  if (mil) {
    const d = doors.boarding;
    if (m.canopy || m.fighter) {
      // Crew ladder hooked on the cockpit side.
      const len = Math.max(0.8, d.sill * 0.55);
      let la = d.a; // ahead of the wing
      while (la > d.a - 0.9 && !free(la - 0.5, la + 0.5, fw + 0.45, fw + 2.6, 0.9)) la -= 0.1;
      add("ladder", [la - 0.4, la + 0.4, fw, fw + 0.4 + len, d.sill + 0.2], la, fw + 0.15 + len, -Math.PI / 2, [stairsLength(d.sill, false), 0.86, 0.9], (s, p) => stairs(s, p.x, p.y, p.ang, d.sill, false), { hand: true });
    } else airstairs("stairs0", d);
    if (m.ramp) {
      // A forklift bringing a pallet to the rear ramp.
      const fa = prof.t0 + prof.tailT * 0.1 + Math.max(1.6, prof.tailT * 0.55) + 1.6;
      add("forklift", [fa - 0.8, fa + 0.8, fw + 0.3, fw + 1.4, 1.4], fa, fw + 0.8, Math.PI, [1.1, 0.8, 1.3], (s, p) => {
        const f = frame(p.x, p.y, p.ang);
        wheels(s, f, [0.2, 0.9], 0.3, 0.14);
        pr(s, f.rect(0, 1.1, -0.36, 0.36), 0.2, 0.62, GSE_Y);
        pr(s, f.rect(0.5, 1.0, -0.3, 0.3), 0.62, 1.2, CABGLASS);
        pr(s, f.rect(-0.08, 0, -0.36, 0.36), 0.1, 1.3, CHASSIS);
        pr(s, f.rect(-0.9, -0.1, -0.4, 0.4), 0.35, 0.45, [140, 112, 70]);
        pr(s, f.rect(-0.85, -0.15, -0.36, 0.36), 0.45, 0.95, [86, 96, 60]);
      });
    }
    if (m.fighter) {
      // Munitions trailer and a fire extinguisher by the wing.
      const ma = geo.TE(fw + 1) + 0.6;
      add("munitions", [ma - 0.2, ma + 1.8, fw + 1.1, fw + 2.1, 0.8], ma, fw + 1.6, 0, [1.7, 0.86, 0.5], (s, p) => {
        const f = frame(p.x, p.y, p.ang);
        wheels(s, f, [0.3, 1.4], 0.4, 0.12);
        pr(s, f.rect(0, 1.7, -0.4, 0.4), 0.16, 0.24, GSE_W);
        for (const db of [-0.2, 0.2]) {
          pr(s, f.rect(0.15, 1.5, db - 0.12, db + 0.12), 0.24, 0.48, [92, 98, 90]);
          pr(s, f.rect(1.5, 1.62, db - 0.06, db + 0.06), 0.3, 0.42, [70, 72, 70]);
        }
      }, { hand: true });
      add("extinguisher", [-1, -0.6, fw + 1, fw + 1.4, 0.9], -0.8, fw + 1.2, 0, [0.3, 0.3, 0.8], (s, p) => pr(s, frame(p.x, p.y, p.ang).rect(-0.14, 0.14, -0.14, 0.14), 0, 0.8, [200, 50, 40]), { hand: true });
    }
  } else if (tier === 0) {
    const d = doors.boarding;
    const high = m.wing.mount === "high";
    // High wing (Cub style): a small step stool at the cabin door under the wing.
    // Low wing: step up on the wing walk at the trailing edge of the root.
    const sa = high ? d.a : geo.TE(fw + 0.4) + 0.35;
    const top = high ? d.sill * 0.8 : geo.wingZ(fw + 0.4) + 0.05;
    const sb = fw + (high ? 0.35 : 0.3);
    const len = stairsLength(top, false);
    add("step", [sa - 0.4, sa + 0.4, sb, sb + 1.2, top + 0.1], sa, sb + len, -Math.PI / 2, [len, 0.86, 0.8], (s, p) => stairs(s, p.x, p.y, p.ang, top, false), { hand: true });
    const ca = high ? d.a + 1.3 : sa + 1.1;
    add("trolley", [ca - 0.2, ca + 1.5, fw + 1.5, fw + 2.3, 0.6], ca, fw + 1.9, 0, [1.3, 0.7, 0.6], (s, p) => {
      const f = frame(p.x, p.y, p.ang);
      wheels(s, f, [0.2, 0.9], 0.3, 0.12);
      pr(s, f.rect(0, 1.1, -0.32, 0.32), 0.2, 0.26, [120, 124, 132]);
      pr(s, f.rect(0.1, 0.5, -0.25, 0.1), 0.26, 0.56, BAGS[0]);
      pr(s, f.rect(0.55, 1.0, -0.2, 0.25), 0.26, 0.48, BAGS[1]);
      pr(s, f.rect(1.1, 1.5, -0.03, 0.03), 0.22, 0.26, CHASSIS);
    }, { hand: true });
  } else if (tier <= 2) {
    // Turboprops board at the rear (clear of the propellers); regional jets
    // front and rear, except rear-engine jets, whose pods sit over the rear door.
    const list = tier === 1 ? [doors.boarding] : m.engines.kind !== "rear-jet" ? [doors.main[0], doors.rear] : [doors.main[0]];
    list.forEach((d, i) => airstairs(`stairs${i}`, d));
    if (tier === 1) {
      // Baggage train ahead of the front hold on the left (turboprop style), clear of the propeller.
      const train = add("train", "front", -0.7, fw + 1.1, Math.PI / 2, [1.85, 0.9, 1.4], (s, p) => tractor(s, p.x, p.y, p.ang), { cars: [1.9] });
      out.push({ unit: train, car: 0, side: "front", draw: (s, p) => cart(s, p.x, p.y, p.ang, `${seed}c`, true) });
    }
  }
  // On a short plane the extra vehicles do not fit next to the others: leave them out.
  const tight = (u: Unit) => u.id === "belt" || (u.id.startsWith("catering") && u.id !== "catering0");
  const gone = new Set<Unit>();
  // On a small nose the ground power moves forward, out of the way of the fuel truck.
  const [power, fuel] = ["gpu", "fuel"].map((id) => out.find((i) => i.unit.id === id)?.unit);
  for (let i = 0; power && fuel && i < 12 && touch(discsOf(power), discsOf(fuel), 0.1); i++) power.x -= 0.2;
  for (const { unit: u } of out) if (tight(u) && out.some(({ unit: o }) => o !== u && !gone.has(o) && touch(discsOf(u), discsOf(o), 0.05))) gone.add(u);
  return out.filter((i) => !gone.has(i.unit));
}

/* ---------- Traffic: the routes of all vehicles of a stand ---------- */

type Stand = { units: Unit[]; home: Map<string, Pose>; env: (plane: boolean) => Env };
/** The plane is felt at the corners of a small square around each point, so thin edges are not missed. */
const NEAR = [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]];
const standCache = new Map<string, Stand>();
/** Vehicles, parking slots and obstacles of a stand. */
export function standOf(m: PlaneModel, tier: number, war: boolean): Stand {
  const key = `${m.id}|${tier}|${war}`;
  const known = standCache.get(key);
  if (known) return known;
  const lay = layout(m, tier);
  const { road, x1, y1, XF, XN, YP, L, fw } = lay;
  const units = [...new Set(equipment(m, tier, "").map((i) => i.unit))];
  const geo = planeGeom(m);
  const R = 40;
  // Solid things of the jet bridges, on the doors and pulled back: [x, y, half width, lowest height].
  const solid: [number, number, number, number][] = [];
  for (const b of bridgesOf(m, tier)) {
    solid.push([b.xr, b.yr, 0.35, 0]);
    const x0 = XF - (R - Math.sqrt(R * R - (b.yr - YP) ** 2)) - 0.2;
    for (const x of columnsOf(x0, b.xr, road)) solid.push([x, b.yr, 0.3, 0]);
    for (const dock of [0, 0.5, 1]) {
      const { cx, cy, cabY0, cabY1 } = cabOf(b, m, lay, dock);
      const dist = Math.hypot(cx - b.xr, cy - b.yr);
      for (let d = 0.6; d <= dist; d += 0.3) solid.push([lerp(b.xr, cx, d / dist), lerp(b.yr, cy, d / dist), 0.7, lerp(b.floor, b.door.sill, d / dist) - 0.3]);
      const wheel = Math.max(0.9, dist - 1.6) / dist;
      solid.push([lerp(b.xr, cx, wheel), lerp(b.yr, cy, wheel), 0.85, 0]);
      for (let y = cabY0; y <= cabY1; y += 0.4) solid.push([cx, y, 0.9, b.door.sill - 0.3]);
      if (!b.upper) for (let i = 0; i < Math.max(4, Math.round(b.door.sill / 0.3)); i++) solid.push([cx + 0.55, cabY1 + i * 0.2, 0.26, 0]);
    }
  }
  const edge = war ? 1 : 0.25; // sandbags
  const env = (plane: boolean): Env => {
    const seen = new Map<number, number>();
    return {
      x0: road[0] + 0.1,
      y0: 0.25,
      x1: x1 - edge,
      y1: y1 - edge,
      lane: road[1] - 0.25,
      ceiling: (x, y) => {
        const id = Math.round(x * 20) * 10000 + Math.round(y * 20);
        let z = seen.get(id);
        if (z === undefined) {
          z = Infinity;
          for (const [sx, sy, r, low] of solid) if (low < z && (x - sx) ** 2 + (y - sy) ** 2 < r * r) z = low;
          // Nobody drives under the fuselage, even where there is room.
          if (plane && x > XN - 0.35 && x < XN + L + 0.2 && Math.abs(y - YP) < fw * 0.85) z = 0;
          if (plane) for (let q = 0.15; q < Math.min(z, 2.4); q += 0.15) if (NEAR.some(([a, b]) => planeHit(m, x - XN + a, y - YP + b, q, geo))) z = q;
          seen.set(id, z);
        }
        return z;
      },
    };
  };
  const stand = { units, home: slots(units, { x0: road[1] + 0.8, x1: x1 - 0.9, y0: 0.75 }), env };
  if (standCache.size > 60) standCache.clear();
  standCache.set(key, stand);
  return stand;
}

const trafficCache = new Map<string, Traffic>();
/** The routes of a phase. They are worked out once per plane model. */
export function trafficOf(scene: GateScene, phase: Phase): Traffic {
  const m = getModel(scene.model!, 1);
  const tier = gateTier(m, scene.tier);
  const key = `${m.id}|${tier}|${!!scene.war}|${phase}`;
  let tr = trafficCache.get(key);
  if (!tr) {
    const { units, home, env } = standOf(m, tier, !!scene.war);
    // The tug stays at the nose when the stand is cleared: it pushes the plane back.
    const tug = units.find((u) => u.id === "tug");
    const still = phase === "clear" && tug ? discsOf(tug) : [];
    tr = planTraffic(phase === "clear" ? units.filter((u) => u !== tug) : units, home, env(phase !== "park"), phase, still, phase === "clear" ? LIFT : 0);
    if (phase === "serve") tr.time += LIFT;
    trafficCache.set(key, tr);
  }
  return tr;
}
export const trafficSeconds = (scene: GateScene, phase: Phase) => (scene.model ? trafficOf(scene, phase).time : 0);


/** Where a gate goes when two are drawn side by side (see renderGates). */
type View = {
  k: number;
  ox: number;
  oy: number;
  x1?: number;
  arcY?: number;
  arcR?: number;
  first: boolean;
  last: boolean;
  /** The camera zooms (film): text and people shrink with it. 1 = the normal view. */
  zoom?: number;
  /** The airport around the stand, drawn on the ground before everything else. */
  under?: (s: Iso) => void;
  /** Something else that drives on the stand (the film's tug), sorted between the vehicles. */
  extra?: { x: number; y: number; draw: (s: Iso) => void } | null;
  /** What moves outside the stand, drawn last. */
  over?: (s: Iso) => void;
  /** Keep soft edges (while the airport around fades in). */
  soft?: boolean;
};
/** Spot above a plane, in percent of the canvas: where its chat bubbles start. */
export type Anchor = { x: number; y: number };

export const GATES_RATIO = 0.6;

/**
 * Gates next to each other on the same curved terminal, from the back to the
 * front: a friend's plane and yours, or everybody in the friends' zone.
 * Returns the spot above each plane.
 */
export function renderGates(canvas: HTMLCanvasElement, scenes: GateScene[], t = 0, width = 1000, scale = 1): Anchor[] {
  const W = Math.max(320, Math.round(width));
  const H = Math.round(W * GATES_RATIO);
  const lays = scenes.map((sc) => {
    const m = sc.status !== "closed" && sc.model ? getModel(sc.model, 1) : null;
    return { m, ...layout(m, m ? gateTier(m, sc.tier) : -1) };
  });
  const x1 = Math.max(...lays.map((l) => l.x1));
  // Where each stand starts along the terminal.
  const from = lays.map((_, i) => lays.slice(0, i).reduce((a, l) => a + l.y1, 0));
  const total = lays.reduce((a, l) => a + l.y1, 0);
  // One arc for the whole facade: it falls back 4.6 units at both ends.
  const mid = total / 2;
  const arcR = (mid * mid + 4.6 * 4.6) / (2 * 4.6);
  // Room above the roof for the flags of a blocus, or for the taller course signs.
  const top = 7.4 + (scenes.some((sc) => sc.panel) ? 4.4 : scenes.some((sc) => sc.war) ? 2.6 : 0);
  const us = [-total, x1];
  const vs = [-top, (x1 + total) / 2 + 1.4];
  // A tail at the back must fit too.
  for (const [i, l] of lays.entries()) if (l.m) vs[0] = Math.min(vs[0], (l.XN + l.L * 0.35 + from[i] + l.YP) / 2 - (l.m.height + 10));
  const pad = Math.round(W * 0.012);
  const k = Math.min((W - pad * 2) / (us[1] - us[0]), (H - pad * 2) / (vs[1] - vs[0]));
  const ox = (W - (us[1] - us[0]) * k) / 2 - us[0] * k;
  const oy = (H - (vs[1] - vs[0]) * k) / 2 - vs[0] * k;
  const out: Anchor[] = [];
  hiResRender(canvas, W, H, scale, (base) => {
    scenes.forEach((scene, i) => {
      const y0 = from[i];
      setPalette(!!scene.war);
      try {
        const view: View = { k, ox: ox - y0 * k, oy: oy + (y0 / 2) * k, x1, arcY: mid - y0, arcR, first: i === 0, last: i === scenes.length - 1 };
        const [u, v] = withPalette(!!scene.war, () => drawGate(base, scene, t, view));
        out.push({ x: (u / W) * 100, y: (v / H) * 100 });
      } finally {
        setPalette(false);
      }
    });
  });
  return out;
}

/** Peace or war colours for everything drawn in `fn`. */
export function withGatePalette<T>(war: boolean, fn: () => T): T {
  setPalette(war);
  try {
    return withPalette(war, fn);
  } finally {
    setPalette(false);
  }
}

export function renderGate(canvas: HTMLCanvasElement, scene: GateScene, t = 0, width = GATE_W, scale = 1, ratio = GATE_RATIO) {
  const w = Math.max(320, Math.round(width));
  hiResRender(canvas, w, Math.round(w * ratio), scale, (base) => withGatePalette(!!scene.war, () => drawGate(base, scene, t)));
}

/** Where the stand sits in the canvas in the normal view. */
export function fitGate(lay: ReturnType<typeof layout>, m: PlaneModel | null, W: number, H: number) {
  const { x1, y1, XF, XN, L, YP } = lay;
  const TOP = 7.4;
  const zFin = m ? (() => { const G = planeGeom(m); return G.fin.rootZ + G.fin.h + 0.6; })() : 0;
  const pts: [number, number, number][] = [
    [0, 0, TOP], [0, y1, TOP], [XF, 0, TOP], [XF, y1, TOP],
    [0, 0, -1.4], [x1, 0, -1.4], [x1, y1, -1.4], [0, y1, -1.4], [XN + L, YP, zFin],
  ];
  const us = pts.map(([x, y]) => x - y);
  const vs = pts.map(([x, y, z]) => (x + y) / 2 - z);
  const pad = Math.round(W * 0.018);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const k = Math.min((W - pad * 2) / (u1 - u0), (H - pad * 2) / (v1 - v0));
  return { k, ox: (W - (u1 - u0) * k) / 2 - u0 * k, oy: (H - (v1 - v0) * k) / 2 - v0 * k };
}

export function drawGate(canvas: HTMLCanvasElement, scene: GateScene, t: number, view?: View): P2 {
  const ctx = canvas.getContext("2d")!;
  const GATE_W = canvas.width;
  const GATE_H = canvas.height;
  if (!view || view.first) ctx.clearRect(0, 0, GATE_W, GATE_H);

  const closed = scene.status === "closed";
  const m = !closed && scene.model ? getModel(scene.model, 1) : null;
  const tier = m ? gateTier(m, scene.tier) : -1;
  const war = scene.war ?? null;
  const mil = !!m?.military;
  const uniform: RGB | null = war ? hexRgb(branchStyle(war.branch).uniform) : null;
  const lay = layout(m, tier);
  const { L, span, fw, XF, road, XN, YP, y1, nb } = lay;
  const x1 = view?.x1 ?? lay.x1;
  const y0 = 0;
  const R = view?.arcR ?? 40; // facade curve: an arc of the round satellite seen on the Airport page
  const arcY = view?.arcY ?? YP;
  const fx = (y: number) => XF - (R - Math.sqrt(R * R - (y - arcY) * (y - arcY)));
  const TERM_TOP = 6.6;

  // Fit the diorama in the canvas.
  const { k, ox, oy } = view ?? fitGate(lay, m, GATE_W, GATE_H);
  // `let`: an object can be drawn a second time into a mask (see `overlay`).
  const anim = scene.anim ?? null;
  // The camera turns around the middle of the stand, so the scene stays in view.
  let s = new Iso(ctx, ox, oy, k).turn(anim?.rot ?? 0, x1 / 2, (y0 + y1) / 2);
  const zoom = view?.zoom ?? 1;
  const g = Math.max(1, Math.round(k / zoom / 9)); // text pixel size
  const ps = 0.64; // people scale
  const frameNo = Math.floor(t * 8);

  const paint = scene.paint === undefined ? scene.war : scene.paint;
  const lv = m ? liveryFor(scene.seed, m, paint) : null;
  // The flight and the luggage don't change with the paint.
  const week = splitSeed(scene.seed).base;
  const pf = frame(XN, YP, 0); // plane frame: a from the nose (+x), b to the left side (+y)
  const prof = m ? bodyProfile(m) : null;
  const pz = m ? planeZ(m) : 1.1;
  const doors = m ? planeDoors(m) : null;
  const geo = m ? planeGeom(m) : null;
  const aw = geo ? geo.aw : 5;
  const LE = (b: number) => (geo ? geo.LE(b) : aw);

  /* ---- Ground ---- */
  s.box(0, y0, x1, y1, -1.4, 0, C.grass, C.earthL, C.earthR);
  view?.under?.(s);
  s.flat([[0, y0 + 0.5], [x1 - 0.5, y0 + 0.5], [x1 - 0.5, y1 - 0.5], [0, y1 - 0.5]], 0.01, ASPHALT);
  // Concrete stand under the plane, with expansion joints.
  const sx0 = road[1] + 0.3;
  s.flat([[sx0, y0 + 0.5], [x1 - 0.5, y0 + 0.5], [x1 - 0.5, y1 - 0.5], [sx0, y1 - 0.5]], 0.015, CONCRETE);
  for (let x = sx0 + 2.5; x < x1 - 0.6; x += 2.5) s.flat([[x, y0 + 0.5], [x + 0.05, y0 + 0.5], [x + 0.05, y1 - 0.5], [x, y1 - 0.5]], 0.02, JOINT);
  for (let y = y0 + 2.5; y < y1 - 0.6; y += 2.5) s.flat([[sx0, y], [x1 - 0.5, y], [x1 - 0.5, y + 0.05], [sx0, y + 0.05]], 0.02, JOINT);
  for (let i = 0; i < 260; i++) s.px(hash(`gx${i}`) * x1, y0 + 0.6 + hash(`gy${i}`) * (y1 - 1.2), 0.03, 1, 1, i % 3 ? JOINT : [150, 155, 160]);
  // Service road along the terminal, under the bridges.
  drawRoad(s, road, y0 + 0.5, y1 - 0.5);
  const party = m?.holiday ?? null;
  const place0 = { sx0, x1, y1, XN, YP, L };
  if (party) holidayGround(s, party, place0, t);
  // Lead-in line, stop marks and the red equipment restraint line.
  if (!party) {
  s.flat([[XN + 0.6, YP - 0.06], [x1 - 0.5, YP - 0.06], [x1 - 0.5, YP + 0.06], [XN + 0.6, YP + 0.06]], 0.03, PAINT_Y);
  for (const [dx, w] of [[0.6, 0.9], [1.6, 0.6], [2.6, 0.6]] as P2[]) s.flat([[XN + dx, YP - w], [XN + dx + 0.1, YP - w], [XN + dx + 0.1, YP + w], [XN + dx, YP + w]], 0.03, PAINT_Y);
  const era = { x0: road[1] + 0.5, x1: x1 - 0.8, y0: YP - span - 0.9, y1: YP + span + 0.9 };
  for (const [a, b, c, d] of [
    [era.x0, era.y0, era.x1, era.y0 + 0.06],
    [era.x0, era.y1 - 0.06, era.x1, era.y1],
    [era.x1 - 0.06, era.y0, era.x1, era.y1],
  ]) s.flat([[a, b], [c, b], [c, d], [a, d]], 0.03, PAINT_R);
  // Equipment waiting area along the right edge: vehicles park here between two planes.
  {
    const wx0 = road[1] + 0.6;
    const wx1 = x1 - 0.8;
    const wy0 = y0 + 0.6;
    const wy1 = y0 + WAIT_D - 0.2;
    for (const [a0, b0, a1, b1] of [[wx0, wy0, wx1, wy0 + 0.06], [wx0, wy1 - 0.06, wx1, wy1], [wx0, wy0, wx0 + 0.06, wy1], [wx1 - 0.06, wy0, wx1, wy1]]) s.flat([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], 0.03, PAINT_Y);
    for (let x = wx0 + 1.9; x < wx1 - 0.5; x += 1.9) s.flat([[x, wy0], [x + 0.05, wy0], [x + 0.05, wy0 + 0.5], [x, wy0 + 0.5]], 0.03, PAINT_Y);
  }
  }
  // Hatched zone where the bridge wheels drive.
  if (nb && m) {
    const d = planeDoors(m);
    const hx0 = XN + d.main[0].a - 2.2;
    const hx1 = XN + (nb >= 3 && d.upper[0] ? d.upper[0].a : nb >= 2 ? (d.main[1] ?? d.rear).a : d.main[0].a) + 1.2;
    const hy0 = YP + fw + 1.9;
    const hy1 = YP + fw + 4.6 + 1.9 * (nb - 1) + 0.9;
    for (const [a0, b0, a1, b1] of [[hx0, hy0, hx1, hy0 + 0.06], [hx0, hy1 - 0.06, hx1, hy1], [hx0, hy0, hx0 + 0.06, hy1], [hx1 - 0.06, hy0, hx1, hy1]]) s.flat([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], 0.03, PAINT_R);
    for (let x = hx0 + 0.3; x < hx1 - 0.6; x += 0.7) s.flat([[x, hy0 + 0.1], [x + 0.1, hy0 + 0.1], [x + 0.5, hy1 - 0.1], [x + 0.4, hy1 - 0.1]], 0.03, mix(PAINT_R, CONCRETE, 0.4));
  }
  // Walkway for passengers who walk to small planes.
  const walk: { door: number; path: P2[] }[] = [];
  if (m && !party && (tier <= 2 || mil)) {
    const yWalk = YP + span + 1.6;
    const t0a = m.wing.mount === "high" ? doors!.boarding.a : geo!.TE(fw + 0.4) + 0.35;
    const targets = mil ? (m.ramp ? [prof!.t0 + prof!.tailT * 0.65 + 1.2] : m.fighter || m.canopy ? [] : [doors!.boarding.a]) : tier === 0 ? [t0a] : tier === 1 ? [doors!.boarding.a] : m.engines.kind === "rear-jet" ? [doors!.main[0].a] : [doors!.main[0].a, doors!.rear.a];
    targets.forEach((a, i) => {
      const front = tier === 2 && i === 0;
      const yy = front ? YP + fw + 4.6 : yWalk;
      const stairFoot = mil && m.ramp ? YP + 0.4 : YP + fw + (tier === 0 ? 1.2 : Math.max(2.4, (doors!.main[0].sill) * 1.25 + 0.9));
      const path: P2[] = [[fx(yy) + 0.2, yy], [XN + a, yy], [XN + a, stairFoot]];
      walk.push({ door: yy, path });
      for (let j = 0; j < 2; j++) {
        const [ax, ay] = path[j];
        const [bx, by] = path[j + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const n = Math.floor(len / 0.5);
        for (let q = 0; q < n; q++) {
          const tt = (q + 0.5) / n;
          const cx = lerp(ax, bx, tt);
          const cy = lerp(ay, by, tt);
          const horiz = Math.abs(by - ay) < 0.01;
          const pts2: P2[] = horiz
            ? [[cx - 0.12, cy - 0.45], [cx + 0.12, cy - 0.45], [cx + 0.12, cy + 0.45], [cx - 0.12, cy + 0.45]]
            : [[cx - 0.45, cy - 0.12], [cx + 0.45, cy - 0.12], [cx + 0.45, cy + 0.12], [cx - 0.45, cy + 0.12]];
          s.flat(pts2, 0.035, PAINT_W);
        }
      }
    });
  }

  /* ---- Terminal: a slice of the round satellite ---- */
  const arc: P2[] = [];
  for (let i = 0; i <= 18; i++) {
    const y = y0 + ((y1 - y0) * i) / 18;
    arc.push([fx(y), y]);
  }
  const foot = (dx: number): P2[] => [...arc.map(([x, y]) => [x + dx, y] as P2), [0, y1], [0, y0]];
  const GLASS_Z1 = 5.0;
  s.prism(foot(0), 0, GLASS_Z0, C.term, C.termL, C.termR);
  s.prism(foot(0), GLASS_Z0, GLASS_Z1, C.glass, C.glassL, C.glassR);
  // Reflections on the glass.
  for (let y = y0 + 1; y < y1; y += 3.2) {
    const a = fx(y) + 0.01;
    s.poly([[a, y, GLASS_Z0 + 0.2], [fx(y + 0.5) + 0.01, y + 0.5, GLASS_Z0 + 0.2], [fx(y + 1.6) + 0.01, y + 1.6, GLASS_Z1 - 0.2], [fx(y + 1.1) + 0.01, y + 1.1, GLASS_Z1 - 0.2]], mix(C.glassR, [255, 255, 255], 0.18));
  }
  // Passengers in the departure lounge, seen through the glass.
  const pax = tier < 0 ? 3 : [4, 10, 16, 24, 34, 46][tier];
  for (let i = 0; i < pax; i++) {
    const walking = hash(`pw${i}`) < 0.3;
    let y = y0 + 1 + hash(`py${i}`) * (y1 - y0 - 2);
    if (walking) y = y0 + 1 + ((((hash(`py${i}`) * (y1 - y0 - 2) + t * (i % 2 ? 0.6 : -0.6)) % (y1 - y0 - 2)) + (y1 - y0 - 2)) % (y1 - y0 - 2));
    const shirt = uniform ? mix(uniform, [30, 30, 26], hash(`pc${i}`) * 0.3) : mix([60, 80, 140], [230, 120, 80], hash(`pc${i}`));
    drawPerson(s, fx(y) + 0.03, y, GLASS_Z0 + 0.05, shirt, walking ? frameNo + i : 0, ps * 1.1);
    if (hash(`pb${i}`) < 0.3) s.px(fx(y + 0.25) + 0.03, y + 0.25, GLASS_Z0 + 0.25, Math.max(1, g), Math.max(2, g * 2), [60, 60, 70]);
  }
  // Mullions and the lounge floor edge.
  for (let y = y0 + 0.8; y < y1; y += 1.6) s.poly([[fx(y) + 0.02, y, GLASS_Z0], [fx(y + 0.08) + 0.02, y + 0.08, GLASS_Z0], [fx(y + 0.08) + 0.02, y + 0.08, GLASS_Z1], [fx(y) + 0.02, y, GLASS_Z1]], [214, 220, 228]);
  for (let i = 0; i < arc.length - 1; i++) {
    const [ax, ay] = arc[i];
    const [bx, by] = arc[i + 1];
    s.poly([[ax + 0.03, ay, GLASS_Z0 - 0.1], [bx + 0.03, by, GLASS_Z0 - 0.1], [bx + 0.03, by, GLASS_Z0 + 0.05], [ax + 0.03, ay, GLASS_Z0 + 0.05]], [196, 200, 208]);
  }
  s.prism(foot(0), GLASS_Z1, TERM_TOP, C.term, C.termL, C.termR);
  s.prism(foot(0.35), TERM_TOP, TERM_TOP + 0.25, [214, 210, 200], [196, 190, 176], [170, 162, 146]);
  s.flat(foot(-1.2).slice(0, -2).concat([[1, y1 - 1], [1, y0 + 1]]), TERM_TOP + 0.27, C.termL);
  for (const [yy, w] of [[YP - 6, 2], [YP + 4, 1.6], [YP + 11, 2.2]] as P2[]) if (yy > y0 + 1 && yy + w < y1 - 1) s.cube(1.5, yy, 3.4, yy + w, TERM_TOP + 0.25, TERM_TOP + 1.1, [176, 180, 186]);
  if (scene.panel && view) {
    const width = 13;
    // Above the gate, but clear of the ends of the building, where the roof is narrow.
    const from = Math.min(YP + 8, y1 - (view.last ? 6 : 1));
    drawRoofPanel(s, { axis: "y", from, width, front: Math.min(fx(from), fx(from - width)) - 0.9, roof: TERM_TOP + 0.27, height: 3.7 }, scene.panel, t);
  }
  // Ground-floor doors: baggage hall openings and the walk-out doors.
  for (let y = y0 + 2; y < y1 - 2; y += 5.5) {
    const yy = y + 1.2;
    s.poly([[fx(yy) + 0.02, yy, 0.05], [fx(yy + 1.4) + 0.02, yy + 1.4, 0.05], [fx(yy + 1.4) + 0.02, yy + 1.4, 1.3], [fx(yy) + 0.02, yy, 1.3]], [96, 100, 108]);
    for (let z = 0.25; z < 1.3; z += 0.25) s.poly([[fx(yy) + 0.03, yy, z], [fx(yy + 1.4) + 0.03, yy + 1.4, z], [fx(yy + 1.4) + 0.03, yy + 1.4, z + 0.04], [fx(yy) + 0.03, yy, z + 0.04]], [120, 124, 132]);
  }
  for (const w of walk) {
    const yy = w.door;
    s.poly([[fx(yy - 0.6) + 0.03, yy - 0.6, 0.05], [fx(yy + 0.6) + 0.03, yy + 0.6, 0.05], [fx(yy + 0.6) + 0.03, yy + 0.6, 1.4], [fx(yy - 0.6) + 0.03, yy - 0.6, 1.4]], [40, 60, 90]);
    s.poly([[fx(yy - 0.03) + 0.04, yy - 0.03, 0.05], [fx(yy + 0.03) + 0.04, yy + 0.03, 0.05], [fx(yy + 0.03) + 0.04, yy + 0.03, 1.4], [fx(yy - 0.03) + 0.04, yy - 0.03, 1.4]], [200, 206, 214]);
  }
  // Gate sign, departure screen and the docking guidance display above the nose.
  const code = scene.code ?? "--";
  // Signs follow the curved facade: the panel is bent along the arc, and the
  // text's vertical offset per column comes from the arc's projection.
  const sign = (yc: number, z: number, text: string, bg: RGB, fg: RGB, gg: number) => {
    const ts = textSize(text, gg);
    const half = ((ts.w + gg * 4) * zoom) / 2 / k;
    const hz = ((ts.h + gg * 4) * zoom) / 2 / k;
    const n = 12;
    const top: [number, number, number][] = [];
    const bot: [number, number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const y = yc - half + (2 * half * i) / n;
      top.push([fx(y) + 0.05, y, z + hz]);
      bot.push([fx(y) + 0.05, y, z - hz]);
    }
    s.poly([...bot, ...top.reverse()], bg);
    const [u, v] = s.p(fx(yc) + 0.05, yc, z);
    // Screen offset (dx → dy) of the facade at height z around the sign centre.
    const samples: P2[] = [];
    for (let i = -24; i <= 24; i++) {
      const y = yc - (half + 0.5) * (i / 24);
      const [su, sv] = s.p(fx(y) + 0.05, y, z);
      samples.push([su - u, sv - v]);
    }
    samples.sort((a, b) => a[0] - b[0]);
    const curve = (dx: number) => {
      if (dx <= samples[0][0]) return samples[0][1];
      for (let i = 1; i < samples.length; i++)
        if (dx <= samples[i][0]) {
          const [x0, y0] = samples[i - 1];
          const [x1, y1] = samples[i];
          return y0 + ((y1 - y0) * (dx - x0)) / (x1 - x0 || 1);
        }
      return samples[samples.length - 1][1];
    };
    drawText(ctx, text, u, v, fg, gg, -0.5, curve, zoom);
  };
  const halfW = (text: string, gg: number) => ((textSize(text, gg).w + gg * 4) * zoom) / 2 / k;
  const zSign = (GLASS_Z1 + TERM_TOP) / 2;
  const flightOn = !!m && scene.anim?.phase !== "park" && !scene.anim?.away;
  const vdgs = closed ? "CLOSED" : party && flightOn ? (party === "winter" ? "GIFTS" : "LAGOON") : m && flightOn && m.military ? m.id.slice(2).toUpperCase().slice(0, 7) : m && flightOn ? m.id.replace("plus", "+").toUpperCase().slice(0, 7) : "WAIT";
  const gateText = war ? `STAND ${code}` : `GATE ${code}`;
  // On a narrow stand the signs move to the right, so they stay on the facade.
  const shift = Math.max(0, YP + halfW(vdgs, g) + 2 * halfW(gateText, g + 1) + 0.8 - (y1 - 0.5));
  sign(YP - shift, zSign + 0.05, vdgs, [20, 22, 26], closed ? [236, 70, 60] : [250, 210, 70], g);
  const gateY = YP - shift + halfW(vdgs, g) + halfW(gateText, g + 1) + 0.8;
  sign(gateY, zSign, gateText, [248, 206, 52], [28, 28, 30], g + 1);
  if (m && lv && flightOn) {
    // Departure screen hanging inside the lounge, under the gate sign.
    const dest = party ? (party === "winter" ? "LAPLAND" : "BORA BORA") : DESTS[tier][Math.floor(hash(`${week}d`) * DESTS[tier].length)];
    const fl = war
      ? `${war.branch.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 12)} SORTIE`
      : `${lv.airline.short.slice(0, 2)}${100 + Math.floor(hash(`${week}f`) * 899)} ${dest}`;
    const text = gateY + halfW(fl, g) < y1 - 1 ? fl : fl.split(" ")[0];
    const zScr = GLASS_Z1 - 0.2 - ((textSize(text, g).h + 4 * g) * zoom) / 2 / k;
    sign(gateY, zScr, text, [24, 26, 32], [250, 190, 60], g);
    // This week's plane is still at the gate: boarding until Sunday night.
    if (scene.status === "building") {
      // On its own screen, next to the flight screen (towards the stand).
      const st = war ? "SCRAMBLE" : party ? "HOLIDAYS" : "BOARDING";
      const by = gateY - halfW(text, g) - halfW(st, g) - 0.35;
      if (by - halfW(st, g) > y0 + 0.8) sign(by, zScr, st, [24, 26, 32], war ? [240, 200, 90] : [120, 230, 160], g);
    }
  }

  /* ---- War mode: flag, radar and sandbags around the stand ---- */
  if (war) {
    // Flag pole on the roof with the country's colours, and a turning radar.
    const fpx = 2.2;
    const fpy = y0 + 2.2;
    s.cube(fpx - 0.06, fpy - 0.06, fpx + 0.06, fpy + 0.06, TERM_TOP + 0.25, TERM_TOP + 2.75, [200, 200, 196]);
    // The wind blows to the back: the first colour is at the pole, on the left, and the flag stands against the sky.
    const [flagW, flagH, cols] = [2.1, 1.35, 18];
    const on = (q: number, down: number): [number, number, number] => [fpx, fpy - 0.06 - q * flagW, TERM_TOP + 2.65 - down * flagH + Math.sin(t * 3 - q * 5) * 0.13 * q];
    for (let i = 0; i < cols; i++) {
      const [q0, q1] = [i / cols, (i + 1) / cols];
      const lit = 1 - 0.12 * (0.5 + 0.5 * Math.sin(t * 3 - q0 * 5 + 1));
      const piece = (c: string, d0: number, d1: number) => s.poly([on(q0, d0), on(q1, d0), on(q1, d1), on(q0, d1)], shade(hexRgb(c), lit));
      if (war.stripes === "h") war.colors.forEach((c, j) => piece(c, j / 3, (j + 1) / 3));
      else piece(war.colors[Math.floor((i * 3) / cols)], 0, 1);
    }
    const rx = 2.4;
    const ry = y1 - 3.2;
    s.cube(rx - 0.15, ry - 0.15, rx + 0.15, ry + 0.15, TERM_TOP + 0.25, TERM_TOP + 1.6, [120, 124, 110]);
    const ra = t * 1.6;
    const [cx, cy] = [Math.cos(ra), Math.sin(ra)];
    const dish: [number, number, number][] = [
      [rx - cy * 1.1 - cx * 0.1, ry + cx * 1.1 - cy * 0.1, TERM_TOP + 1.7],
      [rx + cy * 1.1 - cx * 0.1, ry - cx * 1.1 - cy * 0.1, TERM_TOP + 1.7],
      [rx + cy * 1.1 + cx * 0.15, ry - cx * 1.1 + cy * 0.15, TERM_TOP + 2.2],
      [rx - cy * 1.1 + cx * 0.15, ry + cx * 1.1 + cy * 0.15, TERM_TOP + 2.2],
    ];
    s.poly(dish, [196, 198, 186]);
  }

  /* ---- Objects: behind the plane, the plane, in front of it ---- */
  /** gse: vehicles (they move in the animations), person, cone, road (baggage train), fixed. */
  type Kind = "gse" | "tug" | "person" | "cone" | "road" | "fixed";
  type Obj = { d: number; x: number; y: number; kind: Kind; draw: () => void; over?: PlanePart[]; box?: [number, number, number, number]; item?: Item };
  const back: Obj[] = [];
  const front: Obj[] = [];
  let tag: Kind = "gse";
  const add = (list: Obj[], x: number, y: number, draw: () => void) => list.push({ d: x + y, x, y, kind: tag, draw });
  const P = (a: number, b: number) => pf.at(a, b);
  /**
   * Put a piece of equipment around the plane, in front of or behind it.
   * The box (a0..a1 along the plane, b0..b1 across, up to h) is sampled and
   * each point is tested along the view ray against the real plane shape:
   * hidden by a wing, tail or engine means "draw before the plane", hiding
   * the plane means "draw after it".
   */
  const place = (a0: number, a1: number, b0: number, b1: number, h: number, x: number, y: number, draw: () => void) => {
    if (!m || !geo) return add(front, x, y, draw);
    const side = sideOf(m, a0, a1, b0, b1, h);
    if (side.front && side.over.length) {
      // Screen box of the object, to limit the overlay work to it.
      const xs: number[] = [];
      const ys: number[] = [];
      for (const a of [a0 - 0.6, a1 + 0.6]) for (const b of [b0 - 0.6, b1 + 0.6]) for (const z of [0, h + 0.6]) {
        const [sx, sy] = s.p(...P(a, b), z);
        xs.push(sx);
        ys.push(sy);
      }
      const bx = Math.max(0, Math.floor(Math.min(...xs)));
      const by = Math.max(0, Math.floor(Math.min(...ys)));
      front.push({ d: x + y, x, y, kind: tag, draw, over: side.over, box: [bx, by, Math.ceil(Math.max(...xs)) - bx, Math.ceil(Math.max(...ys)) - by] });
    } else if (side.front) add(front, x, y, draw);
    else add(back, x, y, draw);
  };
  // Jet bridges: a fixed glass corridor from the terminal to a rotunda, then a
  // telescopic tunnel on a wheeled drive column that swings to the door.
  const bridges = bridgesOf(m, tier);
  if (m && party) {
    // Snow and gifts, or a beach: still pictures, drawn once for each side of the plane.
    const key = `${party}|${GATE_W}|${GATE_H}|${k.toFixed(4)}|${ox.toFixed(2)}|${oy.toFixed(2)}|${s.rot.toFixed(3)}|${x1}`;
    let layers = propCache.get(key);
    const middle = XN + L / 2 + YP;
    if (!layers) {
      if (propCache.size >= 8) propCache.delete(propCache.keys().next().value!);
      const props = holidayProps(party, place0).map((o) => ({ ...o, d: o.x + o.y + (o.bias ?? 0) })).sort((a, b) => a.d - b.d);
      layers = [true, false].map((behind) => {
        const cv = document.createElement("canvas");
        cv.width = GATE_W;
        cv.height = GATE_H;
        const l = s.like(cv.getContext("2d")!);
        props.filter((o) => o.d < middle === behind).forEach((o) => o.draw(l));
        return cv;
      });
      propCache.set(key, layers);
    }
    const [far, close] = layers;
    const put = (list: Obj[], d: number, draw: () => void) => list.push({ d, x: XN, y: YP, kind: "fixed", draw });
    put(back, -900, () => ctx.drawImage(far, 0, 0));
    put(front, -900, () => ctx.drawImage(close, 0, 0));
    if (party === "winter") {
      put(back, -800, () => holidayLights(s, place0, t));
      put(front, -800, () => treeLights(s, place0, t));
      put(front, 900, () => snowfall(s, place0, t));
    }
    for (const p of holidayPeople(party, place0)) put(p.x + p.y < middle ? back : front, p.x + p.y, () => p.draw(s, t));
  }
  if (m && doors && prof && !party) {
    const { fwd: fwdHold, aft: aftHold } = doors.cargo;
    // The vehicles, at their places around the plane.
    for (const it of equipment(m, tier, week)) {
      const p = placeOf(it);
      const draw = () => it.draw(s, p, 1, t);
      const kind = it.unit.id === "tug" ? "tug" : "gse";
      tag = kind;
      if (it.side === "back") add(back, p.x, p.y, draw);
      else if (it.side === "front") add(front, p.x, p.y, draw);
      else place(...it.side, p.x, p.y, draw);
      const list = back[back.length - 1]?.draw === draw ? back : front;
      list[list.length - 1].item = it;
    }
    if (mil && m.ramp) {
      // Rear ramp lowered under the upswept tail (up while the vehicles drive).
      tag = "cone";
      const ra0 = prof.t0 + prof.tailT * 0.1;
      const rl = Math.max(1.6, prof.tailT * 0.55);
      const rw = fw * 0.7;
      const [rx, ry] = P(ra0 + rl, 0);
      place(ra0, ra0 + rl + 0.3, -rw, rw, pz + 0.2, rx, ry, () => {
        box3(s, pf.rect(ra0, ra0 + rl, -rw, rw), [pz + 0.02, 0.02, 0.02, pz + 0.02], [pz + 0.12, 0.1, 0.1, pz + 0.12], [118, 124, 100]);
        for (let q = 1; q < 6; q++) {
          const aq = ra0 + (rl * q) / 6;
          const zq = pz * (1 - q / 6) + 0.11;
          pr(s, pf.rect(aq - 0.03, aq + 0.03, -rw + 0.1, rw - 0.1), zq, zq + 0.03, [90, 94, 78]);
        }
      });
    }
    // Cones at the wingtips, the nose and the tail once the plane is big enough.
    tag = "cone";
    if (tier >= 2) {
      for (const sg of [-1, 1]) {
        const ca = LE(span) + m.wing.chord * 0.3;
        const [x, y] = P(ca, sg * (span + 0.5));
        if (sg > 0) place(ca - 0.2, ca + 0.2, span + 0.3, span + 0.7, 0.5, x, y, () => cone(s, x, y));
        else add(back, x, y, () => cone(s, x, y));
      }
      const [tx, ty] = P(L + 0.5, 0);
      add(front, tx, ty, () => cone(s, tx, ty));
    }
    // Ground crew in vests.
    tag = "person";
    const crew: P2[] = [[-1.2, fw + 1.4], [aftHold - 0.6, -fw - 2], [L * 0.5, fw + 2.5]];
    if (tier >= 3) crew.push([fwdHold + 1, -fw - 1.8], [L * 0.75, fw + 1.5]);
    crew.slice(0, tier + 2).forEach(([a, b], i) => {
      const [x, y] = P(a, b);
      if (b > 0) place(a - 0.2, a + 0.2, b - 0.2, b + 0.2, 1.2, x, y, () => drawPerson(s, x, y, 0, VEST[i % 2], 0, ps));
      else add(back, x, y, () => drawPerson(s, x, y, 0, VEST[i % 2], 0, ps));
    });
    // Passengers walking to the stairs (small planes).
    for (const w of walk) {
      const segs = w.path;
      const lens = [Math.hypot(segs[1][0] - segs[0][0], segs[1][1] - segs[0][1]), Math.hypot(segs[2][0] - segs[1][0], segs[2][1] - segs[1][1])];
      const total = lens[0] + lens[1];
      const n = tier === 0 ? 2 : 5;
      for (let i = 0; i < n; i++) {
        const p = ((i / n + t * 0.035 + hash(`${w.door}`)) % 1) * total;
        const [ax, ay, bx, by, q] = p < lens[0] ? [...segs[0], ...segs[1], p / lens[0]] : [...segs[1], ...segs[2], (p - lens[0]) / lens[1]];
        const x = lerp(ax, bx, q);
        const y = lerp(ay, by, q);
        const shirt = uniform ? mix(uniform, [30, 30, 26], hash(`wp${i}${w.door}`) * 0.3) : mix([70, 90, 160], [220, 110, 70], hash(`wp${i}${w.door}`));
        const pa = x - XN;
        const pb = y - YP;
        place(Math.round(pa * 2) / 2 - 0.25, Math.round(pa * 2) / 2 + 0.25, Math.round(pb * 2) / 2 - 0.25, Math.round(pb * 2) / 2 + 0.25, 1.2, x, y, () => {
          drawPerson(s, x, y, 0.04, shirt, frameNo + i, ps);
          if (i % 2 === 0) s.px(x + 0.2, y + 0.2, 0.25, Math.max(1, g), Math.max(2, g * 2), [50, 50, 60]);
        });
      }
    }
  }

  tag = "road";
  // Baggage train driving along the service road (regional and up).
  if (tier >= 2 || tier < 0) {
    const span2 = y1 - y0 + 8;
    const lane = road[0] + 0.3;
    const head = y0 - 2 + ((((t * 1.3) % span2) + span2) % span2);
    const cars = tier >= 4 ? 3 : 2;
    const items: { y: number; kind: number }[] = [{ y: head, kind: 0 }];
    for (let i = 0; i < cars; i++) items.push({ y: head - 1.95 - i * (tier >= 4 ? 2.1 : 1.9), kind: i + 1 });
    // In the film the road goes on past the stand: the same train again, before and after.
    const film = !!view?.under;
    for (const it of film ? [-1, 0, 1].flatMap((n) => items.map((q) => ({ ...q, y: q.y + n * span2 }))) : items) {
      if (!film && (it.y < y0 + 0.6 || it.y > y1 - 2.2)) continue;
      add(back, lane, it.y + 1, () => {
        if (it.kind === 0) tractor(s, lane, it.y + 1.45, -Math.PI / 2, GSE_W);
        else if (tier >= 4) dolly(s, lane, it.y + 1.7, -Math.PI / 2, `road${it.kind}`);
        else cart(s, lane, it.y + 1.5, -Math.PI / 2, `road${it.kind}`, true);
      });
    }
  }

  // Closed or empty gate.
  tag = "fixed";
  if (!m) {
    for (const dy of [-2.4, 0, 2.4]) add(back, XN + 1.2, YP + dy, () => cone(s, XN + 1.2, YP + dy));
    if (!closed) add(front, XN + 3, YP + 2.4, () => drawPerson(s, XN + 3, YP + 2.4, 0, VEST[0], 0, ps));
  }

  if (war) {
    // Sandbag walls along the front and right edges of the stand.
    const bag = (x: number, y: number, along: "x" | "y") => {
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < 5; i++) {
          const o = i * 0.42 + (row ? 0.21 : 0);
          const [bx0, by0] = along === "x" ? [x + o, y] : [x, y + o];
          const pts: P2[] = along === "x" ? [[bx0, by0 - 0.2], [bx0 + 0.4, by0 - 0.2], [bx0 + 0.4, by0 + 0.2], [bx0, by0 + 0.2]] : [[bx0 - 0.2, by0], [bx0 + 0.2, by0], [bx0 + 0.2, by0 + 0.4], [bx0 - 0.2, by0 + 0.4]];
          pr(s, pts, row * 0.22, row * 0.22 + 0.22, (i + row) % 2 ? [176, 160, 118] : [162, 146, 106]);
        }
    };
    tag = "fixed";
    for (let x = road[1] + 1.2; x < x1 - 2.6; x += 3.4) {
      const xx = x;
      if (Math.abs(xx + 1 - (XN + L * 0.5)) < 1.6) continue;
      front.push({ d: xx + y1, x: xx, y: y1 - 0.6, kind: "fixed", draw: () => bag(xx, y1 - 0.6, "x") });
    }
    for (let y = y0 + WAIT_D + 0.6; y < y1 - 2.4; y += 3.2) {
      const yy = y;
      if (Math.abs(yy + 1 - YP) < 2) continue;
      front.push({ d: x1 + yy, x: x1 - 0.5, y: yy, kind: "fixed", draw: () => bag(x1 - 0.5, yy, "y") });
    }
  }

  /* ---- Animations: the plane, and where each vehicle is now ---- */
  const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  let pn: P2 = [XN, YP];
  const planeOn = !!(m && lv) && anim?.phase !== "park" && !anim?.away;
  if (anim?.taxi && anim.t < 0) {
    const e = 1 + Math.max(-1, anim.t / anim.taxi);
    pn = [XN + 34 * (1 - e) * (1 - e), YP];
  }
  /** Moving things stay inside the diorama: clip to the tile and the air above it. */
  const clipTile = (fn: () => void) => {
    const H = 14;
    const poly = [s.p(0, y1, 0), s.p(x1, y1, 0), s.p(x1, y0, 0), s.p(x1, y0, H), s.p(0, y0, H), s.p(0, y1, H)];
    ctx.save();
    ctx.beginPath();
    poly.forEach(([u, v], i) => (i ? ctx.lineTo(u, v) : ctx.moveTo(u, v)));
    ctx.closePath();
    ctx.clip();
    try {
      fn();
    } finally {
      ctx.restore();
    }
  };
  /** Drawn after the jet bridges: vehicles that pass on the viewer's side of them. */
  const last: Obj[] = [];
  if (anim) {
    const film = !!view?.under;
    const { phase, t: at } = anim;
    const traffic = m && at < 1e5 ? trafficOf(scene, phase) : null;
    const home = m ? standOf(m, tier, !!war).home : null;
    const done = !!traffic && (phase === "serve" ? at >= traffic.time : phase === "clear" && at <= 0);
    const all = [...back.map((o) => ({ ...o, behind: true })), ...front.map((o) => ({ ...o, behind: false }))];
    back.length = front.length = 0;
    const reach = bridges.length ? { x: Math.max(...bridges.map((b) => XN + b.door.a)) + 1.6, y: Math.max(...bridges.map((b) => b.yr)) + 0.8 } : null;
    const put = (o: Obj & { behind: boolean }) => (planeOn && !o.behind ? front : back).push(o);
    for (const o of all) {
      if (o.kind === "road") {
        // The road belongs to the vehicles of this stand while they come and go.
        if (phase === "park" && (!traffic || at >= traffic.time)) put(o);
      } else if (o.kind === "fixed") put(o);
      else if (o.kind === "person" || o.kind === "cone") {
        // The crew steps back and the cones are taken away while vehicles drive.
        if (done) put(o);
      } else if (m && home && o.item) {
        const { unit, car } = o.item;
        if (unit.id === "tug" && anim.tug === false) continue;
        const move = traffic?.moves.find((q) => q.unit.id === unit.id);
        let pose: Pose;
        let up = 0;
        if (phase === "park") {
          const slot = home.get(unit.id);
          if (!slot) continue; // trains stay away until there is a plane
          pose = move ? moveAt(move, at).pose : slot;
          if (traffic && !move && at < traffic.time) continue;
        } else {
          if (!move) {
            if (done) put(o);
            continue;
          }
          const now = moveAt(move, at);
          const arrived = phase === "serve" ? at - move.start - move.time : -at;
          if (phase === "serve" ? now.state === "after" : now.state === "before") {
            // At its place: loaders, belts and stairs go up when it has come, and down before it leaves.
            up = phase === "serve" ? ease(clamp01(arrived / LIFT)) : 1 - ease(clamp01(at / LIFT));
            const it = o.item;
            const rest = placeOf(it);
            put({ ...o, draw: () => it.draw(s, rest, up, t) });
            continue;
          }
          pose = car === undefined ? now.pose : now.cars[car];
        }
        const len = car === undefined ? unit.len : 1.7;
        const c = Math.cos(pose.ang);
        const q = Math.sin(pose.ang);
        const [mx, my] = [pose.x + (c * len) / 2, pose.y + (q * len) / 2];
        // Off the stand: gone (in the film the road goes on).
        if (!film && (mx < 0 || mx > x1 || my < y0 || my > y1 + len)) continue;
        const it = o.item;
        const moved: Obj = {
          d: mx + my,
          x: mx,
          y: my,
          kind: o.kind,
          draw: () => {
            it.draw(s, pose, 0, t);
            if (unit.hand) drawPerson(s, pose.x + c * (len + 0.35), pose.y + q * (len + 0.35), 0, VEST[0], move && moveAt(move, at).state === "driving" ? frameNo : 0, ps);
          },
        };
        const show = film ? moved : { ...moved, draw: () => clipTile(moved.draw) };
        // In front of the jet bridges, seen from the viewer?
        const ex = (Math.abs(c) * len + Math.abs(q) * unit.w) / 2;
        const ey = (Math.abs(q) * len + Math.abs(c) * unit.w) / 2;
        const over = reach && (mx - ex > reach.x || my - ey > reach.y);
        if (!planeOn) {
          (over ? last : back).push(show);
          continue;
        }
        if (anim.taxi && at < 0) {
          back.push(show);
          continue;
        }
        const side = sideAt(m, [mx - XN, my - YP, pose.ang], len, unit.w, unit.h);
        if (!side.front) back.push(show);
        else {
          const pts = [-1, 1].flatMap((e) => [-1, 1].flatMap((f2) => [0, unit.h + 0.6].map((z) => s.p(mx + e * (ex + 0.5), my + f2 * (ey + 0.5), z))));
          const bx = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
          const by = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
          const box: Obj["box"] = [bx, by, Math.ceil(Math.max(...pts.map((p) => p[0]))) - bx, Math.ceil(Math.max(...pts.map((p) => p[1]))) - by];
          (over ? last : front).push({ ...show, over: side.over.length ? side.over : undefined, box });
        }
      }
    }
  }
  const extra = view?.extra;
  if (extra) back.push({ d: extra.x + extra.y, x: extra.x, y: extra.y, kind: "gse", draw: () => (view?.under ? extra.draw(s) : clipTile(() => extra.draw(s))) });
  // No plane on the stand: one painter's list for everything.
  if (!planeOn) back.push(...front.splice(0));
  back.sort((a, b) => a.d - b.d).forEach((o) => o.draw());

  const planeKey = m ? `${m.id}|${scene.seed}|${GATE_W}|${k.toFixed(4)}|${ox.toFixed(2)}|${oy.toFixed(2)}|${s.rot.toFixed(3)}|${paint?.branch ?? ""}` : "";
  if (planeOn && m && lv && pn[0] > XN) {
    if (pn[0] < x1 + 1)
      clipTile(() => {
        drawPlaneShadow(s, pn[0], pn[1], 0, m, 0.7);
        withOutline(s, planeBox(pn[0], pn[1], m), (l) => drawPlane(l, pn[0], pn[1], 0, m, { livery: lv, noText: true }));
      });
  } else if (planeOn && m && lv) {
    drawPlaneShadow(s, XN, YP, 0, m, 0.7);
    // The outlined plane is the costly part and never moves: draw it once, then reuse it.
    let hit = planeCache.get(planeKey);
    if (!hit) {
      if (planeCache.size >= 12) planeCache.delete(planeCache.keys().next().value!);
      const before = textQueueLength();
      const pcv = document.createElement("canvas");
      pcv.width = GATE_W;
      pcv.height = GATE_H;
      withOutline(s.like(pcv.getContext("2d")!), planeBox(XN, YP, m), (l) => drawPlane(l, XN, YP, 0, m, { livery: lv }));
      hit = { canvas: pcv, texts: textQueueSlice(before) };
      planeCache.set(planeKey, hit);
    } else queueTexts(hit.texts);
    ctx.drawImage(hit.canvas, 0, 0);
  }

  /** Put the given plane parts back on top of an object, only where the object is. */
  const overlay = (o: Obj) => {
    if (!m || !lv || !o.over) return;
    const pkey = `${planeKey}|${o.over.sort().join(",")}`;
    let layer = partCache.get(pkey);
    if (!layer) {
      if (partCache.size > 24) partCache.clear();
      layer = document.createElement("canvas");
      layer.width = GATE_W;
      layer.height = GATE_H;
      const only = new Set(o.over);
      withOutline(s.like(layer.getContext("2d")!), planeBox(XN, YP, m), (l) => drawPlane(l, XN, YP, 0, m, { livery: lv, only }));
      partCache.set(pkey, layer);
    }
    maskCanvas ??= document.createElement("canvas");
    if (maskCanvas.width !== GATE_W || maskCanvas.height !== GATE_H) {
      maskCanvas.width = GATE_W;
      maskCanvas.height = GATE_H;
    }
    const [bx, by, bw, bh] = o.box ?? [0, 0, GATE_W, GATE_H];
    if (bw <= 0 || bh <= 0) return;
    const mc = maskCanvas.getContext("2d")!;
    mc.globalCompositeOperation = "source-over";
    mc.clearRect(bx, by, bw, bh);
    mc.save();
    mc.beginPath();
    mc.rect(bx, by, bw, bh);
    mc.clip();
    const main = s;
    s = main.like(mc);
    try {
      o.draw();
    } finally {
      s = main;
    }
    mc.globalCompositeOperation = "source-in";
    mc.drawImage(layer, bx, by, bw, bh, bx, by, bw, bh);
    mc.restore();
    ctx.drawImage(maskCanvas, bx, by, bw, bh, bx, by, bw, bh);
  };
  front.sort((a, b) => a.d - b.d).forEach((o) => {
    o.draw();
    overlay(o);
  });

  /* ---- Jet bridges: fixed corridor, rotunda, drive column, tunnel, cab, canopy ---- */
  // An empty stand keeps them pulled back.
  const dock = !anim ? 1 : anim.phase === "park" ? 0 : (anim.dock ?? 1);
  if (m && prof) {
    for (const b of bridges) {
      const { xr, yr } = b;
      const fl = b.floor;
      const { wAt, cabY0, cabY1, cx, cy } = cabOf(b, m, lay, dock);
      // Fixed corridor on columns, glass on the side facing the viewer, people walking inside.
      const x0 = fx(yr) - 0.2;
      for (const x of columnsOf(x0, xr, road)) pr(s, [[x - 0.22, yr - 0.22], [x + 0.22, yr - 0.22], [x + 0.22, yr + 0.22], [x - 0.22, yr + 0.22]], 0, fl - 0.15, [150, 156, 166]);
      pr(s, [[x0, yr - 0.6], [xr, yr - 0.6], [xr, yr + 0.6], [x0, yr + 0.6]], fl - 0.15, fl + 1.35, BRIDGE);
      s.poly([[x0 + 0.3, yr + 0.61, fl + 0.3], [xr - 0.6, yr + 0.61, fl + 0.3], [xr - 0.6, yr + 0.61, fl + 1.1], [x0 + 0.3, yr + 0.61, fl + 1.1]], BRIDGE_GLASS);
      for (let i = 0; i < 5; i++) {
        const q = (((hash(`fl${yr}${i}`) + t * 0.05 * (i % 2 ? 1 : -1)) % 1) + 1) % 1;
        drawPerson(s, lerp(x0 + 0.6, xr - 0.9, q), yr + 0.62, fl + 0.32, i % 2 ? [60, 80, 140] : [200, 110, 80], frameNo + i, ps * 0.9);
      }
      for (let x = x0 + 1.2; x < xr - 0.6; x += 1.2) s.poly([[x, yr + 0.62, fl + 0.3], [x + 0.06, yr + 0.62, fl + 0.3], [x + 0.06, yr + 0.62, fl + 1.1], [x, yr + 0.62, fl + 1.1]], [206, 212, 220]);
      // Rotunda on its column.
      pr(s, [[xr - 0.3, yr - 0.3], [xr + 0.3, yr - 0.3], [xr + 0.3, yr + 0.3], [xr - 0.3, yr + 0.3]], 0, fl - 0.25, [150, 156, 166]);
      s.prism(Array.from({ length: 12 }, (_, i) => [xr + Math.cos((i / 12) * Math.PI * 2) * 0.9, yr + Math.sin((i / 12) * Math.PI * 2) * 0.9] as P2), fl - 0.25, fl + 1.5, shade(BRIDGE, 1.02), shade(BRIDGE, 0.86), shade(BRIDGE, 0.7));
      const ang = Math.atan2(cy - yr, cx - xr);
      const dist = Math.hypot(cx - xr, cy - yr);
      const tf = frame(xr, yr, ang);
      const cf = b.door.sill;
      const zAt = (d: number) => lerp(fl, cf, d / dist);
      // Drive column and wheel bogie, under the outer tunnel.
      const dA = Math.max(0.9, dist - 1.6);
      const [dx, dy] = tf.at(dA, 0);
      const bog = frame(dx, dy, ang);
      pr(s, bog.rect(-0.45, 0.45, -0.8, 0.8), 0.05, 0.4, [70, 74, 82]);
      for (const sg of [-1, 1]) wheels(s, frame(...bog.at(0, sg * 0.6), ang), [-0.22, 0.22], 0.16, 0.19);
      for (const sg of [-1, 1]) pr(s, bog.rect(-0.11, 0.11, sg * 0.45 - 0.11, sg * 0.45 + 0.11), 0.4, zAt(dA) - 0.25, [150, 156, 166]);
      pr(s, bog.rect(-0.13, 0.13, -0.6, 0.6), zAt(dA) - 0.45, zAt(dA) - 0.25, [130, 136, 146]);
      // Telescopic tunnel: two sections, the outer one a bit bigger.
      const sec = (d0: number, d1: number, hw: number, h: number, dz: number) => {
        box3(s, tf.rect(d0, d1, -hw, hw), [zAt(d0) - dz, zAt(d1) - dz, zAt(d1) - dz, zAt(d0) - dz], [zAt(d0) + h, zAt(d1) + h, zAt(d1) + h, zAt(d0) + h], BRIDGE);
        for (const sg of [-1, 1]) {
          if (!sideVisible(ang, sg)) continue;
          const e0 = tf.at(d0 + 0.12, sg * (hw + 0.01));
          const e1 = tf.at(d1 - 0.12, sg * (hw + 0.01));
          s.poly([[e0[0], e0[1], zAt(d0) + h * 0.4], [e1[0], e1[1], zAt(d1) + h * 0.4], [e1[0], e1[1], zAt(d1) + h * 0.78], [e0[0], e0[1], zAt(d0) + h * 0.78]], BRIDGE_GLASS);
        }
      };
      sec(0.75, dist * 0.6, 0.55, 1.3, 0.1);
      sec(dist * 0.52, dist - 0.6, 0.66, 1.45, 0.2);
      // Cab against the door, its canopy closed on the fuselage.
      pr(s, [[cx - 0.9, cabY0], [cx + 0.9, cabY0], [cx + 0.9, cabY1], [cx - 0.9, cabY1]], cf - 0.25, cf + 1.5, [204, 208, 214]);
      s.poly([[cx + 0.91, cabY0 + 0.15, cf + 0.6], [cx + 0.91, cabY1 - 0.15, cf + 0.6], [cx + 0.91, cabY1 - 0.15, cf + 1.25], [cx + 0.91, cabY0 + 0.15, cf + 1.25]], BRIDGE_GLASS);
      s.poly([[cx - 0.7, cabY1 + 0.01, cf + 0.15], [cx + 0.7, cabY1 + 0.01, cf + 0.15], [cx + 0.7, cabY1 + 0.01, cf + 0.45], [cx - 0.7, cabY1 + 0.01, cf + 0.45]], [250, 206, 56]);
      if (dock >= 1) pr(s, [[cx - 0.62, YP + wAt - 0.02], [cx + 0.62, YP + wAt - 0.02], [cx + 0.62, cabY0], [cx - 0.62, cabY0]], cf - 0.08, cf + 1.32, BELLOWS);
      if (dock >= 1) for (let z = cf + 0.15; z < cf + 1.3; z += 0.28) s.poly([[cx + 0.63, YP + wAt, z], [cx + 0.63, cabY0, z], [cx + 0.63, cabY0, z + 0.05], [cx + 0.63, YP + wAt, z + 0.05]], [90, 92, 100]);
      // Service stairs from the cab down to the apron, on its outer side.
      if (!b.upper) {
        const sf = frame(cx + 0.55, cabY1, Math.PI / 2);
        const n = Math.max(4, Math.round(cf / 0.3));
        for (let i = 0; i < n; i++) {
          const z = cf - 0.25 - (i / n) * (cf - 0.25);
          pr(s, sf.rect(i * 0.2, 0.26 + i * 0.2, -0.22, 0.22), Math.max(0, z - 0.06), z, [150, 154, 162]);
        }
      }
      // Conditioned air hose to the belly (big planes).
      if (dock >= 1 && tier >= 4 && !b.upper) hose(s, [cx - 0.4, cabY1 - 0.4, cf - 0.3], [cx + 1.6, YP + prof.fw * 0.5, pz + 0.05], [236, 196, 60], 0.11);
    }
  }

  last.sort((a, b) => a.d - b.d).forEach((o) => {
    o.draw();
    overlay(o);
  });

  const zTop = m && prof ? pz + m.height * (m.hump || m.doubleDeck ? 1.35 : 1.05) : 1;
  // Its owner is studying: the follow-me car, once the plane is parked.
  if (scene.studyMs != null && m && planeOn && !anim) drawStudyCar(s, { x1: lay.x1, y1, k, g }, t, scene.studyMs);

  view?.over?.(s);
  if ((!view || view.last) && !view?.soft) snapAlpha(ctx, GATE_W, GATE_H);
  return s.p(...P(L * 0.18, 0), zTop + 0.6);
}
