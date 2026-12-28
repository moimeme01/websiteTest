/**
 * The plane-change film: you finished a bigger plane, so it takes the gate.
 *
 *  1. The trucks and the jet bridges leave the old plane.
 *  2. The camera moves back until the taxiway and the runway are in view.
 *  3. A tug pushes the old plane back, unhooks and drives away.
 *  4. The old plane taxis to the runway, lines up and takes off.
 *  5. The new plane lands, leaves the runway and taxis to the gate.
 *  6. The camera moves in again and the ground services drive to the plane.
 *
 * World: the stand's own axes (see lib/gate.ts), with y measured from the
 * plane's axis, so stands of different sizes share one airport:
 *   terminal | stand | taxiway | grass | runway   →  +x
 * Take-off and landing both go towards -y (up and to the right on screen).
 * Every duration is in `planSwap`.
 *
 * The Monday departure (lib/departure.ts) uses the first half of the same film,
 * with stops: after the push-back, at the holding point and on the runway.
 */
import type { PlaneModel } from "@/config/plane-models";
import { liveryFor } from "@/config/airlines";
import { drawGate, drawRoad, fitGate, gateTier, layout, pushTug, standOf, trafficSeconds, GATE_RATIO, withGatePalette, type GateScene } from "./gate";
import { discsOf, moveAt, planRoute, type Env, type Pose, type Unit } from "./ground-traffic";
import { C, Iso, drawPlane, drawTree, getModel, hash, hiResRender, mix, planeBox, withOutline, type PlanePart, type P2, type RGB } from "./iso";
import { drawCastShadow } from "./plane";

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;

/* ---------- Paths ---------- */

