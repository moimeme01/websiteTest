/**
 * Focus mode scene: the hangar where this week's plane is assembled.
 *
 * Inside: the plane on its jig, a gantry crane lowering the next piece (it
 * comes down as you study through the hour), workers, a forklift and racks.
 * Outside: the finished plane of your current class at its stand, the
 * terminal with passengers behind the glass, ground vehicles, and a runway
 * where planes take off now and then.
 */
import { drawRoofPanel, type PanelPlace, type RoofPanel } from "./roof-panel";
import { PLANE_MODELS } from "@/config/plane-models";
import { liveryFor } from "@/config/airlines";
import type { WarTag } from "./war";
import {
  C,
  Iso,
  PART_COUNT,
  drawBlueprint,
  drawCone,
  drawPerson,
  drawPlane,
  drawPlaneOutlined,
  drawCastShadow,
  drawText,
  frame,
  getModel,
  hash,
  hiResRender,
  mix,
  planeBox,
  shade,
  snapAlpha,
  withOutline,
  type P2,
  type RGB,
  withPalette,
} from "./iso";

export type HangarScene = {
  status: "building" | "parked" | "closed";
  /** Plane being assembled. */
  model: string | null;
  size: number;
  /** Parts done (0–10) and progress (0–1) of the piece on the crane. */
  parts: number;
  pieceFrac: number;
  /** Finished plane of the current class, parked outside. */
  ready: string | null;
  /** Week key, for liveries. */
  seed: string;
  /** Blocus week: military paint and hangar. */
  war?: WarTag | null;
  /** Course and activity, on the sign on the terminal roof. */
  panel?: RoofPanel | null;
};

const SX = 64;
const SY = 46;
export const HANGAR_K = 7;
const PAD = 12;
const TOP = 150;
export const HANGAR_W = Math.ceil((SX + SY) * HANGAR_K) + PAD * 2;
export const HANGAR_H = Math.ceil(((SX + SY) / 2) * HANGAR_K) + TOP + 24;

/** The sign on the roof of the terminal. */
const PANEL: PanelPlace = { axis: "x", from: 40.1, width: 17.6, front: 7.2, roof: 7.25, height: 5.2 };
/** Its box on the picture, as fractions of the picture: the button over it (HangarCanvas). */
export const PANEL_BOX = (() => {
  const u = (x: number) => ((x - PANEL.front + SY) * HANGAR_K + PAD) / HANGAR_W;
  const v = (x: number, z: number) => (TOP + ((x + PANEL.front) / 2 - z) * HANGAR_K) / HANGAR_H;
  const top = v(PANEL.from, PANEL.roof + PANEL.height + 1.1);
  return { left: u(PANEL.from), top, width: u(PANEL.from + PANEL.width) - u(PANEL.from), height: v(PANEL.from + PANEL.width, PANEL.roof) - top };
})();

// Hangar box.
const HX0 = 3, HX1 = 33, HY0 = 3, HY1 = 31, HH = 13;
let WALL: RGB = [120, 140, 162];
const FLOOR: RGB = [200, 202, 198];
const VEST: RGB[] = [[250, 140, 40], [240, 210, 50], [250, 140, 40], [90, 200, 120]];
const ALL_MODELS = Object.values(PLANE_MODELS).flat();

const tri = (x: number) => 1 - Math.abs(((x % 2) + 2) % 2 - 1); // 0..1..0 ping-pong

export function renderHangar(canvas: HTMLCanvasElement, scene: HangarScene, t = 0, scale = 1) {
  hiResRender(canvas, HANGAR_W, HANGAR_H, scale, (base) => {
    // War mode: an olive-drab military hangar.
    WALL = scene.war ? [104, 112, 80] : [120, 140, 162];
    withPalette(!!scene.war, () => drawHangar(base, scene, t));
  });
}

