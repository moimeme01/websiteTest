/**
 * The plane models, drawn in isometric pixel art.
 *
 * A plane is built from simple shapes, the way a real airframe is laid out:
 *  - Fuselage: a rounded tube cut into horizontal slices. Each slice follows
 *    the real cross-section (round in the middle, a tapered nose, a tail cone
 *    that sweeps up), so the plane reads as a 3D body, not a box.
 *  - Wings with sweep, dihedral and thickness, flaps on the trailing edge,
 *    winglets, navigation lights (red left, green right).
 *  - Engines as round nacelles on pylons (jets), nacelles with propellers
 *    (turboprops), a spinner and blades on the nose (light planes), or pods on
 *    the rear fuselage (rear-engine jets).
 *  - A swept fin with rudder and logo, a tailplane (low or T-tail).
 *  - Landing gear: nose gear, main gear (bogies on big jets) or a tail wheel.
 *  - Doors where they are on the real types (see planeDoors), windows,
 *    cheatlines, titles and registration.
 *
 * Positions use real proportions from the airport planning manuals (A320:
 * front door ≈ 13% of the length, forward hold ≈ 22%, overwing exits ≈ 39%,
 * main gear ≈ 47%, aft hold ≈ 60%, rear door ≈ 79%). The gate scene uses
 * the same numbers (planeDoors, planeGeom, planeHit) to put stairs, bridges
 * and trucks against the right spot, never under a wing or a tail.
 *
 * Local frame: `a` runs from the nose to the tail, `b` across (+b = left wing).
 */
import type { PlaneModel } from "@/config/plane-models";
import { liveryFor } from "@/config/airlines";
import { drawBodySkin, drawFinSkin, drawWingSkin } from "./skin";
import { C, Iso, PART_COUNT, drawLogo, drawText, frame, hex, mix, shade, textSize, type P2, type PlaneOpts, type PlanePart, type RGB } from "./iso";

type P3 = [number, number, number];

/* ---------- Geometry ---------- */

/** Height of the fuselage bottom above the ground (top of the landing gear). */
/** How much the flag and the roundels of an army plane take the colour under them: old paint, not a sticker. */
const FLAG_FADE = 0.25;

export const planeZ = (m: PlaneModel) => (m.holiday === "summer" ? 1.6 : m.engines.kind === "nose-prop" ? 0.55 : m.wing.mount === "high" ? 0.75 : 1.05);

export const isLight = (m: PlaneModel) => m.engines.kind === "nose-prop";
const isWide = (m: PlaneModel) => m.width >= 2.6;
/** Tail-wheel light planes (Cub, biplane). */
const tailDragger = (m: PlaneModel) => isLight(m) && m.windows === false;

/** Fuselage shape: plan half-width w(a), bottom bot(a) and top top(a). */
export function bodyProfile(m: PlaneModel) {
  const L = m.length;
  const fw = m.width / 2;
  const fh = m.height;
  const z0 = planeZ(m);
  const light = isLight(m);
  const fighter = !!m.fighter;
  const nose = fighter ? L * 0.3 : light ? Math.min(1.4, L * 0.2) : Math.min(2.6, L * (m.doubleDeck ? 0.15 : 0.17));
  const tailT = fighter ? L * 0.14 : light ? L * 0.42 : m.ramp ? Math.min(5, L * 0.3) : Math.min(isWide(m) ? 4.4 : 3.6, L * 0.25);
  const t0 = L - tailT;
  const w = (a: number) => {
    if (fighter) {
      // Radome cone, then the intakes widen the body, then the nozzles.
      if (a <= 0) return fw * 0.04;
      if (a < nose) return fw * (0.06 + 0.94 * Math.pow(a / nose, 0.8));
      if (a > t0) return fw * (1 - 0.25 * Math.min(1, (a - t0) / tailT));
      return fw;
    }
    if (a <= 0) return fw * (light ? 0.5 : 0.12);
    if (a < nose) return fw * (light ? 0.55 + 0.45 * Math.sqrt(a / nose) : 0.16 + 0.84 * Math.pow(a / nose, 0.55));
    if (a > t0) return fw * (1 - (light ? 0.8 : 0.74) * Math.pow(Math.min(1, (a - t0) / tailT), light ? 0.9 : 1.25));
    return fw;
  };
  const bot = (a: number) => {
    if (fighter) return z0 + fh * (a < nose ? 0.3 * Math.pow(1 - Math.max(0, a) / nose, 1.4) : 0);
    if (m.ramp && a > t0) return z0 + fh * 0.72 * Math.pow(Math.min(1, (a - t0) / tailT), 1.1);
    if (a < nose) return z0 + fh * (light ? 0.12 : 0.36) * Math.pow(1 - Math.max(0, a) / nose, 1.5);
    if (a > t0) return z0 + fh * (light ? 0.45 : 0.6) * Math.pow(Math.min(1, (a - t0) / tailT), 1.35);
    return z0;
  };
  const top = (a: number) => {
    if (fighter) {
      if (a < nose) return z0 + fh * (0.3 + 0.62 * Math.pow(Math.max(0, a) / nose, 0.7));
      if (a > t0) return z0 + fh * (0.92 - 0.12 * Math.min(1, (a - t0) / tailT));
      return z0 + fh * 0.92;
    }
    if (light) {
      // Cowling, then the cabin roof, then the tail boom.
      if (a < nose) return z0 + fh * 0.72;
      if (a < nose + L * 0.12) return z0 + fh * (0.72 + 0.28 * ((a - nose) / (L * 0.12)));
      if (a > t0) return z0 + fh * (1 - 0.32 * Math.min(1, (a - t0) / tailT));
      return z0 + fh;
    }
    if (a < nose) return z0 + fh * (0.56 + 0.44 * Math.pow(Math.max(0, a) / nose, m.doubleDeck ? 0.35 : 0.5));
    if (a > t0) return z0 + fh * (1 - 0.14 * Math.min(1, (a - t0) / tailT));
    return z0 + fh;
  };
  // Sample points along the body, denser where the shape changes.
  const samples: number[] = [];
  for (let i = 0; i <= 8; i++) samples.push(nose * Math.pow(i / 8, 1.6));
  if (m.hump) for (let i = 1; i <= 5; i++) samples.push(nose + L * m.hump + (1.4 * i) / 5);
  for (let i = 1; i < 4; i++) samples.push(nose + ((t0 - nose) * i) / 4);
  for (let i = 0; i <= 8; i++) samples.push(t0 + (tailT * i) / 8);
  /** 747-style upper deck: extra height on the front of the body. */
  const humpEnd = m.hump ? nose + L * m.hump : 0;
  const humpH = m.hump ? fh * 0.34 : 0;
  const hump = (a: number) => {
    if (!m.hump || a < nose * 0.35 || a > humpEnd + 1.4) return 0;
    if (a < nose * 1.05) return humpH * Math.sqrt((a - nose * 0.35) / (nose * 0.7));
    if (a > humpEnd) return humpH * (1 - Math.pow((a - humpEnd) / 1.4, 0.7));
    return humpH;
  };
  const ring = (z: number, b0: number, t1: number, wa: number) => {
    const hh = (t1 - b0) / 2;
    if (hh <= 0) return 0;
    const t = Math.abs((z - (b0 + t1) / 2) / hh);
    if (t >= 1) return 0;
    return wa * Math.pow(1 - Math.pow(t, 2.6), 1 / 2.6);
  };
  /** Half-width of the body at (a, z): a rounded (superellipse) cross-section. */
  const hw = (a: number, z: number) => {
    const main = ring(z, bot(a), top(a), w(a));
    const e = hump(a);
    if (e <= 0.01) return main;
    return Math.max(main, ring(z, z0 + fh * 0.35, top(a) + e, w(a) * 0.74));
  };
  const topAll = (a: number) => top(a) + hump(a);
  samples.sort((p, q) => p - q);
  return { L, fw, fh, z0, nose, tailT, t0, w, bot, top, topAll, hump, humpH, hw, samples, breaks: samples };
}

