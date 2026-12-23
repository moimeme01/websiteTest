/**
 * "Its owner is studying": a yellow follow-me car next to the plane. The board
 * on its roof shows the running timer. Drawn at the gate and on the island map.
 */
import { Iso, circle, drawText, frame, shade, textSize, type P2, type RGB } from "./iso";
import { fmtClock } from "./time";

/** Edges of the stand, scale, and size of the text pixels. */
type Stand = { x1: number; y1: number; k: number; g: number };

const DARK: RGB = [58, 62, 72];
const TYRE: RGB = [34, 34, 38];
const YELLOW: RGB = [250, 206, 40];
const LED: RGB = [22, 24, 30];
const AMBER: RGB = [255, 190, 60];
const pr = (s: Iso, pts: P2[], z0: number, z1: number, c: RGB) => s.prism(pts, z0, z1, c, shade(c, 0.84), shade(c, 0.68));

/** The car at the front corner of the stand. `t`: seconds, for the beacons; `ms`: the timer. */
export function drawStudyCar(s: Iso, st: Stand, t: number, ms: number) {
  const cx = st.x1 - 3.4;
  const cy = st.y1 - 1.7;
  const f = frame(cx - 1.9, cy, 0);
  s.flat(f.rect(-0.1, 4.0, -0.95, 1.0), 0.03, [120, 124, 130]);
  for (const a of [0.8, 3.0]) for (const b of [-0.75, 0.75]) pr(s, f.rect(a - 0.32, a + 0.32, b - 0.1, b + 0.1), 0, 0.6, TYRE);
  pr(s, f.rect(0, 3.9, -0.8, 0.8), 0.28, 0.95, YELLOW);
  // Chequered band on the side.
  for (let i = 0; i < 13; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) s.poly([[...f.at(i * 0.3, 0.81), 0.48 + j * 0.2], [...f.at(i * 0.3 + 0.3, 0.81), 0.48 + j * 0.2], [...f.at(i * 0.3 + 0.3, 0.81), 0.68 + j * 0.2], [...f.at(i * 0.3, 0.81), 0.68 + j * 0.2]], [40, 40, 44]);
  pr(s, f.rect(0.7, 3.0, -0.7, 0.7), 0.95, 1.6, [70, 104, 140]);
  pr(s, f.rect(0.65, 3.05, -0.74, 0.74), 1.6, 1.72, YELLOW);
  for (const d of [-0.9, 0.9]) s.cube(cx + d - 0.05, cy + 0.0, cx + d + 0.05, cy + 0.1, 1.72, 2.1, DARK);
  // One panel: STUDYING, and the timer under it in bigger pixels.
  const timer = fmtClock(ms).replace(/^0/, "");
  const line = (text: string, g: number) => ({ text, g, ...textSize(text, g) });
  const [high, low] = [line("STUDYING", st.g), line(timer, st.g + 1)];
  const pad = 3 * st.g;
  const half = (Math.max(high.w, low.w) + pad * 2) / 2 / st.k;
  const zLow = 2.05 + (pad * 0.7 + low.h / 2) / st.k;
  const zHigh = zLow + (low.h / 2 + pad * 0.8 + high.h / 2) / st.k;
  const top = zHigh + (high.h / 2 + pad * 0.7) / st.k;
  s.cube(cx - half, cy + 0.02, cx + half, cy + 0.18, 2.05, top, LED);
  for (const [l, z, color] of [[low, zLow, AMBER], [high, zHigh, [120, 240, 170]]] as [typeof high, number, RGB][]) {
    const [u, v] = s.p(cx, cy + 0.19, z);
    drawText(s.ctx, l.text, u, v, color, l.g, 0.5);
  }
  const on = Math.floor(t * 3) % 2;
  for (const [d, l] of [[-0.8, on], [0.8, 1 - on]]) pr(s, circle(cx + d, cy + 0.1, 0.16, 8), top, top + 0.3, l ? [255, 220, 110] : [190, 110, 30]);
}

/** The same car on the island map, behind the plane. */
export function drawMapCar(s: Iso, x: number, y: number) {
  for (const a of [-1.7, 1.2]) s.cube(x + a, y - 1.5, x + a + 1, y + 1.5, 0, 0.9, TYRE);
  s.cube(x - 2.5, y - 1.4, x + 2.5, y + 1.4, 0.5, 2, YELLOW);
  s.cube(x - 1.5, y - 1.2, x + 1.5, y + 1.2, 2, 3.2, [70, 104, 140]);
  s.cube(x - 2.6, y - 0.3, x + 2.6, y + 0.3, 3.4, 6.2, LED);
  s.poly([[x - 2.1, y + 0.32, 4.5], [x + 2.1, y + 0.32, 4.5], [x + 2.1, y + 0.32, 5.3], [x - 2.1, y + 0.32, 5.3]], AMBER);
}