type Path = { pts: P2[]; at: number[]; len: number };
function path(pts: P2[]): Path {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, at, len: at[at.length - 1] };
}
/** Quarter turns and longer, from angle a0 to a1 around (cx, cy). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): P2[] {
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 0.12));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = mixN(a0, a1, i / n);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as P2;
  });
}
function point(p: Path, d: number): P2 {
  const { pts, at, len } = p;
  // Before the start and after the end: straight on.
  if (d <= 0 || d >= len) {
    const [a, b] = d <= 0 ? [pts[0], pts[1]] : [pts[pts.length - 2], pts[pts.length - 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const o = d <= 0 ? pts[0] : pts[pts.length - 1];
    const e = d <= 0 ? d : d - len;
    return [o[0] + ((b[0] - a[0]) / l) * e, o[1] + ((b[1] - a[1]) / l) * e];
  }
  let i = 1;
  while (at[i] < d) i++;
  const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1);
  return [mixN(pts[i - 1][0], pts[i][0], t), mixN(pts[i - 1][1], pts[i][1], t)];
}
/** Place and direction of travel; wheels a few units apart make the turns soft. */
function pose(p: Path, d: number, base: number): { at: P2; dir: number } {
  const a = point(p, d - base);
  const b = point(p, d + base);
  return { at: point(p, d), dir: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

/** Distance after `t` of `T` seconds: speed up, cruise, slow down (share of the time for each). */
function travel(t: number, T: number, len: number, up = 0.25, down = 0.25) {
  const u = clamp(t / T);
  const v = 1 / (1 - up / 2 - down / 2);
  let d = 0;
  if (u < up) d = (v * u * u) / (2 * up);
  else if (u < 1 - down) d = v * (u - up / 2);
  else d = 1 - (v * (1 - u) * (1 - u)) / (2 * down || 1);
  return d * len;
}

/* ---------- The plan ---------- */

type Side = { scene: GateScene; m: PlaneModel; lay: ReturnType<typeof layout>; lv: ReturnType<typeof liveryFor> };
type Cam = { x: number; y: number; k: number };
type Step = { from: number; to: number };

export type SwapPlan = ReturnType<typeof planSwap>;

const side = (scene: GateScene): Side => {
  const m = getModel(scene.model!, 1);
  return { scene, m, lay: layout(m, gateTier(m, scene.tier)), lv: liveryFor(scene.seed, m, scene.paint === undefined ? scene.war : scene.paint) };
};

/** Where the tug holds a plane: just ahead of its nose. */
const hookOf = (mv: { nose: P2; ang: number }) => ({ x: mv.nose[0] - Math.cos(mv.ang) * 0.5, y: mv.nose[1] - Math.sin(mv.ang) * 0.5 });

/** Routes of the tug, in the stand's axes: from the service road to the nose, and from the end of the push-back to its slot. */
function tugRoutes(p: Side, pushed: { nose: P2; ang: number }) {
  const tier = gateTier(p.m, p.scene.tier);
  const { units, home, env } = standOf(p.m, tier, !!p.scene.war);
  const { XN, YP, L, fw, x1, y1 } = p.lay;
  const known = units.find((u) => u.id === "tug");
  const size = tier >= 4 ? { len: 3, w: 1.9, h: 1.6 } : { len: 2.2, w: 1.4, h: 1.35 };
  const tug: Unit = known ?? { id: "tug", x: XN - 0.5, y: YP, ang: Math.PI, turn: 1.1, ...size };
  const parked = units.filter((u) => u !== known && home.has(u.id)).flatMap((u) => discsOf(u, home.get(u.id)));
  const tugIn = known ? null : planRoute(tug, tug, "lane", env(true), parked, true);
  // On the way back the stand is empty, and the apron behind it is free too.
  const hook = hookOf(pushed);
  const empty = env(false);
  const wide: Env = { ...empty, x1: Math.max(x1, hook.x + 6), y0: Math.min(empty.y0, hook.y + YP - 6), y1: Math.max(y1, hook.y + YP + 6) };
  const body = Array.from({ length: Math.ceil(L) }, (_, i) => ({ x: pushed.nose[0] + Math.cos(pushed.ang) * (i + fw), y: pushed.nose[1] + YP + Math.sin(pushed.ang) * (i + fw), r: fw }));
  const start: Pose = { x: hook.x, y: hook.y + YP, ang: pushed.ang + Math.PI };
  const tugOut = planRoute(tug, start, home.get("tug") ?? "lane", wide, [...parked, ...body]);
  return { tugIn, tugOut };
}

/** `stops`: the plane waits between the steps, so each one ends before the next begins. */
export function planSwap(fromScene: GateScene, toScene: GateScene, stops = false) {
  const from = side(fromScene);
  const to = side(toScene);
  const S = Math.max(from.m.wing.span, to.m.wing.span);
  const L = Math.max(from.m.length, to.m.length);
  const X1 = Math.max(from.lay.x1, to.lay.x1);

  /* Ground plan */
  const taxi = X1 + S * 0.8 + 1; // taxiway centre line, behind the stands
  const rwy = taxi + S + 8; // runway centre line
  const r = (rwy - taxi) / 2;
  const near = S + 14; // y of the runway start (towards the viewer)
  const far = -(S + 24); // y of the runway exit
  const stop = (p: Side) => p.lay.XN + p.m.length / 2; // middle of the parked plane
  const turn = (p: Side) => Math.min(7 + S * 0.3, taxi - stop(p) - 1);

  const rf = turn(from);
  const rt = turn(to);
  const push = path([[stop(from), 0], ...arc(taxi - rf, -rf, rf, Math.PI / 2, 0)]);
  const out = path([[taxi, -rf], ...arc(taxi + r, near, r, Math.PI, 0)]);
  const land = path([[rwy, near + 400], [rwy, far]]);
  // Holding point: just into the turn to the runway, the nose behind the stop bar.
  const hold = stops ? near + rf + r * 0.2 : out.len;
  const back = pose(push, push.len, 1.2);
  const { tugIn, tugOut } = tugRoutes(from, mover(from, back.at, back.dir));
  const exit = path([...arc(taxi + r, far, r, 0, -Math.PI), ...arc(taxi - rt, -rt, rt, 0, Math.PI / 2), [stop(to), 0]]);

  /* Timetable, in seconds */
  const speed = 9 + L * 0.45;
  const T: Record<string, Step> = {};
  let t = 0;
  const step = (name: string, start: number, dur: number) => {
    T[name] = { from: start, to: start + dur };
    t = Math.max(t, start + dur);
  };
  // The routes of the vehicles decide how long this takes (a little faster on the big stands).
  const [clearing, serving] = [trafficSeconds(fromScene, "clear"), trafficSeconds(toScene, "serve")];
  const rates = { clear: Math.max(1, clearing / 10), serve: Math.max(1, serving / 10) };
  const tugRate = Math.max(1, (tugOut?.time ?? 0) / 5);
  step("clear", 0.3, clearing / rates.clear); // trucks to the waiting area
  step("undock", 1.4, 1.6); // jet bridges back
  step("wide", Math.max(2.7, T.clear.to - 1.6), 2.3); // camera back
  step("push", T.clear.to + 0.4, 3.6);
  step("unhook", T.push.to + 0.2, 0.6 + (tugOut?.time ?? 2) / tugRate); // tug drives away
  step("out", stops ? T.unhook.to : T.unhook.from + 2.4, Math.max(4, hold / speed + 1)); // to the holding point
  step("line", T.out.to, stops ? Math.max(3, (out.len - hold) / speed + 1.5) : 0); // onto the runway
  step("roll", T.line.to + (stops ? 0 : 0.5), 3); // take-off run
  step("climb", T.roll.to, 2);
  const swapAt = T.climb.to;
  step("land", swapAt, 5.6);
  step("exit", T.land.to, Math.max(5, exit.len / speed + 1));
  step("close", T.exit.to - 1.4, 2.4); // camera in
  step("dock", T.exit.to + 0.5, 1.5);
  step("serve", T.exit.to + 0.6, serving / rates.serve); // trucks to the new plane

  return { from, to, S, L, X1, taxi, rwy, r, near, far, push, out, hold, stops, land, exit, rates, tugIn, tugOut, tugRate, T, swapAt, end: t + 0.3 };
}

/** What is going on, for the caption. */
export function swapCaption(p: SwapPlan, t: number, name: string) {
  const { T } = p;
  if (t < T.wide.from) return "Doors closed, the ground crew clears the stand";
  if (t < T.push.to) return "Push-back approved";
  if (t < T.out.from + 0.6) return "Tug away, engines running";
  if (t < T.roll.from) return "Taxiing to the runway";
  if (t < p.swapAt) return "Cleared for take-off";
  if (t < T.land.to) return `Your ${name} is landing`;
  if (t < T.exit.to) return "Taxiing to the gate";
  return `Welcome, ${name}`;
}

/* ---------- Planes on the move ---------- */

type Mover = { p: Side; nose: P2; mid: P2; ang: number; z: number };
export const mover = (p: Side, mid: P2, tail: number, z = 0): Mover => ({ p, mid, ang: tail, z, nose: [mid[0] - (Math.cos(tail) * p.m.length) / 2, mid[1] - (Math.sin(tail) * p.m.length) / 2] });

/** Speed at lift-off / touchdown and the length of both runs, in world units. */
const RUN = 62;
export function planeAt(p: SwapPlan, t: number): Mover | null {
  const { T, from, to } = p;
  if (t < T.push.from) return null; // on the stand
  if (t < T.out.from) {
    const s = pose(p.push, travel(t - T.push.from, T.push.to - T.push.from, p.push.len, 0.3, 0.3), 1.2);
    return mover(from, s.at, s.dir);
  }
  if (t < T.roll.from) {
    const lined = t < T.line.from || !p.stops ? 0 : travel(t - T.line.from, T.line.to - T.line.from, p.out.len - p.hold, 0.3, 0.3);
    const s = pose(p.out, travel(t - T.out.from, T.out.to - T.out.from, p.hold, 0.2, 0.2) + lined, 1.2);
    return mover(from, s.at, s.dir + Math.PI);
  }
  if (t < p.swapAt) {
    const run = T.roll.to - T.roll.from;
    const q = t - T.roll.from;
    const v = (2 * RUN) / run;
    const d = q < run ? RUN * (q / run) ** 2 : RUN + v * (q - run);
    const up = Math.max(0, q - run + 0.25);
    return mover(from, [p.rwy, p.near - d], Math.PI / 2, 5.5 * up * up);
  }
  if (t < T.land.to) {
    // Touchdown just after the runway start, then braking to the exit.
    const D = T.land.to - T.land.from;
    const down = 2.7;
    const touch = p.near - 4;
    const brake = D - down;
    const roll = touch - p.far;
    const vEnd = Math.min(roll / brake, 10);
    const v0 = (2 * roll) / brake - vEnd;
    const q = t - T.land.from;
    const y = q < down ? touch + v0 * (down - q) : touch - (v0 * (q - down) - ((v0 - vEnd) * (q - down) ** 2) / (2 * brake));
    // A long flat approach, with a soft flare at the end.
    const h = Math.max(0, down - q);
    return mover(to, [p.rwy, y], Math.PI / 2, (h * h * 7) / (h + 0.6));
  }
  if (t < T.exit.to) {
    const s = pose(p.exit, travel(t - T.exit.from, T.exit.to - T.exit.from, p.exit.len, 0, 0.3), 1.2);
    return mover(to, s.at, s.dir + Math.PI);
  }
  return null;
}

/**
 * The push-back tug: it hooks up at the nose (small planes have none around, so
 * it comes by the service road), pushes, unhooks and drives to its parking slot.
 */
function tugAt(p: SwapPlan, t: number): { x: number; y: number; ang: number } | null {
  const { T, from } = p;
  if (t >= p.swapAt) return null; // the one of the new plane is one of the ground vehicles
  const at = (q: Pose) => ({ x: q.x, y: q.y - from.lay.YP, ang: q.ang });
  if (t < T.push.from) return p.tugIn ? at(moveAt(p.tugIn, (t - T.push.from + 0.3) * p.tugRate + p.tugIn.time).pose) : { x: from.lay.XN - 0.5, y: 0, ang: Math.PI };
  const pl = planeAt(p, Math.min(t, T.push.to))!;
  const hook = hookOf(pl);
  if (t < T.unhook.from + 0.3 || !p.tugOut) return { ...hook, ang: pl.ang + Math.PI };
  return at(moveAt(p.tugOut, (t - T.unhook.from - 0.3) * p.tugRate).pose);
}

/* ---------- Camera ---------- */

/** World point at the centre of the canvas and scale, for the normal view of a stand. */
function homeCam(s: Side, W: number, H: number): Cam {
  const { k, ox, oy } = fitGate(s.lay, s.m, W, H);
  const u = (W / 2 - ox) / k;
  const v = (H / 2 - oy) / k;
  return { x: v + u / 2, y: v - u / 2 - s.lay.YP, k };
}
const blend = (a: Cam, b: Cam, t: number): Cam => ({ x: mixN(a.x, b.x, t), y: mixN(a.y, b.y, t), k: a.k * Math.pow(b.k / a.k, t) });

/** Stand, taxiway and the used part of the runway, all in view. */
function wideCam(p: SwapPlan, W: number, H: number): Cam {
  const pts: P2[] = [[0, 4], [2, -p.from.lay.YP], [p.rwy + p.S * 0.5, p.near + p.r], [p.taxi, p.near + p.r + p.S * 0.6], [p.rwy + p.S * 0.8, p.far + 10]];
  const us = pts.map(([x, y]) => x - y);
  const vs = pts.map(([x, y]) => (x + y) / 2);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs) - 4, Math.max(...vs)];
  const u = (u0 + u1) / 2;
  const v = (v0 + v1) / 2;
  return { x: v + u / 2, y: v - u / 2, k: Math.min(W / (u1 - u0), H / (v1 - v0)) * 0.98 };
}