function drawHangar(canvas: HTMLCanvasElement, scene: HangarScene, t: number) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, HANGAR_W, HANGAR_H);
  const k = HANGAR_K;
  const s = new Iso(ctx, SY * k + PAD, TOP, k);
  const building = scene.status === "building";
  const frameNo = Math.floor(t * 8);

  /* ---- Ground: grass edge, apron, runway ---- */
  s.box(0, 0, SX, SY, -2, 0, C.grass, C.grassL, C.grassR);
  s.flat([[0.8, 0.8], [SX - 0.8, 0.8], [SX - 0.8, 36], [0.8, 36]], 0.01, C.tarmac);
  for (let i = 0; i < 420; i++) s.px(1 + hash(`a${i}`) * (SX - 2), 1 + hash(`b${i}`) * 34, 0.02, 1 + (i % 2), 1, C.tarmacD);
  // Runway along the front, with centre line and edge lights chasing.
  s.flat([[0, 38], [SX, 38], [SX, 45], [0, 45]], 0.02, C.runway);
  for (let x = 1; x < SX; x += 5) s.flat([[x, 41.2], [x + 2.6, 41.2], [x + 2.6, 41.8], [x, 41.8]], 0.03, C.white);
  for (let i = 0; i < 16; i++) {
    const x = 2 + i * 4;
    const on = (frameNo + 16 - i) % 16 < 2;
    s.px(x, 37.7, 0.1, 2, 2, on ? [255, 250, 200] : [200, 170, 90]);
    s.px(x, 45.3, 0.1, 2, 2, on ? [255, 250, 200] : [200, 170, 90]);
  }
  // Taxi line from the hangar door to the runway, stand markings outside.
  s.flat([[HX1, 16.8], [46, 16.8], [46, 17.2], [HX1, 17.2]], 0.03, C.stand);
  s.flat([[45.8, 9], [46.2, 9], [46.2, 37], [45.8, 37]], 0.03, C.stand);
  s.flat([[41, 9.4], [51, 9.4], [51, 9.8], [41, 9.8]], 0.03, C.stand);

  /* ---- Terminal with passengers behind the glass (back right) ---- */
  const TX0 = 38, TX1 = 63, TY0 = 0.8, TY1 = 8;
  s.box(TX0, TY0, TX1, TY1, 0, 1.4, C.term, C.termL, C.termR);
  s.box(TX0, TY0, TX1, TY1 - 0.1, 1.4, 5.6, C.glass, C.glassL, C.glassR);
  s.box(TX0, TY0, TX1, TY1, 5.6, 7.2, C.term, C.termL, C.termR);
  for (let x = TX0 + 1.5; x < TX1; x += 2.5) s.box(x - 0.12, TY1 - 0.15, x + 0.12, TY1 + 0.05, 1.4, 5.6, [210, 214, 220], [190, 194, 200], [170, 174, 180]);
  // Passengers walking along the concourse (drawn on the glass).
  for (let i = 0; i < 11; i++) {
    const speed = 0.6 + hash(`ps${i}`) * 0.8;
    const dir = i % 2 ? 1 : -1;
    const span = TX1 - TX0 - 2;
    let x = (hash(`p${i}`) * span + dir * t * speed) % span;
    if (x < 0) x += span;
    const shirt = mix([60, 80, 140], [230, 120, 80], hash(`c${i}`));
    drawPerson(s, TX0 + 1 + x, TY1 - 0.05, 1.5, shirt, frameNo + i, 1.5);
    if (i % 4 === 0) s.px(TX0 + 1 + x + dir * 0.4, TY1 - 0.05, 1.8, 2, 2, [70, 70, 80]); // suitcase
  }
  s.flat([[TX0 + 2, TY0 + 1], [TX1 - 2, TY0 + 1], [TX1 - 2, TY1 - 1], [TX0 + 2, TY1 - 1]], 7.25, C.termL);
  for (const x of [TX0 + 4, TX0 + 9]) s.cube(x, TY0 + 2, x + 2, TY0 + 4, 7.2, 8.2, [180, 184, 190]);
  {
    const [u, v] = s.p((TX0 + TX1) / 2, TY1, 6.4);
    drawText(ctx, "TERMINAL 1 · DEPARTURES", u, v, [40, 52, 74], 1, 0.5);
  }
  if (scene.panel) drawRoofPanel(s, PANEL, scene.panel, t);
  // Control tower.
  s.prism([[60, 3], [62, 3], [62, 5], [60, 5]], 7.2, 22, [226, 226, 220], [198, 198, 192], [168, 168, 162]);
  s.box(59, 2, 63, 6, 22, 25, C.glass, C.glassL, C.glassR);
  s.box(58.6, 1.6, 63.4, 6.4, 25, 26, [90, 95, 105], [70, 74, 82], [60, 64, 70]);
  if (frameNo % 12 < 6) s.px(61, 4, 27.4, 2, 2, [255, 70, 60]);

  /* ---- Hangar: back walls and racks ---- */
  s.box(HX0 - 1, HY0 - 1, HX1, HY0, 0, HH, WALL, shade(WALL, 0.92), shade(WALL, 0.78));
  s.box(HX0 - 1, HY0, HX0, HY1, 0, HH, WALL, shade(WALL, 0.92), shade(WALL, 0.78));
  // Corrugated ribs and a high window strip.
  for (let x = HX0 + 1; x < HX1; x += 1.2) s.poly([[x, HY0, 0.2], [x + 0.12, HY0, 0.2], [x + 0.12, HY0, HH - 0.2], [x, HY0, HH - 0.2]], shade(WALL, 1.08));
  for (let y = HY0 + 1; y < HY1; y += 1.2) s.poly([[HX0, y, 0.2], [HX0, y + 0.12, 0.2], [HX0, y + 0.12, HH - 0.2], [HX0, y, HH - 0.2]], shade(WALL, 0.84));
  s.poly([[HX0 + 1, HY0, 9.4], [HX1 - 1, HY0, 9.4], [HX1 - 1, HY0, 11.2], [HX0 + 1, HY0, 11.2]], [176, 214, 240]);
  s.poly([[HX0, HY0 + 1, 9.4], [HX0, HY1 - 1, 9.4], [HX0, HY1 - 1, 11.2], [HX0, HY0 + 1, 11.2]], [150, 190, 220]);
  {
    const [u, v] = s.p(HX0, HY0 + 8, 8.2);
    drawText(ctx, "HANGAR 1", u, v, [245, 245, 240], 2, -0.5);
  }
  // Parts racks along the left wall.
  for (let y = HY0 + 2; y < HY1 - 4; y += 6) {
    for (const z of [0, 2, 4]) s.cube(HX0 + 0.1, y, HX0 + 2, y + 4.6, z + 1.7, z + 2, [200, 120, 60]);
    for (const yy of [y, y + 4.4]) s.cube(HX0 + 0.1, yy, HX0 + 0.4, yy + 0.2, 0, 6, [70, 76, 90]);
    for (const z of [0, 2, 4])
      for (let j = 0; j < 2; j++) if (hash(`r${y}${z}${j}`) > 0.3) s.cube(HX0 + 0.4, y + 0.4 + j * 2.1, HX0 + 1.8, y + 2.1 + j * 2.1, z, z + 1.6, j ? [196, 150, 96] : [120, 160, 200]);
  }

  /* ---- Hangar floor ---- */
  s.flat([[HX0, HY0], [HX1, HY0], [HX1, HY1], [HX0, HY1]], 0.04, FLOOR);
  for (let x = HX0 + 5; x < HX1; x += 5) s.flat([[x, HY0], [x + 0.08, HY0], [x + 0.08, HY1], [x, HY1]], 0.05, [186, 188, 184]);
  for (let y = HY0 + 5; y < HY1; y += 5) s.flat([[HX0, y], [HX1, y], [HX1, y + 0.08], [HX0, y + 0.08]], 0.05, [186, 188, 184]);
  // Yellow safety box around the work area.
  const box = (x0: number, y0: number, x1: number, y1: number, c: RGB) => {
    s.flat([[x0, y0], [x1, y0], [x1, y0 + 0.25], [x0, y0 + 0.25]], 0.06, c);
    s.flat([[x0, y1 - 0.25], [x1, y1 - 0.25], [x1, y1], [x0, y1]], 0.06, c);
    s.flat([[x0, y0], [x0 + 0.25, y0], [x0 + 0.25, y1], [x0, y1]], 0.06, c);
    s.flat([[x1 - 0.25, y0], [x1, y0], [x1, y1], [x1 - 0.25, y1]], 0.06, c);
  };
  box(HX0 + 3, HY0 + 1.5, HX1 - 1.5, HY1 - 1.5, [236, 190, 50]);

  // The plane on the stand, drawn at a bigger scale so it fills the hangar.
  const model = scene.model ? getModel(scene.model, scene.size) : null;
  const PS = model ? Math.min(2.2, 23 / model.length, 24 / (model.wing.span * 2 + 1)) : 1;
  const sp = new Iso(ctx, s.ox, s.oy, k * PS);
  const cx = (HX0 + 3 + HX1 - 1.5) / 2;
  const cy = (HY0 + HY1) / 2;
  const pnx = model ? (cx + (model.length * PS) / 2) / PS : 0;
  const pny = cy / PS;
  const ang = Math.PI; // nose to the door (+x), drawn with the nose at pnx
  const parts = building ? scene.parts : PART_COUNT;
  const f = frame(pnx, pny, ang);

  // Workers: some behind the plane, some in front.
  type Walker = { x: number; y: number; vest: RGB; near: boolean };
  const walkers: Walker[] = [];
  if (scene.status !== "closed") {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const r = hash(`w${i}`);
      const sp2 = 0.12 + r * 0.12;
      const p = tri(t * sp2 + r * 2);
      const far = i % 2 === 0;
      const y = far ? HY0 + 2 + r * 3 : HY1 - 2.5 - r * 3;
      const x = HX0 + 4 + p * (HX1 - HX0 - 8);
      walkers.push({ x, y, vest: VEST[i % VEST.length], near: !far });
    }
  }
  for (const w of walkers.filter((w) => !w.near)) drawPerson(s, w.x, w.y, 0.05, w.vest, frameNo + Math.round(w.x), 1.6);

  if (model && scene.status !== "closed") {
    if (building && parts < PART_COUNT) drawBlueprint(sp, pnx, pny, ang, model, [168, 196, 222]);
    // Jig stands under the fuselage and wings.
    if (building) {
      const jz = (model.engines.kind === "nose-prop" ? 0.7 : 1.1) * PS;
      for (const a of [0.25, 0.55, 0.85]) {
        const [x, y] = f.at(model.length * a, 0);
        s.cube(x * PS - 0.5, y * PS - 0.5, x * PS + 0.5, y * PS + 0.5, 0, jz, [236, 190, 50]);
      }
    }
    drawPlaneOutlined(sp, pnx, pny, ang, model, { parts, livery: liveryFor(scene.seed, model, scene.war) });

    // Scaffold tower beside the fuselage with a worker on top.
    if (building && parts < PART_COUNT) {
      const [x, y] = f.at(model.length * 0.45, -(model.width / 2 + 1.2));
      const X = x * PS, Y = y * PS;
      const top = (model.height + 1.2) * PS;
      for (const [dx, dy] of [[0, 0], [1.6, 0], [0, 1.6], [1.6, 1.6]] as P2[]) s.cube(X + dx - 0.1, Y + dy - 0.1, X + dx + 0.1, Y + dy + 0.1, 0, top, C.scaffoldD);
      for (let z = 1.5; z < top; z += 1.5) s.cube(X - 0.1, Y - 0.1, X + 1.7, Y + 1.7, z - 0.12, z, C.scaffold);
      s.cube(X - 0.1, Y - 0.1, X + 1.7, Y + 1.7, top - 0.2, top, C.scaffold);
      drawPerson(s, X + 0.8, Y + 0.8, top, VEST[1], Math.floor(t * 2), 1.6);
    }
  }

  // Forklift ferrying crates between the racks and the plane.
  {
    const p = tri(t * 0.07);
    const fx = HX0 + 4 + p * (HX1 - HX0 - 9);
    const fy = HY1 - 4.2;
    s.cube(fx, fy, fx + 2.4, fy + 1.4, 0.3, 1.3, [240, 180, 40]);
    s.cube(fx + 0.2, fy + 0.2, fx + 1.2, fy + 1.2, 1.3, 2.5, [60, 64, 72]);
    s.cube(fx + 2.4, fy + 0.2, fx + 2.6, fy + 1.2, 0.2, 2.6, [80, 84, 92]);
    s.cube(fx + 2.6, fy + 0.1, fx + 3.8, fy + 1.3, 0.3 + p * 0.6, 1.4 + p * 0.6, [196, 150, 96]);
    for (const wx of [fx + 0.4, fx + 2]) s.cube(wx, fy - 0.1, wx + 0.5, fy + 0.1, 0, 0.5, [40, 40, 44]);
  }
  for (const w of walkers.filter((w) => w.near)) drawPerson(s, w.x, w.y, 0.05, w.vest, frameNo + Math.round(w.x), 1.6);
  // Crates and tool cart near the door.
  s.cube(HX1 - 4, HY0 + 2, HX1 - 2.2, HY0 + 3.8, 0, 1.6, [196, 150, 96]);
  s.cube(HX1 - 4, HY0 + 4.2, HX1 - 2.6, HY0 + 5.6, 0, 1.2, [120, 160, 200]);
  s.cube(HX0 + 4, HY1 - 2, HX0 + 6.4, HY1 - 0.8, 0.4, 1.6, [200, 60, 50]);

  // Welding sparks where the next piece goes.
  const piece = building && model && parts < PART_COUNT ? pieceTarget(model, parts) : null;
  if (piece && model) {
    const [ix, iy] = f.at(piece.a, piece.b);
    for (let i = 0; i < 6; i++) {
      const r = hash(`sp${frameNo}-${i}`);
      if (r < 0.35) continue;
      const zz = piece.z + (hash(`sz${frameNo}${i}`) - 0.3) * 1.2;
      sp.px(ix + (r - 0.5) * 1.4, iy + (hash(`sy${frameNo}${i}`) - 0.5) * 1.4, zz, 2, 2, i % 2 ? [255, 250, 200] : [255, 190, 70]);
    }
  }

  /* ---- Gantry crane carrying the next piece ---- */
  {
    const railZ = HH - 1.2;
    let bx = HX0 + 8 + tri(t * 0.03) * (HX1 - HX0 - 14);
    let by = HY0 + 6 + tri(t * 0.05) * (HY1 - HY0 - 12);
    let hookZ = railZ - 3;
    if (piece) {
      const [ix, iy] = f.at(piece.a, piece.b);
      bx = ix * PS + Math.sin(t * 0.7) * 0.25;
      by = iy * PS;
      const lowest = piece.z * PS + 0.4;
      hookZ = lowest + (railZ - 2.5 - lowest) * (1 - scene.pieceFrac);
    }
    s.cube(bx - 0.5, HY0, bx + 0.5, HY1, railZ, railZ + 0.8, [240, 180, 40]);
    s.cube(bx - 0.8, by - 0.8, bx + 0.8, by + 0.8, railZ - 0.6, railZ + 1.1, [70, 74, 84]);
    s.cube(bx - 0.06, by - 0.06, bx + 0.06, by + 0.06, hookZ + 0.6, railZ - 0.6, [40, 40, 44]);
    s.cube(bx - 0.3, by - 0.3, bx + 0.3, by + 0.3, hookZ + 0.3, hookZ + 0.7, [240, 180, 40]);
    if (piece && model) drawPiece(s, bx, by, hookZ, piece.kind, model, PS, t);
  }

  /* ---- Hangar front structure: pillars, slid-open doors, trusses ---- */
  s.cube(HX0, HY1, HX1, HY1 + 0.6, 0, 1.4, shade(WALL, 1.05));
  const pillar = (x: number, y: number) => s.cube(x - 0.5, y - 0.5, x + 0.5, y + 0.5, 0, HH, [92, 104, 120]);
  pillar(HX0 - 0.5, HY1 + 0.1);
  pillar(HX1 + 0.1, HY0 - 0.5);
  // Door panels pushed to the sides, with hazard stripes at the bottom.
  for (const [y0, y1] of [[HY0, HY0 + 4.5], [HY1 - 4, HY1 + 0.6]] as P2[]) {
    s.cube(HX1, y0, HX1 + 0.7, y1, 0, HH - 0.6, [150, 168, 186]);
    for (let y = y0; y < y1 - 0.4; y += 1) s.poly([[HX1 + 0.7, y, 0.2], [HX1 + 0.7, y + 0.5, 0.2], [HX1 + 0.7, y + 0.5, 1], [HX1 + 0.7, y, 1]], [30, 30, 30]);
    for (let y = y0 + 0.5; y < y1 - 0.4; y += 1) s.poly([[HX1 + 0.7, y, 0.2], [HX1 + 0.7, y + 0.5, 0.2], [HX1 + 0.7, y + 0.5, 1], [HX1 + 0.7, y, 1]], [240, 200, 40]);
  }
  pillar(HX1 + 0.1, HY1 + 0.1);
  // Roof trusses and the crane rails, with lamps.
  s.cube(HX0 - 1, HY1, HX1 + 0.6, HY1 + 0.6, HH - 0.9, HH, [92, 104, 120]);
  s.cube(HX1, HY0 - 1, HX1 + 0.6, HY1 + 0.6, HH - 0.9, HH, [92, 104, 120]);
  for (const x of [HX0 + 8, HX0 + 16, HX0 + 24]) {
    s.cube(x - 0.2, HY0, x + 0.2, HY1, HH - 0.5, HH, [110, 122, 138]);
    for (const y of [HY0 + 7, HY0 + 14, HY0 + 21]) {
      s.cube(x - 0.3, y - 0.3, x + 0.3, y + 0.3, HH - 1, HH - 0.5, [60, 64, 72]);
      s.px(x, y, HH - 1.05, 2, 1, [255, 244, 180]);
    }
  }

  /* ---- Outside: finished plane at its stand, vehicles ---- */
  // Jet bridge from the terminal.
  s.cube(43, TY1, 45, 11, 2.6, 4.2, C.term);
  s.cube(43.5, 11, 44.5, 11.7, 0, 2.6, [110, 110, 110]);
  const ready = scene.ready ? getModel(scene.ready, 1) : null;
  if (ready) {
    // Nose at the stand line, pointing at the terminal.
    drawPlaneOutlined(s, 46, 10, Math.PI / 2, ready, { livery: liveryFor(scene.seed, ready, scene.war) });
  } else {
    for (const [x, y] of [[42, 13], [50, 13], [42, 24], [50, 24]] as P2[]) drawCone(s, x, y, 1.6);
  }
  // Baggage tug with carts going around the stand.
  {
    const loop = (((t * 0.035) % 1) + 1) % 1;
    const path: P2[] = [[36, 33], [53, 33], [53, 35], [36, 35]];
    const seg = Math.floor(loop * 4);
    const u = loop * 4 - seg;
    const a = path[seg];
    const b = path[(seg + 1) % 4];
    for (let i = 3; i >= 0; i--) {
      const back = Math.max(0, u - i * 0.07);
      const pa = back >= 0 ? a : a;
      const x = pa[0] + (b[0] - pa[0]) * back;
      const y = pa[1] + (b[1] - pa[1]) * back;
      if (i === 0) {
        s.cube(x - 1, y - 0.7, x + 1, y + 0.7, 0.2, 1.2, [250, 196, 60]);
        s.cube(x - 0.8, y - 0.5, x + 0.1, y + 0.5, 1.2, 2, [110, 160, 210]);
      } else {
        s.cube(x - 0.8, y - 0.6, x + 0.8, y + 0.6, 0.2, 0.9, [90, 96, 108]);
        s.cube(x - 0.6, y - 0.4, x + 0.6, y + 0.4, 0.9, 1.6, hash(`bag${i}`) > 0.5 ? [196, 80, 60] : [70, 110, 170]);
      }
    }
  }
  // Neighbour hangar (maintenance), doors closed.
  {
    const NX0 = 54.5, NX1 = 63.5, NY0 = 24.5, NY1 = 35.5, NH = 8;
    s.box(NX0, NY0, NX1, NY1, 0, NH, [176, 120, 96], [150, 100, 80], [124, 82, 66]);
    s.box(NX0 - 0.2, NY0 - 0.2, NX1 + 0.2, NY1 + 0.2, NH, NH + 0.8, [96, 102, 112], [80, 86, 96], [66, 72, 80]);
    s.poly([[NX0 + 1.5, NY1, 0.1], [NX1 - 1.5, NY1, 0.1], [NX1 - 1.5, NY1, NH - 1.2], [NX0 + 1.5, NY1, NH - 1.2]], [196, 200, 206]);
    for (let x = NX0 + 2; x < NX1 - 1.5; x += 0.9) s.poly([[x, NY1, 0.1], [x + 0.1, NY1, 0.1], [x + 0.1, NY1, NH - 1.2], [x, NY1, NH - 1.2]], [168, 172, 180]);
    const [u, v] = s.p(NX1, (NY0 + NY1) / 2, NH - 2.2);
    drawText(ctx, "HANGAR 2", u, v, [250, 240, 220], 1, -0.5);
  }
  // Fuel truck and stairs truck waiting on the apron.
  s.cube(38, 28, 42, 29.8, 0.3, 2.4, [230, 230, 226]);
  s.cube(41.2, 28, 42.8, 29.8, 0.3, 2.8, [200, 60, 50]);
  s.cube(38.5, 23, 41, 24.4, 0.3, 1.2, [250, 250, 246]);
  for (let i = 0; i < 4; i++) s.cube(38.6 + i * 0.6, 23.1, 39.2 + i * 0.6, 24.3, 1.2, 1.6 + i * 0.6, [200, 204, 210]);
  // Windsock.
  {
    s.cube(35, 35, 35.2, 35.2, 0, 5, [200, 200, 200]);
    const flap = Math.sin(t * 3) * 0.4;
    for (let i = 0; i < 3; i++) s.cube(35.2 + i * 0.9, 35 + flap * i * 0.3, 36.1 + i * 0.9, 35.6 + flap * i * 0.3, 4.2 - i * 0.2, 4.9 - i * 0.2, i % 2 ? C.white : [240, 110, 40]);
  }

  /* ---- Runway traffic: a plane rolls and takes off every ~26 s ---- */
  {
    const cycle = 26;
    const n = Math.floor(t / cycle);
    const u = (t % cycle) / cycle;
    if (u < 0.55) {
      const m = ALL_MODELS[Math.floor(hash(`rw${n}`) * ALL_MODELS.length)];
      const v = u / 0.55;
      const x = -24 + v * v * (SX + 50);
      const lift = Math.max(0, x - 30) * 0.18;
      drawCastShadow(s, x, 41.5, Math.PI, m, lift, [0, 0, SX, SY]);
      const lifted = new Iso(ctx, s.ox, s.oy - lift * k, k);
      withOutline(lifted, planeBox(x, 41.5, m), (l) => drawPlane(l, x, 41.5, Math.PI, m, { livery: liveryFor(`rw${n}`, m) }));
    }
  }

  snapAlpha(ctx, HANGAR_W, HANGAR_H);
}