/** Wing, tail and engine layout of a model (plane frame, nose at 0). */
export function planeGeom(m: PlaneModel) {
  const P = bodyProfile(m);
  const { L, fw, fh, z0 } = P;
  const W = m.wing;
  const aw = L * W.pos;
  const ct = W.chord * 0.4;
  const wz = W.mount === "high" ? z0 + fh * 0.98 : z0 + fh * 0.1;
  const dihedral = W.mount === "high" ? 0 : W.span * (isLight(m) ? 0.05 : 0.055);
  const thRoot = Math.max(0.16, Math.min(0.5, W.chord * 0.1));
  const wingZ = (b: number) => wz + dihedral * Math.min(1, Math.abs(b) / W.span);
  const LE = (b: number) => aw + W.sweep * Math.min(W.span, Math.abs(b));
  const TE = (b: number) => {
    const t = Math.min(1, Math.abs(b) / W.span);
    return aw + W.chord + (W.sweep * W.span + ct - W.chord) * t;
  };
  // Fin and tailplane.
  const ftr = !!m.fighter;
  const finChord = ftr ? L * (m.tail === "twin" ? 0.17 : 0.22) : Math.min(P.tailT * (isLight(m) ? 0.55 : 0.82), 1.2 + fh * 0.6);
  const finH = ftr ? fh * (m.tail === "twin" ? 1.25 : 1.55) : (isLight(m) ? 0.9 : 1.3) + fh * (m.tail === "t" ? 0.85 : 0.95);
  const finRootTE = ftr ? L - 0.35 : L - 0.12;
  const finRootLE = finRootTE - finChord;
  const finRootZ = P.top(finRootTE - finChord * 0.5) - 0.08;
  const finSweep = finChord * (isLight(m) ? 0.35 : ftr ? 0.85 : 0.7);
  /** Fins across the body: one on the centre line, or two (twin-tail fighters). */
  const fins = m.tail === "twin" ? [-fw * 0.55, fw * 0.55] : [0];
  const finTipChord = finChord * 0.5;
  const stabSpan = W.span * (isLight(m) ? 0.4 : 0.36);
  const stabChord = finChord * (m.tail === "t" ? 0.6 : 0.85);
  const stab =
    m.tail === "delta"
      ? { a0: L - 1, z: z0 + fh * 0.4, span: 0, chord: 0, sweep: 0 }
      : ftr
      ? { a0: L - stabChord * 1.25 - 0.05, z: z0 + fh * 0.4, span: W.span * 0.52, chord: stabChord * 1.25, sweep: W.sweep * 0.7 }
      : m.tail === "t"
      ? { a0: finRootLE + finSweep + finTipChord - stabChord - 0.05, z: finRootZ + finH - 0.12, span: stabSpan * 0.85, chord: stabChord, sweep: W.sweep * 0.5 }
      : { a0: L - 0.25 - stabChord - (isLight(m) ? 0 : 0.35), z: P.bot(L - stabChord) * 0.4 + (z0 + fh * 0.55) * 0.6, span: stabSpan, chord: stabChord, sweep: W.sweep * 0.85 };
  // Engines.
  const E = m.engines;
  type Eng = { a0: number; a1: number; b: number; zc: number; r: number; kind: "jet" | "prop" | "rear" | "top" | "nozzle" };
  const engines: Eng[] = [];
  if (E.kind === "wing-jet") {
    const per = Math.max(1, Math.floor(E.count / 2));
    const r = Math.max(0.3, Math.min(fw * (isWide(m) ? 0.5 : 0.6), W.chord * 0.22)) * (per >= 4 ? 0.72 : 1);
    const len = Math.max(1.6, W.chord * 0.72);
    for (const sg of [-1, 1])
      for (let i = 0; i < per; i++) {
        const frac = per === 1 ? 0.34 : per >= 4 ? [0.24, 0.32, 0.55, 0.63][i] ?? 0.7 : [0.29, 0.6][i] ?? 0.3 + i * 0.3;
        const b = sg * W.span * frac;
        const zc = Math.max(r + 0.18, wingZ(b) - r * 1.12);
        engines.push({ a0: LE(b) - len * 0.62, a1: LE(b) + len * 0.38, b, zc, r, kind: "jet" });
      }
  } else if (E.kind === "wing-prop") {
    const r = Math.max(0.26, fw * 0.36);
    const fracs = E.count >= 4 ? [0.26, 0.52] : [0.34];
    for (const sg of [-1, 1])
      for (const fr of fracs) {
        const b = sg * W.span * fr;
        const zc = W.mount === "high" ? wingZ(b) - r * 0.55 : wingZ(b) + r * 0.45;
        engines.push({ a0: LE(b) - 1.1, a1: LE(b) + W.chord * 0.95, b, zc, r, kind: "prop" });
      }
  } else if (E.kind === "rear-jet") {
    const r = Math.max(0.3, fw * 0.5);
    const a0 = L * 0.62;
    const len = L * 0.17;
    for (const sg of [-1, 1]) engines.push({ a0, a1: a0 + len, b: sg * (P.w(a0 + len / 2) + r + 0.18), zc: z0 + fh * 0.66, r, kind: "rear" });
    if (E.count >= 3) engines.push({ a0: L * 0.73, a1: L - 0.25, b: 0, zc: P.top(L * 0.8) + r * 0.7, r: r * 0.9, kind: "top" });
  } else if (E.kind === "internal") {
    // Engines inside the body: only the exhaust nozzles show at the tail.
    const bs = E.count === 1 ? [0] : E.count === 2 ? [-fw * 0.42, fw * 0.42] : [-fw * 0.62, -fw * 0.22, fw * 0.22, fw * 0.62];
    const r = E.count === 1 ? fw * 0.55 : E.count === 2 ? fw * 0.42 : fw * 0.24;
    for (const b of bs) engines.push({ a0: L - 0.55, a1: L + 0.2, b, zc: z0 + fh * 0.42, r, kind: "nozzle" });
  }
  return { P, aw, ct, wz, dihedral, thRoot, wingZ, LE, TE, fin: { rootLE: finRootLE, rootTE: finRootTE, rootZ: finRootZ, h: finH, sweep: finSweep, tipChord: finTipChord, chord: finChord }, fins, stab, engines };
}

/**
 * Doors and service points on the real types.
 *  - Passenger doors on the LEFT: front (≈13% of the length on jets), a second
 *    one ahead of the wing on widebodies, a rear one (≈79%), and the
 *    upper-deck door over the wing root on a double-decker.
 *  - Light planes: the cabin door is under the wing (high wing) or above the
 *    wing root (low wing: you step on the wing walk).
 *  - Turboprops board through the rear door (well away from the propellers).
 *  - Cargo holds on the RIGHT: forward (≈22%) and aft (≈60%).
 */
export function planeDoors(m: PlaneModel) {
  const G = planeGeom(m);
  const { L, fh, z0 } = G.P;
  const dd = !!m.doubleDeck;
  const lo = dd ? [0.3, 0.58] : [0.3, 0.8];
  const main = (a: number) => ({ a, sill: z0 + fh * lo[0], top: z0 + fh * lo[1], deck: "main" as const });
  if (m.fighter || m.canopy) {
    // Pilots climb a ladder hooked on the cockpit side.
    const a = m.fighter ? G.P.nose * 0.85 : G.P.nose * 0.95 + L * 0.1;
    const t = G.P.top(a);
    const d = { a, sill: t - 0.08, top: t + 0.3, deck: "main" as const };
    return { main: [d], rear: d, upper: [], all: [] as (typeof d)[], cargo: { fwd: L * 0.5, aft: L * 0.6, sill: z0 + fh * 0.3 }, boarding: d };
  }
  if (isLight(m)) {
    const a = m.wing.mount === "high" ? G.aw + 0.35 : G.aw + m.wing.chord * 0.45;
    const d = { a, sill: z0 + fh * 0.15, top: z0 + fh * 0.92, deck: "main" as const };
    return { main: [d], rear: d, upper: [], all: [d], cargo: { fwd: L * 0.6, aft: L * 0.6, sill: z0 + fh * 0.3 }, boarding: d };
  }
  const front = main(Math.max(G.P.nose + 0.3, L * 0.13));
  const doors = [front];
  if (isWide(m)) doors.push(main(Math.max(front.a + 2.2, G.aw - 1.3)));
  // Rear door: ahead of the tailplane (stairs and catering trucks must fit
  // under nothing) and behind the rear-mounted engines' intakes where there are some.
  // Seen from above, the tailplane must not hang over the stairs either: a
  // point at the sill looks "into" the tailplane after rising d = stab height - sill.
  const dz = Math.max(0, G.stab.z - (z0 + fh * lo[0]));
  const stabClear = m.tail === "t" ? L : G.stab.a0 + G.stab.sweep * (G.P.fw + 0.3 + dz) - 0.6 - dz;
  const rear = main(Math.min(L * 0.8, G.P.t0 + G.P.tailT * 0.25, stabClear));
  const upper = dd ? [{ a: G.aw + 0.8, sill: z0 + fh * 0.66, top: z0 + fh * 0.9, deck: "upper" as const }] : [];
  const cargo = { fwd: Math.max(front.a + 1.3, L * 0.22), aft: Math.min(rear.a - 1.4, Math.max(L * 0.6, G.TE(G.P.fw + 1.5) + 0.8)), sill: z0 + fh * 0.12 };
  const boarding = m.engines.kind === "wing-prop" ? rear : front;
  return { main: doors, rear, upper, all: [...doors, rear, ...upper], cargo, boarding };
}

/**
 * Is the point (a, b, z) inside the plane? Used by the gate to tell whether
 * the plane hides something (look along the view ray) and to keep vehicles
 * clear of wings, engines and tails.
 */