function cameraAt(p: SwapPlan, t: number, W: number, H: number): Cam {
  const { T } = p;
  const wide = wideCam(p, W, H);
  if (t < p.swapAt) {
    let c = blend(homeCam(p.from, W, H), wide, ease((t - T.wide.from) / (T.wide.to - T.wide.from)));
    if (t > T.roll.from) {
      // Follow the plane down the runway until the stand is out of view.
      const pl = planeAt(p, t)!;
      const e = ease((t - T.roll.from - 0.8) / (p.swapAt - T.roll.from - 1.4));
      c = blend(c, { x: pl.mid[0] - 6, y: pl.mid[1] + 4, k: wide.k * 1.05 }, e);
    }
    return c;
  }
  const last = planeAt(p, p.swapAt - 0.001)!;
  let c = blend({ x: last.mid[0] - 6, y: last.mid[1] + 4, k: wide.k * 1.05 }, wide, ease((t - p.swapAt) / 1.6));
  // Keep the plane in the picture when it rolls out and turns off the runway.
  const pl = t > p.swapAt + 3 ? planeAt(p, t) : null;
  if (pl) {
    const room = (W / c.k) * 0.5 - p.L * 0.95;
    const du = pl.mid[0] - pl.mid[1] - (c.x - c.y);
    const over = Math.max(0, du - room);
    c = { ...c, x: c.x + over / 2, y: c.y - over / 2 };
  }
  return blend(c, homeCam(p.to, W, H), ease((t - T.close.from) / (T.close.to - T.close.from)));
}

