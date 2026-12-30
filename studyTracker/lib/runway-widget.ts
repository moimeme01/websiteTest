/**
 * The drawing of the timer widget: a runway, the plane that takes off, the land
 * under it, and the runways of the airports it reaches, with their three letters.
 * Everything is worked out from the time on the timer, so it can stop, start
 * again or skip an hour at any moment. Sizes are in points: 64 high for the
 * small window of a computer, higher for the floating video of a phone.
 */
import type { Stop } from "./journey";

const FONT = "'JetBrains Mono', ui-monospace, Menlo, monospace";
const PLANE = "M7 1h2v5l6 3v2l-6-2v4l2 1v1l-3-1-3 1v-1l2-1V9L1 11V9l6-3z";
const INK = "#1d1d1b";
/** Where the plane is, from the left. */
const X = 96;
/** Points per second in the air, and seconds until the take-off speed. */
const SPEED = 16;
const RUN_S = 5;
/** The runway of the last airport comes by again after this many seconds. */
const AGAIN_S = 90;

export type WidgetScene = { /** On the timer. */ sec: number; paused: boolean; /** Three letters of the departure, "" without a journey. */ from: string; stops: Stop[] };

/** How far the plane went, in points. */
const way = (sec: number) => (sec < RUN_S ? (SPEED * sec * sec) / (2 * RUN_S) : SPEED * (sec - RUN_S / 2));
const rnd = (i: number, n: number) => {
  const x = Math.sin(i * 91.7 + n * 37.3) * 9999;
  return x - Math.floor(x);
};
const mod = (a: number, b: number) => ((a % b) + b) % b;

function drawLand(g: CanvasRenderingContext2D, s: number, w: number, h: number, green: (x: number) => boolean) {
  const FIELDS = ["#7cc46d", "#93cc6c", "#c9cf74", "#6db764", "#a8c96a"];
  g.fillStyle = "#5cb2c4";
  g.fillRect(0, 0, w, h);
  const rows = Math.ceil(h / 22);
  for (let i = Math.floor(s / 46) - 1; i * 46 - s < w + 20; i++) {
    const x = i * 46 - s;
    if (mod(i, 19) > 14) {
      g.fillStyle = "rgba(255,255,255,.5)";
      for (let j = 0; j < rows; j += 2) g.fillRect(x + rnd(i, 1 + j) * 30, 8 + j * 22 + rnd(i, 2 + j) * 26, 11, 1.6);
      continue;
    }
    for (let j = 0; j < rows; j++) {
      g.fillStyle = FIELDS[Math.floor(rnd(i, j) * 5)];
      g.fillRect(x + [0, 10, -6][j % 3], j * 22, 46.6, 22.4);
    }
    if (green(x)) continue;
    g.fillStyle = "#3f8a4d";
    g.fillRect(x + 20 * rnd(i, 5), h - 24 + rnd(i, 6) * 14, 5, 5);
  }
}

function drawRunway(g: CanvasRenderingContext2D, x: number, len: number, code: string, h: number) {
  const y = h - 28;
  g.fillStyle = "#6fbf62";
  g.fillRect(x - 60, 0, len + 120, h);
  g.fillStyle = "#4a4f5c";
  g.fillRect(x, y, len, 26);
  g.fillStyle = "#fff";
  g.fillRect(x, y + 1.5, len, 1);
  g.fillRect(x, y + 23.5, len, 1);
  for (const e of [x + 5, x + len - 17]) for (let i = 0; i < 5; i++) g.fillRect(e, y + 4.5 + i * 3.7, 12, 2);
  const cx = x + len / 2;
  g.font = `700 21px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const half = code ? g.measureText(code).width / 2 + 8 : 0;
  for (let u = x + 26; u < x + len - 30; u += 16) if (u + 9 < cx - half || u > cx + half) g.fillRect(u, y + 12.4, 9, 1.4);
  if (code) g.fillText(code, cx, y + 14);
}

function drawPlane(g: CanvasRenderingContext2D, path: Path2D, x: number, y: number, k: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(Math.PI / 2);
  g.scale(k, k);
  g.translate(-8, -8);
  g.fillStyle = color;
  g.fill(path);
  g.restore();
}

/** The clock of a departures board. */
function drawClock(g: CanvasRenderingContext2D, sec: number, x0: number, y0: number, k: number, paused: boolean) {
  const text = [Math.floor(sec / 3600) % 100, Math.floor(sec / 60) % 60, Math.floor(sec) % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const ink = paused ? "#a08a58" : "#ffc64a";
  g.save();
  g.translate(x0, y0);
  g.scale(k, k);
  g.fillStyle = "#0f1116";
  g.beginPath();
  g.roundRect(0, 0, 153, 27, 5);
  g.fill();
  g.font = `700 21px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let x = 4;
  for (const c of text) {
    if (c === ":") {
      g.fillStyle = ink;
      g.fillText(":", x + 4, 13.5);
      x += 9;
      continue;
    }
    g.fillStyle = "#2b2e36";
    g.fillRect(x, 2.5, 19.5, 11);
    g.fillStyle = "#23262e";
    g.fillRect(x, 14.2, 19.5, 10.8);
    g.fillStyle = ink;
    g.fillText(c, x + 9.75, 14.3);
    g.fillStyle = "#0a0b0e";
    g.fillRect(x, 13.4, 19.5, 0.9);
    x += 21;
  }
  g.restore();
}