export function planeHitPart(m: PlaneModel, a: number, b: number, z: number, G = planeGeom(m)): PlanePart | null {
  const { P } = G;
  const side = b >= 0 ? "L" : "R";
  for (const e of G.engines) {
    if (a >= e.a0 && a <= e.a1 && Math.hypot(b - e.b, z - e.zc) <= e.r) return e.kind === "top" || e.kind === "rear" || e.kind === "nozzle" ? "body" : (`eng${e.b >= 0 ? "L" : "R"}` as PlanePart);
    // Propeller disc in front of a turboprop nacelle.
    if (e.kind === "prop" && Math.abs(a - e.a0) < 0.15 && Math.hypot(b - e.b, z - e.zc) <= Math.min(1.35, m.wing.span * 0.2)) return `eng${e.b >= 0 ? "L" : "R"}` as PlanePart;
  }
  if (a >= -0.1 && a <= P.L && Math.abs(b) <= P.hw(a, z) + 0.02) return "body";
  const ab = Math.abs(b);
  if (ab <= m.wing.span && a >= G.LE(b) && a <= G.TE(b)) {
    const wz = G.wingZ(b);
    if (z >= wz - 0.05 && z <= wz + G.thRoot + 0.05) return `wing${side}` as PlanePart;
  }
  const S = G.stab;
  const sb = Math.min(1, ab / S.span);
  if (S.span > 0 && ab <= S.span && a >= S.a0 + S.sweep * ab && a <= S.a0 + S.sweep * ab + S.chord * (1 - 0.5 * sb) && Math.abs(z - S.z) <= 0.15) return `stab${side}` as PlanePart;
  const F = G.fin;
  if (G.fins.some((fb) => Math.abs(b - fb) <= 0.2) && z >= F.rootZ && z <= F.rootZ + F.h) {
    const t = (z - F.rootZ) / F.h;
    const a0 = F.rootLE + F.sweep * t;
    if (a >= a0 && a <= a0 + F.chord + (F.tipChord - F.chord) * t) return "fin";
  }
  return null;
}

/**
 * Is the point (a, b, z) inside the plane? Used by the gate to tell whether
 * the plane hides something (look along the view ray) and to keep vehicles
 * clear of wings, engines and tails.
 */
export function planeHit(m: PlaneModel, a: number, b: number, z: number, G = planeGeom(m)) {
  return planeHitPart(m, a, b, z, G) !== null;
}

/* ---------- Drawing helpers ---------- */