/* ---------- The airport around the stand ---------- */

const RUNWAY: RGB = [84, 90, 98];
const TAXIWAY: RGB = [126, 132, 139];
const WHITE: RGB = [236, 238, 236];
const YELLOW: RGB = [250, 206, 56];

function drawAirport(s: Iso, p: SwapPlan, yp: number, war: boolean, view: { W: number; H: number }, t: number) {
  const Y = (y: number) => y + yp;
  const rect = (x0: number, y0: number, x1: number, y1: number, c: RGB, z = 0) => s.flat([[x0, Y(y0)], [x1, Y(y0)], [x1, Y(y1)], [x0, Y(y1)]], z, c);
  const seen = (x: number, y: number, m = 40) => {
    const [u, v] = s.p(x, Y(y), 0);
    return u > -m && v > -m && u < view.W + m && v < view.H + m;
  };
  const FAR = 420;
  const grass: RGB = war ? mix(C.grass, [120, 116, 80], 0.15) : C.grass;
  const apron: RGB = war ? [140, 141, 133] : [160, 165, 170];
  const taxiway: RGB = war ? [118, 120, 113] : TAXIWAY;
  const w = Math.max(5, p.S * 0.42); // half width of the runway
  const tw = Math.max(2.6, p.S * 0.26); // half width of the taxiways
  rect(-FAR, -FAR, FAR, FAR, grass);
  // Mown stripes.
  for (let y = -FAR; y < FAR; y += 24) rect(p.taxi, y, FAR, y + 12, mix(grass, [255, 255, 255], 0.05));
  // Apron along the terminals, then the taxiway.
  rect(-60, -FAR, p.taxi - tw - 1.5, FAR, apron);
  for (let y = -240; y < 200; y += 12) if (seen(p.X1, y, 200)) rect(-60, y, p.taxi - tw - 1.5, y + 0.12, mix(apron, [0, 0, 0], 0.08));
  rect(p.taxi - tw - 1.5, -FAR, p.taxi + tw, FAR, taxiway);
  // The service road goes on past the stand, to both sides.
  drawRoad(s, p.from.lay.road, yp - 90, yp);
  drawRoad(s, p.from.lay.road, yp, yp + 60);
  // Neighbour stands: lead-in lines.
  for (const sg of [-1, 1])
    for (let i = 1; i < 6; i++) {
      const y = sg * i * (p.S * 2 + 12);
      rect(12, y - 0.1, p.taxi, y + 0.1, YELLOW);
      rect(14, y - 0.9, 14.2, y + 0.9, YELLOW);
    }
  // Runway with its two links to the taxiway.
  const band = (pts: P2[], half: number, c: RGB) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const [nx, ny] = [(-(by - ay) / l) * half, ((bx - ax) / l) * half];
      const [ex, ey] = [((bx - ax) / l) * 0.12, ((by - ay) / l) * 0.12];
      s.flat([[ax + nx - ex, Y(ay + ny - ey)], [bx + nx + ex, Y(by + ny + ey)], [bx - nx + ex, Y(by - ny + ey)], [ax - nx - ex, Y(ay - ny - ey)]], 0, c);
    }
  };
  const start = arc(p.taxi + p.r, p.near, p.r, Math.PI, 0);
  const leave = arc(p.taxi + p.r, p.far, p.r, 0, -Math.PI);
  band(start, tw, taxiway);
  band(leave, tw, taxiway);
  const y0 = -330;
  const y1 = p.near + p.r + 3;
  rect(p.rwy - w - 0.8, y0, p.rwy + w + 0.8, y1, taxiway);
  rect(p.rwy - w, y0, p.rwy + w, y1, RUNWAY);
  for (const sg of [-1, 1]) rect(p.rwy + sg * (w - 0.5) - 0.14, y0, p.rwy + sg * (w - 0.5) + 0.14, y1, WHITE);
  for (let y = p.near - 16; y > y0; y -= 9) if (seen(p.rwy, y)) rect(p.rwy - 0.18, y - 5, p.rwy + 0.18, y, WHITE);
  for (let i = 0; i < 4; i++) for (const sg of [-1, 1]) {
    const x = p.rwy + sg * (w * (0.2 + i * 0.19));
    rect(x - w * 0.055, p.near - 9, x + w * 0.055, p.near - 3, WHITE);
  }
  for (const sg of [-1, 1]) rect(p.rwy + sg * w * 0.45 - w * 0.12, p.near - 30, p.rwy + sg * w * 0.45 + w * 0.12, p.near - 25, WHITE);
  // Yellow centre lines: what the planes follow.
  rect(p.taxi - 0.12, -FAR, p.taxi + 0.12, FAR, YELLOW);
  band(start, 0.12, YELLOW);
  band(leave, 0.12, YELLOW);
  for (const s2 of [p.push.pts, p.exit.pts.slice(-14)]) band(s2.filter(([x]) => x > p.X1 - 3), 0.12, YELLOW);
  // Stop bar at the holding point: red until the plane may line up, then green.
  if (p.stops) {
    const go = t > p.T.line.from;
    const a = Math.PI - Math.acos(clamp((w + 2.2) / p.r));
    const d = Math.max(2, Math.round(s.k / 3));
    for (let i = -4; i <= 4; i++) {
      const rr = p.r + (i / 4) * tw * 0.92;
      s.px(p.taxi + p.r + Math.cos(a) * rr, Y(p.near + Math.sin(a) * rr), 0.3, d, d, go ? [70, 220, 120] : [255, 60, 50]);
    }
  }
  // Edge lights, blue on the taxiway and white on the runway.
  const dot = Math.max(1, Math.round(s.k / 5));
  for (let y = -200; y < y1; y += 8) {
    if (!seen(p.rwy, y, 160)) continue;
    for (const sg of [-1, 1]) s.px(p.rwy + sg * (w + 0.4), Y(y), 0.3, dot, dot, [255, 246, 200]);
    s.px(p.taxi + tw + 0.5, Y(y), 0.3, dot, dot, [80, 140, 230]);
  }
  // Grass tufts and trees behind the runway.
  for (let i = 0; i < 260; i++) {
    const x = p.rwy + w + 3 + hash(`sx${i}`) * 90;
    const y = -230 + hash(`sy${i}`) * 330;
    if (seen(x, y, 0)) s.px(x, Y(y), 0, dot, dot, i % 2 ? mix(grass, [0, 0, 0], 0.14) : mix(grass, [255, 255, 255], 0.18));
  }
  for (let i = 0; i < 60; i++) {
    const y = -300 + i * 7;
    const x = p.rwy + w + 9 + hash(`tx${i}`) * 7;
    if (seen(x, y)) drawTree(s, x, Y(y), hash(`tv${i}`));
  }
}