function drawSign(g: CanvasRenderingContext2D, code: string, x: number, y: number) {
  g.fillStyle = INK;
  g.fillRect(x, y, 44, 21);
  g.fillStyle = "#ffc845";
  g.fillRect(x + 1.5, y + 1.5, 41, 18);
  g.fillStyle = INK;
  g.font = `700 14px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(code, x + 22, y + 11);
}

/** The runways near the plane: the departure, and the last or next airport. `at`: where its middle is. */
function runways({ sec, from, stops }: WidgetScene) {
  const out = [{ at: 70 + 135, len: 270, code: from }];
  let i = -1;
  while (i + 1 < stops.length && stops[i + 1].at * 60 <= sec) i++;
  const over = (t: number) => way(t) + X;
  const next = stops[i + 1];
  if (i >= 0) {
    const t0 = stops[i].at * 60;
    const n = Math.floor((sec - t0) / AGAIN_S);
    // Not when the next airport is about to come.
    for (const k of [n, n + 1]) if (!next || t0 + k * AGAIN_S < next.at * 60 - 45) out.push({ at: over(t0 + k * AGAIN_S), len: 230, code: stops[i].airport.code });
  }
  if (next) out.push({ at: over(next.at * 60), len: 230, code: next.airport.code });
  return { list: out, last: i >= 0 ? stops[i].airport : null };
}

/** `w` × `h` points, from the corner of the canvas. The hide button of the small window lies over the right end. */
export function drawWidget(g: CanvasRenderingContext2D, scene: WidgetScene, w: number, h: number) {
  const path = new Path2D(PLANE);
  const { sec, paused, from } = scene;
  const s = way(sec);
  const { list, last } = runways(scene);
  const near = list.map((r) => ({ ...r, x: r.at - r.len / 2 - s })).filter((r) => r.x < w + 60 && r.x + r.len > -60);
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  drawLand(g, s, w, h, (x) => near.some((r) => x > r.x - 80 && x < r.x + r.len + 60));
  for (const r of near) drawRunway(g, r.x, r.len, r.code, h);
  // It leaves the ground a little before the end of the runway.
  const up = Math.min(1, Math.max(0, (sec - 9) / 5));
  const lift = up * up * (3 - 2 * up);
  const y = h - 15;
  drawPlane(g, path, X + lift * 5, y + 1 + lift * 7, 1.9, `rgba(20,25,35,${0.38 - 0.12 * lift})`);
  if (lift > 0.4)
    for (let i = Math.floor((s * 1.7) / 170) - 1; i * 170 - s * 1.7 < w; i++)
      if (mod(i, 3)) {
        const cx = i * 170 - s * 1.7 + mod(i * 53, 60);
        const cy = h - 52 + mod(i * 29, 44);
        g.fillStyle = "rgba(255,255,255,.88)";
        g.fillRect(cx, cy, 23.4, 5.4);
        g.fillRect(cx + 4.5, cy - 3.6, 12.6, 4.5);
        g.fillRect(cx - 4.5, cy + 2.7, 21.6, 3.6);
      }
  drawPlane(g, path, X, y, 1.9 + 0.25 * lift, INK);
  drawPlane(g, path, X, y, 1.65 + 0.22 * lift, "#fff");
  const sign = last?.code ?? from;
  if (h > 100) {
    const k = (w - 18) / 153;
    drawClock(g, sec, 9, 9, k, paused);
    if (sign) {
      drawSign(g, sign, 9, 15 + 27 * k);
      if (last) {
        g.font = `700 12px ${FONT}`;
        const text = last.city.slice(0, 22);
        const tw = g.measureText(text).width;
        g.fillStyle = INK;
        g.fillRect(56, 15 + 27 * k, tw + 14, 21);
        g.fillStyle = "#fff";
        g.textAlign = "left";
        g.fillText(text, 63, 26 + 27 * k);
      }
    }
  } else {
    drawClock(g, sec, 5, 4, 1, paused);
    if (sign && w > 236) drawSign(g, sign, 162, 7);
  }
  g.restore();
}