/** A four-cornered slab whose bottom height changes per corner (wings, pylons). */
function slab(s: Iso, c: P2[], zb: number[], th: number[], col: RGB) {
  const cx = c.reduce((t, p) => t + p[0], 0) / c.length;
  const cy = c.reduce((t, p) => t + p[1], 0) / c.length;
  const zt = zb.map((z, i) => z + th[i]);
  for (let i = 0; i < c.length; i++) {
    const j = (i + 1) % c.length;
    const [p, q] = [c[i], c[j]];
    let nx = q[1] - p[1];
    let ny = -(q[0] - p[0]);
    if (nx * ((p[0] + q[0]) / 2 - cx) + ny * ((p[1] + q[1]) / 2 - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    [nx, ny] = s.dir(nx, ny);
    if (nx + ny <= 0) continue;
    const t = (nx / (Math.abs(nx) + Math.abs(ny)) + 1) / 2;
    s.poly([[p[0], p[1], zb[i]], [q[0], q[1], zb[j]], [q[0], q[1], zt[j]], [p[0], p[1], zt[i]]], mix(shade(col, 0.82), shade(col, 0.64), t));
  }
  s.poly(c.map((p, i) => [p[0], p[1], zt[i]] as P3), col);
}

/**
 * A rounded tube along `a` (fuselage, nacelles), sliced horizontally.
 * `halfW(a, z)` gives the half-width of the tube at that point.
 */
function tube(s: Iso, f: ReturnType<typeof frame>, as: number[], b: number, z0: number, z1: number, n: number, halfW: (a: number, z: number) => number, color: (zFrac: number) => RGB) {
  if (s.smooth) n *= 3;
  for (let i = 0; i < n; i++) {
    const zl0 = z0 + ((z1 - z0) * i) / n;
    const zl1 = z0 + ((z1 - z0) * (i + 1)) / n;
    const zm = (zl0 + zl1) / 2;
    const left: P2[] = [];
    const right: P2[] = [];
    for (const a of as) {
      const h = halfW(a, zm);
      if (h <= 0.015) continue;
      left.push(f.at(a, b + h));
      right.push(f.at(a, b - h));
    }
    if (left.length < 2) continue;
    const c = color((zm - z0) / (z1 - z0 || 1));
    s.prism([...left, ...right.reverse()], zl0, zl1, c, shade(c, 0.86), shade(c, 0.68));
  }
}

/* ---------- Shadow ---------- */

/** Footprint of a plane on the ground, as polygons (only the parts built so far). */
function shadowShapes(nx: number, ny: number, ang: number, m: PlaneModel, off: number, parts: number): P2[][] {
  const f = frame(nx, ny, ang);
  const G = planeGeom(m);
  const { L, w, samples } = G.P;
  const out: P2[][] = [];
  const add = (pts: P2[]) => out.push(pts.map(([x, y]) => [x + off, y + off] as P2));
  const bodyEnd = parts >= 4 ? L : parts >= 3 ? L * 0.68 : parts >= 2 ? L * 0.34 : 0;
  if (bodyEnd > 0) {
    const as = samples.filter((a) => a <= bodyEnd);
    add([...as.map((a) => f.at(a, w(a))), ...as.reverse().map((a) => f.at(a, -w(a)))]);
  }
  const wing = (sg: number): P2[] => [f.at(G.aw, 0), f.at(G.LE(m.wing.span), sg * m.wing.span), f.at(G.TE(m.wing.span), sg * m.wing.span), f.at(G.aw + m.wing.chord, 0)];
  if (parts >= 5) add(wing(-1));
  if (parts >= 6) add(wing(1));
  if (parts >= 7 && bodyEnd >= L) {
    const S = G.stab;
    for (const sg of [-1, 1]) add([f.at(S.a0, 0), f.at(S.a0 + S.sweep * S.span, sg * S.span), f.at(S.a0 + S.sweep * S.span + S.chord * 0.5, sg * S.span), f.at(S.a0 + S.chord, 0)]);
  }
  return out;
}

/** Ground shadow of a plane (draw it before the plane, outside any outline layer). */
export function drawPlaneShadow(s: Iso, nx: number, ny: number, ang: number, m: PlaneModel, off = 0.8, parts = PART_COUNT) {
  for (const pts of shadowShapes(nx, ny, ang, m, off, parts)) s.flat(pts, 0.05, C.shadow);
}

/** Darkness of the shadow of a plane on its wheels (0–1), and how fast it fades with height. */
const CAST_DARK = 0.45;
const CAST_FADE = 0.16;

/**
 * Shadow of a plane that moves over different grounds (runway, grass, paint).
 * It darkens what is below instead of painting a fixed grey, and gets paler
 * and softer as the plane climbs (`lift`, in world units). `ground` is the
 * rectangle that can receive it: x0, y0, x1, y1.
 */
export function drawCastShadow(s: Iso, nx: number, ny: number, ang: number, m: PlaneModel, lift: number, ground: [number, number, number, number]) {
  const c = s.ctx;
  const shapes = shadowShapes(nx, ny, ang, m, 0.8 + lift * 0.5, PART_COUNT);
  const trace = (pts: P2[], dx = 0, dy = 0) => {
    // Same turning direction for every shape, so overlaps merge into one shadow.
    const area = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0);
    (area < 0 ? [...pts].reverse() : pts).forEach(([x, y], i) => {
      const [u, v] = s.p(x + dx, y + dy, 0.05);
      if (i) c.lineTo(u, v);
      else c.moveTo(u, v);
    });
    c.closePath();
  };
  const dark = CAST_DARK / (1 + lift * CAST_FADE);
  const blur = Math.min(1.1, lift * 0.14);
  // The soft edge is the same shape drawn a few times around its place.
  const n = blur > 0.05 ? 8 : 1;
  const [x0, y0, x1, y1] = ground;
  c.save();
  c.beginPath();
  trace([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  c.clip();
  c.fillStyle = `rgba(14,18,30,${1 - Math.pow(1 - dark, 1 / n)})`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = n === 1 ? 0 : blur * (i % 2 ? 1 : 0.5);
    c.beginPath();
    for (const pts of shapes) trace(pts, Math.cos(a) * r, Math.sin(a) * r);
    c.fill();
  }
  c.restore();
}

/* ---------- The plane ---------- */

/**
 * Draw one plane model, nose at (nx, ny), pointing along `ang` (the body runs
 * from the nose towards +ang). Parts that are not built yet are left out, so
 * the hangar can assemble it step by step (see PART_NAMES).
 */
export function drawPlane(s: Iso, nx: number, ny: number, ang: number, m: PlaneModel, opts: PlaneOpts = {}) {
  const parts = opts.parts ?? PART_COUNT;
  const has = (step: number) => parts >= step;
  const want = (p: PlanePart) => !opts.only || opts.only.has(p);
  const sideName = (sg: number) => (sg > 0 ? "L" : "R");
  const painted = has(10) && !opts.building;
  const lv = opts.livery ?? liveryFor("demo", m);
  const G = planeGeom(m);
  const { L, fw, fh, z0, nose, t0, w, hw, samples } = G.P;
  const f = frame(nx, ny, ang);
  const k = s.k;
  const dd = !!m.doubleDeck;
  const light = isLight(m);
  const W = m.wing;
  const E = m.engines;

  /** The chosen paint, once the plane is painted. From far away its plain colours are enough. */
  const skin = painted && !lv.mil && k >= 2.4 ? lv.skin : undefined;
  /** A lighter or darker place on the skin. */
  const tone = (dark: number, draw: (c: RGB) => void) => {
    const { smooth } = s;
    s.smooth = false;
    s.ctx.globalAlpha = Math.abs(dark);
    draw(dark > 0 ? [0, 0, 0] : [255, 255, 255]);
    s.ctx.globalAlpha = 1;
    s.smooth = smooth;
  };
  const P = opts.building
    ? { body: [246, 206, 156] as RGB, belly: [228, 182, 130] as RGB, stripe: [200, 150, 100] as RGB, stripe2: [200, 150, 100] as RGB, fin: [240, 180, 100] as RGB, engine: [214, 160, 110] as RGB, wing: [236, 196, 146] as RGB }
    : painted
      ? {
          body: hex(lv.colors.body),
          belly: hex(lv.colors.belly),
          stripe: hex(lv.colors.stripe),
          stripe2: hex(lv.colors.stripe2),
          fin: hex(lv.colors.fin),
          engine: lv.skin ? hex(lv.skin.engines.c) : m.colors.engine ? hex(m.colors.engine) : light ? hex(lv.colors.body) : mix(hex(lv.colors.body), [168, 174, 184], 0.6),
          wing: lv.skin ? hex(lv.skin.wings.c) : light ? hex(lv.colors.body) : mix(hex(lv.colors.body), [196, 200, 206], 0.55),
        }
      : { body: C.primer, belly: C.primerD, stripe: C.primerD, stripe2: C.primerD, fin: C.primer, engine: [150, 156, 166] as RGB, wing: shade(C.primer, 0.95) };
  const pr = (pts: P2[], za: number, zb: number, c: RGB) => s.prism(pts, za, zb, c, shade(c, 0.84), shade(c, 0.66));
  const depth = (p: P2) => p[0] + p[1];
  const near = depth(f.at(L / 2, 1)) > depth(f.at(L / 2, -1)) ? 1 : -1; // side facing the viewer
  const P3 = (a: number, b: number, z: number): P3 => [...f.at(a, b), z] as P3;
  const quad = (pts: P3[], c: RGB) => s.poly(pts, c);
  const px = Math.max(1, Math.round(k / 6)); // one "detail pixel"

  const bodyEnd = has(4) ? L : has(3) ? L * 0.68 : has(2) ? L * 0.34 : 0;
  const belt = dd ? 0.26 : 0.4; // belly colour below this height

  /* ---- Landing gear ---- */
  const tyre: RGB = [40, 40, 44];
  const strut: RGB = [156, 160, 166];
  const wheelR = Math.max(0.2, Math.min(0.42, z0 * 0.34));
  const wheel = (a: number, b: number, r = wheelR) => {
    const [x, y] = f.at(a, b);
    s.prism([f.at(a - r, b - 0.1), f.at(a + r, b - 0.1), f.at(a + r, b + 0.1), f.at(a - r, b + 0.1)], 0, r * 2, tyre, shade(tyre, 0.9), shade(tyre, 0.8));
    s.px(x, y, r, px, px, [120, 124, 130]);
  };
  const strutTo = (a: number, b: number, zTop: number) => {
    const [x, y] = f.at(a, b);
    s.cube(x - 0.06, y - 0.06, x + 0.06, y + 0.06, wheelR, zTop, strut);
  };
  const mainA = light ? (tailDragger(m) ? L * 0.2 : G.aw + W.chord * 0.5) : G.aw + W.chord * 0.55;
  const drawGear = () => {
    if (!has(1) || !want("gear")) return;
    const bodyZ = (a: number) => G.P.bot(a) + 0.05;
    if (m.holiday === "summer") {
      // A seaplane: two floats on struts, the far one first.
      const c = P.belly;
      for (const b of [-near * 1.5, near * 1.5]) {
        for (const a of [L * 0.27, L * 0.62]) {
          const top = G.P.bot(a) + fh * 0.3;
          for (let i = 0; i <= 5; i++) {
            const q = i / 5;
            pr(f.rect(a - 0.09, a + 0.09, b * (1 - q * 0.55) - 0.09, b * (1 - q * 0.55) + 0.09), 0.75 + (top - 0.75) * q * 0.8, 0.95 + (top - 0.75) * q * 0.8, strut);
          }
        }
        const hull = (z: number, e: number): P2[] => [f.at(0.6 + e, b), f.at(1.6 + e, b - 0.45), f.at(L * 0.78 - e, b - 0.4), f.at(L * 0.84 - e, b), f.at(L * 0.78 - e, b + 0.4), f.at(1.6 + e, b + 0.45)];
        pr(hull(0, 0.35), 0.06, 0.4, shade(c, 0.92));
        pr(hull(0, 0), 0.4, 0.85, c);
      }
      return;
    }
    if (light) {
      const gb = fw * (tailDragger(m) ? 1.6 : 1.5);
      for (const sg of [-near, near]) {
        strutTo(mainA, sg * gb, z0 + 0.1);
        wheel(mainA, sg * gb);
      }
      if (tailDragger(m)) wheel(L - 0.3, 0, wheelR * 0.6);
      else {
        strutTo(0.45, 0, z0 + 0.2);
        wheel(0.45, 0, wheelR * 0.85);
      }
      return;
    }
    const na = Math.max(nose * 0.75, L * 0.11);
    strutTo(na, 0, bodyZ(na));
    for (const sg of [-1, 1]) wheel(na, sg * 0.14, wheelR * 0.8);
    const gb = isWide(m) ? fw * 0.9 : fw * 0.72;
    const sides = isWide(m) ? [-gb, -gb * 0.35, gb * 0.35, gb] : [-gb, gb];
    const order = [...sides].sort((p, q) => depth(f.at(0, p)) - depth(f.at(0, q)));
    for (const b of order) {
      const zTop = Math.abs(b) > fw * 0.6 ? G.wingZ(b) : bodyZ(mainA);
      strutTo(mainA, b, zTop);
      const bogie = isWide(m) ? [-0.35, 0.35] : [0];
      for (const da of bogie) for (const db of [-0.14, 0.14]) wheel(mainA + da, b + db);
    }
  };

  /* ---- Wings ---- */
  const wingHalf = (sg: number) => {
    const tip = W.span;
    // The near half of a low wing starts at the body side, so it never paints over the fuselage.
    const rb = sg === near && W.mount === "low" ? Math.max(0, hw(G.aw + W.chord / 2, G.wz + G.thRoot) - 0.03) : 0;
    const c: P2[] = [f.at(G.LE(rb), sg * rb), f.at(G.LE(tip), sg * tip), f.at(G.TE(tip), sg * tip), f.at(G.TE(rb), sg * rb)];
    return c;
  };
  const wingStep = (sg: number) => (sg === -near ? 5 : 6);
  const drawWing = (sg: number) => {
    if (!has(wingStep(sg)) || !want(`wing${sideName(sg)}` as PlanePart)) return;
    drawWingShape(sg);
    if (lastRoundels && painted) lastRoundels(sg);
  };
  const drawWingShape = (sg: number) => {
    const zr = G.wz;
    const zt = G.wingZ(W.span);
    const thT = G.thRoot * 0.45;
    slab(s, wingHalf(sg), [zr, zt, zt, zr], [G.thRoot, thT, thT, G.thRoot], P.wing);
    if (skin) drawWingSkin(s, f, m, G, skin, sg, wingHalf(sg), (b) => G.wingZ(b) + G.thRoot + (thT - G.thRoot) * Math.min(1, b / W.span));
    // Flaps and ailerons along the trailing edge, a lighter leading-edge slat.
    const lerpP = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const te0 = f.at(G.aw + W.chord, sg * Math.min(fw, W.span * 0.15));
    const te1 = f.at(G.TE(W.span * 0.95), sg * W.span * 0.95);
    const le0 = f.at(G.aw, sg * Math.min(fw, W.span * 0.15));
    const le1 = f.at(G.LE(W.span * 0.95), sg * W.span * 0.95);
    const zAtP = (q: P2) => {
      const lb = Math.abs((q[0] - nx) * -Math.sin(ang) + (q[1] - ny) * Math.cos(ang));
      const t = Math.min(1, lb / W.span);
      return G.wingZ(lb) + G.thRoot + (thT - G.thRoot) * t + 0.01;
    };
    const flap = [te0, te1, lerpP(te1, le1, 0.28), lerpP(te0, le0, 0.24)];
    const flapTop = flap.map((q) => [q[0], q[1], zAtP(q)] as P3);
    if (skin) tone(0.13, (c) => s.poly(flapTop, c));
    else s.poly(flapTop, shade(P.wing, 0.88));
    if (!light) {
      const slat = [le0, le1, lerpP(le1, te1, 0.1), lerpP(le0, te0, 0.08)];
      const slatTop = slat.map((q) => [q[0], q[1], zAtP(q)] as P3);
      if (skin) tone(-0.25, (c) => s.poly(slatTop, c));
      else s.poly(slatTop, mix(P.wing, [255, 255, 255], 0.25));
      // Flap track fairings.
      if (k >= 5) for (const t of [0.3, 0.55, 0.78]) {
        const q = lerpP(te0, te1, t);
        s.px(q[0], q[1], zAtP(q) - G.thRoot, px, px * 2, shade(P.wing, 0.7));
      }
    }
    const [tx, ty] = f.at(G.LE(W.span) + G.ct * 0.4, sg * W.span);
    if (k >= 2) s.px(tx, ty, zt + 0.2, px, px, sg > 0 ? [230, 60, 50] : [60, 200, 90]); // red left, green right
    if (W.winglets) {
      const a0 = G.LE(W.span) + G.ct * 0.15;
      const c2: P2[] = [f.at(a0, sg * (W.span - 0.05)), f.at(a0 + G.ct * 0.8, sg * (W.span - 0.05)), f.at(a0 + G.ct * 0.8, sg * (W.span + 0.08)), f.at(a0, sg * (W.span + 0.08))];
      slab(s, c2, [zt, zt, zt, zt], [1.1 + W.span * 0.03, 0.9, 0.9, 1.1 + W.span * 0.03], P.fin);
    }
    if (W.biplane) {
      const zU = z0 + fh + 0.85;
      slab(s, wingHalf(sg), [zU, zU, zU, zU], [0.18, 0.18, 0.18, 0.18], P.wing);
      if (skin) drawWingSkin(s, f, m, G, skin, sg, wingHalf(sg), () => zU + 0.18);
      for (const t of [0.15, 0.7]) {
        const [x, y] = f.at(G.aw + W.chord * t, sg * W.span * 0.65);
        s.cube(x - 0.06, y - 0.06, x + 0.06, y + 0.06, zr + 0.1, zU, [90, 90, 90]);
      }
    }
  };

  /* ---- Engines ---- */
  const engTube = (e: (typeof G.engines)[number]) => {
    const len = e.a1 - e.a0;
    const rAt = (a: number) => {
      const t = (a - e.a0) / len;
      if (e.kind === "prop") return e.r * (t < 0.15 ? 0.7 + 2 * t : t > 0.6 ? 1 - (t - 0.6) * 1.6 : 1);
      return e.r * (t < 0.25 ? 0.9 + 0.4 * t : t > 0.7 ? 1 - (t - 0.7) * 1.3 : 1);
    };
    const as = Array.from({ length: 9 }, (_, i) => e.a0 + (len * i) / 8);
    const halfW = (a: number, z: number) => {
      const r = rAt(a);
      const d = Math.abs(z - e.zc) / r;
      return d >= 1 ? 0 : r * Math.sqrt(1 - d * d);
    };
    tube(s, f, as, e.b, e.zc - e.r, e.zc + e.r, Math.max(3, Math.min(6, Math.round((e.r * 2 * k) / 3))), halfW, (t) => {
      const c = skin?.engines.c2 ? mix(P.engine, hex(skin.engines.c2), t) : P.engine;
      return t > 0.75 ? mix(c, [255, 255, 255], 0.25) : t < 0.25 ? shade(c, 0.78) : c;
    });
    if (e.kind !== "prop" && k >= 4) {
      // Polished intake lip.
      const lip = (a: number, z: number) => (a <= e.a0 + len * 0.12 ? halfW(a, z) * 1.01 : 0);
      tube(s, f, [e.a0, e.a0 + len * 0.06, e.a0 + len * 0.12], e.b, e.zc - e.r, e.zc + e.r, 3, lip, (t) => (t > 0.6 ? [236, 238, 242] : [196, 200, 206]));
    }
    // Exhaust at the back (seen from behind), dark intake at the front.
    const back = f.at(e.a1, e.b);
    const frontP = f.at(e.a0, e.b);
    const backVisible = depth(back) > depth(frontP);
    if (e.kind !== "prop") {
      if (backVisible) {
        const [x, y] = f.at(e.a1 + 0.02, e.b);
        s.px(x, y, e.zc, Math.max(1, Math.round(e.r * k * 0.6)), Math.max(1, Math.round(e.r * k * 0.6)), [62, 64, 72]);
      } else {
        const [x, y] = f.at(e.a0 - 0.02, e.b);
        s.px(x, y, e.zc, Math.max(1, Math.round(e.r * k * 1.3)), Math.max(1, Math.round(e.r * k * 1.3)), [30, 34, 42]);
        s.px(x, y, e.zc, Math.max(1, Math.round(e.r * k * 0.4)), Math.max(1, Math.round(e.r * k * 0.4)), [120, 124, 132]);
      }
    }
  };
  const pylon = (e: (typeof G.engines)[number]) => {
    if (e.kind === "jet") {
      const wzb = G.wingZ(e.b);
      const c: P2[] = [f.at(e.a0 + (e.a1 - e.a0) * 0.3, e.b - 0.07), f.at(G.LE(e.b) + 0.5, e.b - 0.07), f.at(G.LE(e.b) + 0.5, e.b + 0.07), f.at(e.a0 + (e.a1 - e.a0) * 0.3, e.b + 0.07)];
      slab(s, c, [e.zc, e.zc, e.zc, e.zc], [wzb - e.zc + 0.05, wzb - e.zc + 0.05, wzb - e.zc + 0.05, wzb - e.zc + 0.05], P.engine);
    } else if (e.kind === "rear") {
      const sg = Math.sign(e.b);
      const a0 = e.a0 + (e.a1 - e.a0) * 0.3;
      const a1 = e.a0 + (e.a1 - e.a0) * 0.75;
      const c: P2[] = [f.at(a0, sg * w(a0) * 0.8), f.at(a1, sg * w(a1) * 0.8), f.at(a1, e.b - sg * e.r * 0.8), f.at(a0, e.b - sg * e.r * 0.8)];
      slab(s, c, [e.zc - 0.08, e.zc - 0.08, e.zc - 0.08, e.zc - 0.08], [0.16, 0.16, 0.16, 0.16], P.engine);
    }
  };
  const propeller = (a: number, b: number, zc: number, R: number, spin: number) => {
    const blade: RGB = [52, 52, 56];
    for (let i = 0; i < (light ? 2 : 4); i++) {
      const th = spin + (i * Math.PI * 2) / (light ? 2 : 4);
      const cb = Math.cos(th);
      const cz = Math.sin(th);
      const wB = 0.09;
      quad([P3(a, b + cb * 0.15 - cz * wB, zc + cz * 0.15 + cb * wB), P3(a, b + cb * R - cz * wB * 0.6, zc + cz * R + cb * wB * 0.6), P3(a, b + cb * R + cz * wB * 0.6, zc + cz * R - cb * wB * 0.6), P3(a, b + cb * 0.15 + cz * wB, zc + cz * 0.15 - cb * wB)], blade);
    }
    // Spinner.
    const sp = (aa: number, z: number) => (z >= -0.2 && z <= 0.2 ? 0.2 * (1 - (a - aa) / 0.35) : 0);
    tube(s, f, [a - 0.35, a - 0.2, a - 0.05, a + 0.1], b, zc - 0.2, zc + 0.2, 3, (aa, z) => Math.max(0, sp(aa, z - zc) * Math.sqrt(Math.max(0, 1 - ((z - zc) / 0.2) ** 2))), () => (painted ? P.stripe : [130, 130, 130]));
  };
  const drawEngine = (e: (typeof G.engines)[number]) => {
    if (!has(8)) return;
    if (!want(e.kind === "rear" || e.kind === "top" || e.kind === "nozzle" ? "body" : (`eng${sideName(e.b)}` as PlanePart))) return;
    if (e.kind === "jet" || e.kind === "prop") {
      const sg = e.b > 0 ? 1 : -1;
      if (!has(wingStep(sg))) return;
    } else if (!has(4)) return;
    if (e.kind === "prop") {
      // The propeller is at the front of the nacelle: when the front faces away
      // from us the nacelle hides its lower blades, so draw the propeller first.
      const R = Math.min(1.35, W.span * 0.2);
      const away = depth(f.at(e.a0, e.b)) < depth(f.at(e.a1, e.b));
      if (away) propeller(e.a0 - 0.05, e.b, e.zc, R, 0.6);
      engTube(e);
      if (!away) propeller(e.a0 - 0.05, e.b, e.zc, R, 0.6);
      return;
    }
    if (e.kind === "jet") {
      engTube(e);
      pylon(e);
    } else if (e.kind === "rear") {
      pylon(e);
      engTube(e);
    } else if (e.kind === "nozzle") {
      const keep = P.engine;
      P.engine = [92, 94, 100];
      engTube(e);
      P.engine = keep;
    } else engTube(e);
  };
  const enginesOn = (side: number) => G.engines.filter((e) => (e.kind === "top" ? false : Math.sign(e.b) === side));

  /* ---- Tail ---- */
  const S = G.stab;
  const stabHalf = (sg: number): P2[] => {
    const rb = sg === near && m.tail !== "t" ? Math.max(0, hw(S.a0 + S.chord / 2, S.z + 0.14) - 0.03) : 0;
    const t = rb / S.span;
    return [f.at(S.a0 + S.sweep * rb, sg * rb), f.at(S.a0 + S.sweep * S.span, sg * S.span), f.at(S.a0 + S.sweep * S.span + S.chord * 0.5, sg * S.span), f.at(S.a0 + S.sweep * rb + S.chord * (1 - 0.5 * t), sg * rb)];
  };
  const drawStab = (sg: number) => {
    if (S.span <= 0) return;
    if (!has(7) || !has(4) || !want(`stab${sideName(sg)}` as PlanePart)) return;
    const zt = S.z + (m.tail === "t" ? 0 : S.span * 0.05);
    slab(s, stabHalf(sg), [S.z, zt, zt, S.z], [0.14, 0.08, 0.08, 0.14], m.tail === "t" ? P.fin : P.wing);
    if (k >= 4) {
      const e0 = f.at(S.a0 + S.chord, sg * 0.2);
      const e1 = f.at(S.a0 + S.sweep * S.span + S.chord * 0.5, sg * S.span * 0.92);
      const e2 = f.at(S.a0 + S.sweep * S.span + S.chord * 0.35, sg * S.span * 0.92);
      const e3 = f.at(S.a0 + S.chord * 0.72, sg * 0.2);
      s.poly([[...e0, S.z + 0.15], [...e1, zt + 0.09], [...e2, zt + 0.09], [...e3, S.z + 0.15]] as P3[], shade(m.tail === "t" ? P.fin : P.wing, 0.86));
    }
  };
  const F = G.fin;
  const drawFin = () => {
    if (!has(7) || !has(4) || !want("fin")) return;
    // Far fin first, then the near one (twin-tail fighters).
    const order = [...G.fins].sort((p, q) => depth(f.at(0, p)) - depth(f.at(0, q)));
    order.forEach((fb, i) => drawOneFin(fb, i === order.length - 1));
  };
  const drawOneFin = (fb: number, logo: boolean) => {
    const bN = near * 0.14;
    const P3 = (a: number, b: number, z: number): P3 => [...f.at(a, b + fb), z] as P3;
    const rootLE = F.rootLE;
    const rootTE = F.rootTE;
    const tipLE = rootLE + F.sweep;
    const tipTE = tipLE + F.tipChord;
    const zr = F.rootZ;
    const zt = zr + F.h;
    // Far side, top edge, then the near face (the one we see) with rudder and logo.
    quad([P3(rootLE, -bN, zr), P3(rootTE, -bN, zr), P3(tipTE, -bN, zt), P3(tipLE, -bN, zt)], shade(P.fin, 0.7));
    quad([P3(tipLE, -bN, zt), P3(tipTE, -bN, zt), P3(tipTE, bN, zt), P3(tipLE, bN, zt)], mix(P.fin, [255, 255, 255], 0.2));
    quad([P3(rootTE, -bN, zr), P3(rootTE, bN, zr), P3(tipTE, bN, zt), P3(tipTE, -bN, zt)], shade(P.fin, 0.78));
    quad([P3(rootLE, bN, zr), P3(rootTE, bN, zr), P3(tipTE, bN, zt), P3(tipLE, bN, zt)], P.fin);
    // Dorsal fillet running into the fin.
    quad([P3(rootLE - F.chord * 0.45, bN * 0.8, zr), P3(rootLE + 0.1, bN, zr), P3(rootLE + F.sweep * 0.25, bN, zr + F.h * 0.25)], P.fin);
    if (skin) drawFinSkin(s, m, G, skin, near, [P3(rootLE - F.chord * 0.45, bN, zr), P3(rootLE + F.sweep * 0.25, bN, zr + F.h * 0.25), P3(tipLE, bN, zt), P3(tipTE, bN, zt), P3(rootTE, bN, zr)], (a, z) => P3(a, bN, z));
    if (k >= 4) {
      const rt = 0.3;
      if (skin) tone(0.14, (c) => quad([P3(rootTE - F.chord * rt, bN * 1.01, zr + 0.1), P3(rootTE, bN * 1.01, zr + 0.1), P3(tipTE, bN * 1.01, zt - 0.05), P3(tipTE - F.tipChord * rt, bN * 1.01, zt - 0.05)], c));
      else quad([P3(rootTE - F.chord * rt, bN * 1.01, zr + 0.1), P3(rootTE - F.chord * rt + 0.05, bN * 1.01, zr + 0.1), P3(tipTE - F.tipChord * rt + 0.05, bN * 1.01, zt - 0.05), P3(tipTE - F.tipChord * rt, bN * 1.01, zt - 0.05)], shade(P.fin, 0.8));
    }
    if (painted && !skin && k >= 3 && logo) {
      if (lv.mil) {
        // Fin flash: the flag, painted on the fin itself. `u` 0–1 from its front edge to the rudder, `v` 0–1 up.
        const on = (u: number, v: number): P3 => {
          const le = rootLE + F.sweep * v;
          return P3(le + (rootTE + (tipTE - rootTE) * v - le) * u, bN * 1.03, zr + F.h * v);
        };
        const [u0, u1, v0, v1] = [0.2, 0.68, 0.34, 0.74];
        lv.mil.roundel.forEach((c, i) => {
          const [p, q] = [i / 3, (i + 1) / 3];
          const [a0, a1, b0, b1] = lv.mil!.flat ? [u0, u1, v1 - (v1 - v0) * q, v1 - (v1 - v0) * p] : [u0 + (u1 - u0) * p, u0 + (u1 - u0) * q, v0, v1];
          quad([on(a0, b0), on(a1, b0), on(a1, b1), on(a0, b1)], mix(hex(c), P.fin, FLAG_FADE));
        });
      } else {
        const [x, y] = s.p(...f.at((rootLE + rootTE + tipLE + tipTE) / 4 - F.chord * 0.08, fb + bN * 1.05), zr + F.h * 0.45);
        drawLogo(s.ctx, lv.airline.logo, x, y, Math.max(1.5, F.h * k * 0.23), hex(lv.colors.logo));
      }
    }
    if (k >= 2 && !m.military) {
      const [bx, by] = f.at(tipLE + F.tipChord * 0.5, fb);
      s.px(bx, by, zt + 0.08, px, px, [230, 60, 50]);
    }
  };

  /* ---- Fuselage ---- */
  const drawBody = () => {
    if (bodyEnd <= 0 || !want("body")) return;
    if (skin) return drawBodySkin(s, f, m, G, skin, near, lv.registration);
    const as = samples.filter((a) => a < bodyEnd - 0.01).concat([bodyEnd]);
    const n = Math.max(4, Math.min(11, Math.round((fh * k) / 2.6)));
    tube(s, f, as, 0, z0, z0 + fh + G.P.humpH, n + (G.P.humpH > 0 ? 3 : 0), hw, (t) => {
      const tz = t * (fh + G.P.humpH) / fh;
      const c = tz < belt ? P.belly : P.body;
      return t > 0.7 ? mix(c, [255, 255, 255], (t - 0.7) * 0.6) : t < 0.2 ? shade(c, 0.9) : c;
    });
    if (!has(4)) {
      const [cx, cy] = f.at(bodyEnd, 0);
      s.px(cx, cy, z0 + fh * 0.5, Math.max(1, Math.round(fw * k)), Math.max(1, Math.round(fh * k * 0.6)), [70, 74, 82]);
    }
  };
  // Point on the visible side of the body at (a, z).
  const surf = (a: number, z: number, out = 0.02): P2 => f.at(a, near * (hw(a, z) + out));
  const band = (a0: number, a1: number, zl: number, zh: number, c: RGB) => {
    const as = [a0, ...samples.filter((a) => a > a0 && a < a1), a1].filter((a) => a <= bodyEnd);
    if (as.length < 2) return;
    const topL = as.filter((a) => hw(a, zh) > 0.02).map((a) => [...surf(a, zh), zh] as P3);
    const botL = as.filter((a) => hw(a, zl) > 0.02).map((a) => [...surf(a, zl), zl] as P3);
    if (topL.length < 2 || botL.length < 2) return;
    s.poly([...topL, ...botL.reverse()], c);
  };
  const rect = (a0: number, a1: number, zl: number, zh: number, c: RGB) => {
    const za = (zl + zh) / 2;
    if (hw((a0 + a1) / 2, za) <= 0.02 || a1 > bodyEnd) return;
    s.poly([[...surf(a0, zl), zl], [...surf(a1, zl), zl], [...surf(a1, zh), zh], [...surf(a0, zh), zh]] as P3[], c);
  };

  const drawPaint = () => {
    if (bodyEnd <= 0 || opts.building || !want("body")) return;
    const zz = (t: number) => z0 + fh * t;
    if (painted && !lv.mil && !skin) {
      const c0 = dd ? 0.24 : light ? 0.42 : 0.38;
      band(nose * 0.4, L - G.P.tailT * 0.25, zz(c0), zz(c0 + 0.07), P.stripe);
      band(nose * 0.7, L - G.P.tailT * 0.4, zz(c0 + 0.07), zz(c0 + 0.11), P.stripe2);
      // Tail cone in the fin colour on airliners.
      if (!light) band(L - G.P.tailT * 0.45, L, zz(0.62), zz(1), shade(P.fin, 1));
    }
    if (has(9)) {
      // Cockpit glazing: windscreen on the nose, side windows behind it.
      if (m.canopy || m.fighter) {
        // The bubble canopy is drawn on top (drawExtras).
      } else if (light) {
        band(nose * 0.95, nose + L * 0.12, zz(0.62), zz(0.9), [44, 60, 86]);
        band(nose + L * 0.13, nose + L * 0.3, zz(0.6), zz(0.88), [52, 70, 98]);
      } else {
        const cz0 = dd ? 0.5 : m.hump ? 0.98 : 0.62;
        band(nose * 0.42, nose * 0.62, zz(cz0), zz(cz0 + 0.14), [28, 36, 52]);
        band(nose * 0.66, nose * 0.9, zz(cz0 + 0.01), zz(cz0 + 0.12), [28, 36, 52]);
      }
      // Cabin windows: one pixel each, spaced so they read at any zoom.
      if (m.windows !== false && !light && !m.fighter) {
        const rows = dd ? [0.44, 0.8] : [0.62];
        const wpx = Math.max(1, Math.round(k * 0.13));
        const whp = Math.max(1, Math.round(k * 0.19));
        const scr = Math.hypot(...([0, 1].map((i) => s.p(...f.at(1, 0), 0)[i] - s.p(...f.at(0, 0), 0)[i]) as P2));
        const step = Math.max(wpx + 1, Math.round(k * 0.46)) / Math.max(0.5, scr);
        const skip = planeDoors(m).all;
        for (const row of rows)
          for (let a = row > 0.7 ? nose * 1.15 : nose + 0.55; a < Math.min(bodyEnd, L - G.P.tailT * 0.55); a += step) {
            if (skip.some((d) => Math.abs(d.a - a) < 0.32)) continue;
            const [x, y] = surf(a, zz(row));
            s.px(x, y, zz(row), wpx, whp, C.window);
          }
      }
      if (m.hump && k >= 4) {
        const wpx = Math.max(1, Math.round(k * 0.13));
        const zr = z0 + fh * 1.12;
        for (let a = nose * 1.2; a < G.P.nose + L * m.hump - 0.3; a += Math.max(0.45, 2.6 / k)) {
          const [x, y] = surf(a, zr);
          s.px(x, y, zr, wpx, Math.max(1, Math.round(k * 0.16)), C.window);
        }
      }
      // Doors (same spots as the gate uses), overwing exits on narrowbodies.
      if (k >= 5 && !light && !m.fighter && (m.windows !== false || m.military)) {
        for (const d of planeDoors(m).all) {
          if (skin) {
            tone(0.38, (c) => {
              rect(d.a - 0.2, d.a - 0.16, d.sill, d.top, c);
              rect(d.a + 0.16, d.a + 0.2, d.sill, d.top, c);
              rect(d.a - 0.16, d.a + 0.16, d.top - 0.05, d.top, c);
              rect(d.a - 0.16, d.a + 0.16, d.sill, d.sill + 0.05, c);
            });
            tone(-0.12, (c) => rect(d.a - 0.16, d.a + 0.16, d.sill + 0.05, d.top - 0.05, c));
            continue;
          }
          rect(d.a - 0.22, d.a + 0.22, d.sill, d.top, shade(P.body, 0.68));
          rect(d.a - 0.16, d.a + 0.16, d.sill + 0.05, d.top - 0.05, mix(P.body, [255, 255, 255], 0.15));
          rect(d.a + 0.06, d.a + 0.12, d.sill + (d.top - d.sill) * 0.45, d.sill + (d.top - d.sill) * 0.52, shade(P.body, 0.6));
        }
        if (!isWide(m)) for (const a of [L * 0.385, L * 0.415]) skin ? tone(0.2, (c) => rect(a - 0.1, a + 0.1, zz(0.5), zz(0.72), c)) : rect(a - 0.1, a + 0.1, zz(0.5), zz(0.72), shade(P.body, 0.75));
      } else if (k >= 5 && light && !m.canopy) {
        const d = planeDoors(m).main[0];
        if (skin) tone(0.2, (c) => rect(d.a - 0.35, d.a + 0.35, d.sill + 0.05, d.top - 0.05, c));
        else rect(d.a - 0.35, d.a + 0.35, d.sill + 0.05, d.top - 0.05, shade(P.body, 0.75));
      }
      if (!light && !m.fighter && k >= 6) {
        // Cargo door outline low on the body, and the belly antenna.
        const cg = planeDoors(m).cargo;
        if (skin) tone(0.2, (c) => rect(cg.fwd - 0.3, cg.fwd + 0.3, zz(0.1), zz(0.32), c));
        else rect(cg.fwd - 0.3, cg.fwd + 0.3, zz(0.1), zz(0.32), shade(P.belly, 0.78));
      }
    }
    if (painted && has(4) && !opts.only && !opts.noText) {
      // Titles above the windows, registration on the rear body.
      const pA = s.p(...f.at(L * 0.3, near * fw), z0);
      const pB = s.p(...f.at(L * 0.7, near * fw), z0);
      const dx = pB[0] - pA[0];
      const slope = Math.abs(dx) > 0.5 ? (pB[1] - pA[1]) / dx : 0;
      const lenPx = Math.abs(dx);
      const sideH = fh * k;
      if (Math.abs(dx) > 8) {
        const g = Math.max(1, Math.floor((sideH * 0.22) / 5));
        const rs = textSize(lv.registration, g);
        if (!(skin && k >= 14) && rs.w < lenPx * 0.3 && rs.h <= sideH * 0.35) {
          const aR = L - G.P.tailT * 0.55 - (rs.w / 2 / Math.max(1, lenPx)) * L * 0.4;
          const zR = zz(dd ? 0.18 : light ? 0.55 : 0.26);
          const [x, y] = s.p(...surf(aR, zR, 0.03), zR);
          drawText(s.ctx, lv.registration, x, y, painted ? shade(P.belly, 0.35) : C.outline, g, slope);
        }
        const g2 = Math.max(1, Math.floor((sideH * 0.28) / 5));
        const ts = textSize(lv.airline.short, g2);
        if (!skin && !light && ts.w < lenPx * 0.5 && ts.h <= sideH * 0.3) {
          const zT = zz(dd ? 0.93 : 0.84);
          const [x, y] = s.p(...surf(L * 0.4, zT, 0.03), zT);
          drawText(s.ctx, lv.airline.short, x, y, hex(lv.colors.text), g2, slope);
        }
      }
    }
  };

  /* ---- Belly fairing (wing-to-body) on airliners ---- */
  const drawFairing = () => {
    if (!want("body") || light || bodyEnd < G.aw + W.chord) return;
    const a0 = G.aw - 0.6;
    const a1 = G.aw + W.chord + 0.5;
    const as = Array.from({ length: 7 }, (_, i) => a0 + ((a1 - a0) * i) / 6);
    const fz0 = z0 - 0.12;
    const fz1 = z0 + fh * 0.3;
    tube(s, f, as, 0, fz0, fz1, 3, (a, z) => {
      const t = (a - a0) / (a1 - a0);
      const e = Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
      const d = Math.abs((z - (fz0 + fz1) / 2) / ((fz1 - fz0) / 2));
      return d >= 1 ? 0 : fw * 0.86 * Math.sqrt(e) * Math.sqrt(1 - d * d);
    }, () => shade(P.belly, 0.95));
  };

  /* ---- Canopy, radar dome ---- */
  const drawExtras = () => {
    if (!want("body") || bodyEnd < L * 0.5) return;
    if (m.canopy && has(9)) {
      // Bubble canopy: a glass tube on top of the body, behind the nose.
      const c0 = m.fighter ? nose * 0.62 : light ? nose * 0.95 : nose;
      const c1 = m.fighter ? nose * 1.35 : light ? nose + L * 0.32 : nose + L * 0.2;
      const len = c1 - c0;
      const baseZ = (a: number) => G.P.top(a) - 0.06;
      const hgt = fh * (m.fighter ? 0.42 : 0.5);
      const zb = baseZ((c0 + c1) / 2);
      const as = Array.from({ length: 9 }, (_, i) => c0 + (len * i) / 8);
      const glass: RGB = [70, 104, 136];
      tube(s, f, as, 0, zb, zb + hgt, 4, (a, z) => {
        const t = (a - c0) / len;
        const prof = Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t))))) * (t < 0.5 ? 1 : 1 - (t - 0.5) * 0.6);
        const zt = zb + hgt * prof;
        if (z > zt) return 0;
        const d = (z - zb) / Math.max(0.01, zt - zb);
        return fw * 0.5 * Math.sqrt(Math.max(0, 1 - d * d)) * Math.min(1, prof * 1.6);
      }, (t) => (t > 0.6 ? [150, 190, 214] : glass));
      if (k >= 5) {
        const fa = c0 + len * 0.55;
        const [x, y] = f.at(fa, near * 0.02);
        s.px(x, y, zb + hgt * 0.75, Math.max(1, Math.round(k * 0.08)), Math.max(1, Math.round(k * 0.3)), [60, 64, 70]); // canopy frame
      }
    }
    if (m.rotodome && has(9)) {
      const ra = L * 0.6;
      const zr = G.P.top(ra) + fh * 0.55;
      const R = fw * 1.9;
      for (const db of [-0.35, 0.35]) {
        const [x, y] = f.at(ra, db * fw);
        s.cube(x - 0.07, y - 0.07, x + 0.07, y + 0.07, G.P.top(ra) - 0.1, zr, shade(P.body, 0.8));
      }
      const [cx, cy] = f.at(ra, 0);
      const ring: P2[] = Array.from({ length: 20 }, (_, i) => [cx + Math.cos((i / 20) * Math.PI * 2) * R, cy + Math.sin((i / 20) * Math.PI * 2) * R] as P2);
      s.prism(ring, zr, zr + 0.16, [70, 74, 80], [56, 60, 66], [46, 50, 56]);
      s.prism(ring, zr + 0.16, zr + 0.36, [226, 228, 230], [196, 198, 200], [170, 172, 176]);
      const inner: P2[] = ring.map(([x, y]) => [cx + (x - cx) * 0.62, cy + (y - cy) * 0.62] as P2);
      s.prism(inner, zr + 0.36, zr + 0.42, [214, 216, 218], [190, 192, 194], [170, 172, 176]);
    }
  };

  /* ---- The gift express: snow on the roof, a ribbon and a golden bow ---- */
  const drawGift = () => {
    if (m.holiday !== "winter" || !painted || !want("body")) return;
    const gold: RGB = [245, 200, 66];
    const at = L * 0.55;
    const z = z0 + fh;
    if (k >= 4) for (let a = nose + 0.1; a < t0 + 0.4; a += 1) if (Math.abs(a + 0.4 - at) > 0.7) pr(f.rect(a, a + 0.88, -fw * 0.42, fw * 0.42), z - 0.04, z + 0.1, [250, 252, 255]);
    // Ribbon around the body.
    band(at - 0.22, at + 0.22, z0 + 0.1, z - 0.05, gold);
    pr(f.rect(at - 0.22, at + 0.22, -fw * 0.75, fw * 0.75), z - 0.12, z + 0.08, gold);
    // Bow: two loops and a knot.
    for (const sg of [-near, near])
      for (let i = 0; i < 7; i++) {
        const q = (i / 6) * Math.PI;
        const b = sg * (0.25 + Math.sin(q * 0.5) * 0.95);
        const zb = z + 0.1 + Math.sin(q) * 0.75;
        pr(f.rect(at - 0.35, at + 0.35, b - 0.18, b + 0.18), zb, zb + 0.3, i % 2 ? gold : shade(gold, 0.92));
      }
    pr(f.rect(at - 0.3, at + 0.3, -0.3, 0.3), z + 0.08, z + 0.7, shade(gold, 0.9));
  };

  /* ---- Military paint: camouflage, roundels ---- */
  const drawMilitary = () => {
    if (!painted || !lv.mil || bodyEnd <= 0 || !want("body")) return;
    const camo = hex(lv.mil.camo);
    const zz = (t: number) => z0 + fh * t;
    // Camouflage blotches on the side of the body.
    if (lv.mil.kind !== "navy") {
      for (let i = 0; i < 7; i++) {
        const h1 = ((Math.sin((i + 1) * 12.9898 + L) * 43758.5453) % 1 + 1) % 1;
        const h2 = ((Math.sin((i + 1) * 78.233 + fh) * 12345.678) % 1 + 1) % 1;
        const a0 = nose * 0.8 + (L - nose * 0.8 - G.P.tailT * 0.4) * (i / 7) + h1 * 0.4;
        const a1 = a0 + L * (0.06 + h2 * 0.06);
        const zl = 0.45 + h2 * 0.25;
        band(a0, Math.min(a1, L - 0.3), zz(zl), zz(Math.min(0.98, zl + 0.22 + h1 * 0.15)), camo);
      }
    }
    // Roundel on the rear body and on the top of each wing, painted on the surface: it turns with the plane.
    const roundel = (at: (da: number, db: number) => P3, r: number) =>
      lv.mil!.roundel.forEach((c, ci) => {
        const rr = r * [1, 0.67, 0.34][ci];
        const ring = Array.from({ length: 28 }, (_, i) => at(Math.cos((i / 14) * Math.PI) * rr, Math.sin((i / 14) * Math.PI) * rr));
        s.poly(ring, mix(hex(c), P.body, FLAG_FADE));
      });
    if (k >= 3) {
      const ra = m.fighter ? L * 0.62 : L * 0.66;
      const zr = zz(0.55);
      if (hw(ra, zr) > 0.05) roundel((da, dz) => [...surf(ra + da, zr + dz, 0.03), zr + dz] as P3, fh * 0.24);
      lastRoundels = (sg: number) => {
        const bb = W.span * 0.7;
        const mid = (G.LE(bb) + G.TE(bb)) / 2;
        const r = Math.min((G.TE(bb) - G.LE(bb)) * 0.36, W.span * 0.16);
        roundel((da, db) => {
          const y = bb + db;
          return [...f.at(mid + da, sg * y), G.wingZ(y) + G.thRoot * (1 - 0.55 * (y / W.span)) + 0.02] as P3;
        }, r);
      };
    }
  };
  let lastRoundels: ((sg: number) => void) | null = null;

  /* ---- Order: far things first ---- */
  drawGear();
  const lowWing = W.mount === "low";
  const farEngines = enginesOn(-near);
  const nearEngines = enginesOn(near);
  const rearPods = G.engines.filter((e) => e.kind === "rear");
  const topEngine = G.engines.find((e) => e.kind === "top");
  const nozzles = G.engines.filter((e) => e.kind === "nozzle");
  if (lowWing) {
    farEngines.forEach(drawEngine);
    drawWing(-near);
  }
  if (m.tail !== "t") drawStab(-near);
  rearPods.filter((e) => Math.sign(e.b) === -near).forEach(drawEngine);
  const noseProp = () => {
    if (light && E.kind === "nose-prop" && has(8) && want("body")) propeller(-0.08, 0, z0 + fh * 0.42, Math.min(1.25, fh * 1.1), 1.2);
  };
  const noseAway = depth(f.at(0, 0)) < depth(f.at(L, 0));
  if (noseAway) noseProp();
  drawFairing();
  drawBody();
  drawPaint();
  drawMilitary();
  if (!noseAway) noseProp();
  rearPods.filter((e) => Math.sign(e.b) === near).forEach(drawEngine);
  if (topEngine) drawEngine(topEngine);
  nozzles.sort((p, q) => depth(f.at(0, p.b)) - depth(f.at(0, q.b))).forEach(drawEngine);
  drawExtras();
  drawGift();
  drawFin();
  if (m.tail === "t") {
    drawStab(-near);
    drawStab(near);
  } else drawStab(near);
  if (lowWing) {
    nearEngines.forEach(drawEngine);
    drawWing(near);
  } else {
    farEngines.forEach(drawEngine);
    drawWing(-near);
    nearEngines.forEach(drawEngine);
    drawWing(near);
  }
}