/* ---------- One frame ---------- */

const GEAR_UP: ReadonlySet<PlanePart> = new Set<PlanePart>(["body", "fin", "wingL", "wingR", "engL", "engR", "stabL", "stabR"]);

/** `flying`: high in the air, wheels up and no shadow. */
export function drawMover(s: Iso, mv: Mover, yp: number, t: number, flying = false) {
  const { m, lv } = mv.p;
  const y = mv.nose[1] + yp;
  if (!flying) drawCastShadow(s, mv.nose[0], y, mv.ang, m, mv.z, [-400, -400, 400, 500]);
  const up = s.like(s.ctx, s.ox, s.oy - mv.z * s.k);
  withOutline(up, planeBox(mv.nose[0], y, m), (l) => drawPlane(l, mv.nose[0], y, mv.ang, m, { livery: lv, noText: true, only: flying ? GEAR_UP : undefined }));
  // Red anti-collision light on the roof.
  if (t % 1.1 < 0.14) up.px(mv.mid[0], mv.mid[1] + yp, m.height + 1.4, Math.max(2, Math.round(s.k / 3)), Math.max(2, Math.round(s.k / 3)), [255, 60, 50]);
}

/**
 * Draw the film at `t` seconds. Returns false when it is over. `clock` keeps the
 * people and the lights alive while the film itself stands still.
 */