type PieceKind = "gear" | "section" | "wing" | "tail" | "engine" | "cockpit" | "paint";

/** Where the next part goes, in the plane's own frame (a from the nose, b across). */
function pieceTarget(m: ReturnType<typeof getModel>, parts: number): { a: number; b: number; z: number; kind: PieceKind } {
  const L = m.length;
  const z = (m.engines.kind === "nose-prop" ? 0.7 : 1.1) + m.height;
  const wa = L * m.wing.pos + m.wing.chord * 0.5;
  switch (parts) {
    case 0: return { a: wa, b: 0, z: 0.6, kind: "gear" };
    case 1: return { a: L * 0.17, b: 0, z, kind: "section" };
    case 2: return { a: L * 0.5, b: 0, z, kind: "section" };
    case 3: return { a: L * 0.84, b: 0, z, kind: "section" };
    case 4: return { a: wa + m.wing.sweep * m.wing.span * 0.5, b: -m.wing.span * 0.55, z: z - m.height * 0.4, kind: "wing" };
    case 5: return { a: wa + m.wing.sweep * m.wing.span * 0.5, b: m.wing.span * 0.55, z: z - m.height * 0.4, kind: "wing" };
    case 6: return { a: L - 1, b: 0, z: z + 1.5, kind: "tail" };
    case 7: return { a: wa, b: m.wing.span * 0.35, z: z - m.height * 0.6, kind: "engine" };
    case 8: return { a: 0.8, b: 0, z, kind: "cockpit" };
    default: return { a: L * 0.5, b: 0, z: z + 0.5, kind: "paint" };
  }
}