export function renderSwap(canvas: HTMLCanvasElement, p: SwapPlan, t: number, width: number, scale: number, clock = t, ratio = GATE_RATIO): boolean {
  if (t >= p.end) return false;
  const { T } = p;
  const W = Math.max(320, Math.round(width));
  const H = Math.round(W * ratio);
  const old = t < p.swapAt;
  const cur = old ? p.from : p.to;
  const c = cameraAt(p, t, W, H);
  const home = homeCam(cur, W, H);
  const yp = cur.lay.YP;
  const phase = (s: Step) => ease((t - s.from) / (s.to - s.from));
  // The airport around appears while the camera moves back, and goes when it is close again.
  const world = old ? clamp((t - T.wide.from) / 0.8) : 1 - clamp((t - (T.close.to - 0.8)) / 0.8);
  const mv = planeAt(p, t);
  const tug = tugAt(p, t);
  const away = !!mv || (!old && t < T.exit.to);
  const scene: GateScene = {
    ...cur.scene,
    studyMs: null,
    anim: {
      phase: old ? "clear" : "serve",
      t: old ? (t - T.clear.from) * p.rates.clear : (t - T.serve.from) * p.rates.serve,
      tug: !old,
      dock: old ? 1 - phase(T.undock) : phase(T.dock),
      away,
    },
  };
  const drawTug = (s: Iso) => tug && pushTug(s, tug.x, tug.y + yp, tug.ang, gateTier(cur.m, cur.scene.tier) >= 4);
  const front = !!tug && !!mv && tug.x + tug.y > mv.mid[0] + mv.mid[1];
  hiResRender(canvas, W, H, scale, (base) =>
    withGatePalette(!!cur.scene.war, () =>
      drawGate(base, scene, clock, {
        k: c.k,
        ox: W / 2 - (c.x - (c.y + yp)) * c.k,
        oy: H / 2 - ((c.x + c.y + yp) / 2) * c.k,
        first: true,
        last: true,
        zoom: c.k / home.k,
        soft: world > 0 && world < 1,
        under: world <= 0 ? undefined : (s) => {
          s.ctx.globalAlpha = world;
          drawAirport(s, p, yp, !!cur.scene.war, { W, H }, t);
          s.ctx.globalAlpha = 1;
        },
        // Behind the plane the tug is sorted between the parked vehicles.
        extra: tug && !front ? { x: tug.x + Math.cos(tug.ang), y: tug.y + yp + Math.sin(tug.ang), draw: drawTug } : null,
        over: (s) => {
          if (!mv) return;
          drawMover(s, mv, yp, clock);
          if (front) drawTug(s);
        },
      }),
    ),
  );
  return true;
}