/** The piece hanging from the crane hook (world coordinates of the unscaled scene). */
function drawPiece(s: Iso, x: number, y: number, z: number, kind: PieceKind, m: ReturnType<typeof getModel>, PS: number, t: number) {
  const P = C.primer;
  const sway = Math.sin(t * 1.3) * 0.15;
  const X = x + sway;
  // Two short slings from the hook.
  s.cube(X - 0.04, y - 0.6, X + 0.04, y - 0.5, z - 0.5, z + 0.3, [40, 40, 44]);
  s.cube(X - 0.04, y + 0.5, X + 0.04, y + 0.6, z - 0.5, z + 0.3, [40, 40, 44]);
  const top = z - 0.5;
  if (kind === "section") {
    const len = (m.length / 3) * PS;
    const w = m.width * PS * 0.5;
    const h = m.height * PS;
    withOutline(s, { x0: X - len, y0: y - w - 1, x1: X + len, y1: y + w + 1, z0: top - h - 1, z1: top + 1 }, (l) => {
      l.cube(X - len / 2, y - w * 0.75, X + len / 2, y + w * 0.75, top - h, top - h * 0.7, shade(P, 0.9));
      l.cube(X - len / 2, y - w, X + len / 2, y + w, top - h * 0.7, top - h * 0.2, P);
      l.cube(X - len / 2, y - w * 0.7, X + len / 2, y + w * 0.7, top - h * 0.2, top, mix(P, [255, 255, 255], 0.2));
    });
  } else if (kind === "wing") {
    const span = m.wing.span * PS * 0.9;
    const chord = m.wing.chord * PS;
    withOutline(s, { x0: X - chord, y0: y - span / 2 - 1, x1: X + chord, y1: y + span / 2 + 1, z0: top - 1, z1: top + 1 }, (l) => {
      l.prism([[X - chord / 2, y - span / 2], [X + chord / 2, y - span / 2], [X + chord * 0.2, y + span / 2], [X - chord * 0.1, y + span / 2]], top - 0.4, top, P, shade(P, 0.84), shade(P, 0.68));
    });
  } else if (kind === "tail") {
    const h = (1.4 + m.height * 0.9) * PS;
    withOutline(s, { x0: X - 3, y0: y - 1, x1: X + 3, y1: y + 1, z0: top - h - 1, z1: top + 1 }, (l) => {
      for (let i = 0; i < 4; i++) l.cube(X - 1.4 + i * 0.3, y - 0.2, X + 0.6, y + 0.2, top - h + (h / 4) * i, top - h + (h / 4) * (i + 1), P);
    });
  } else if (kind === "engine") {
    const r = Math.max(0.5, m.width * 0.3 * PS);
    withOutline(s, { x0: X - 3, y0: y - 2, x1: X + 3, y1: y + 2, z0: top - 2 * r - 1, z1: top + 1 }, (l) => {
      l.cube(X - r * 1.8, y - r, X + r * 1.8, y + r, top - 2 * r, top, [150, 156, 166]);
      l.cube(X + r * 1.8, y - r * 0.7, X + r * 1.9, y + r * 0.7, top - 1.7 * r, top - 0.3 * r, [34, 38, 46]);
    });
  } else if (kind === "gear") {
    for (const dy of [-0.8, 0.8]) s.cube(X - 0.4, y + dy - 0.3, X + 0.4, y + dy + 0.3, top - 0.8, top, [44, 44, 48]);
    s.cube(X - 0.1, y - 0.8, X + 0.1, y + 0.8, top - 0.4, top - 0.2, [150, 154, 160]);
  } else if (kind === "cockpit") {
    s.cube(X - 0.8, y - 0.7, X + 0.8, y + 0.7, top - 0.9, top, [28, 36, 52]);
  } else {
    // Paint: a spray gun pod with a mist of livery colours.
    s.cube(X - 0.5, y - 0.5, X + 0.5, y + 0.5, top - 1, top, [240, 240, 236]);
    for (let i = 0; i < 10; i++) {
      const r = hash(`mist${Math.floor(t * 6)}-${i}`);
      s.px(X + (r - 0.5) * 3, y + (hash(`my${i}${Math.floor(t * 6)}`) - 0.5) * 3, top - 1.5 - r * 2, 2, 2, i % 2 ? [230, 120, 80] : [90, 140, 220]);
    }
  }
}
