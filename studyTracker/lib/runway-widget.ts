/**
 * The drawing of the timer widget: a runway, the plane that takes off, the land
 * under it, and the runways of the airports it reaches, with their three letters.
 * Everything is worked out from the time on the timer, so it can stop, start
 * again or skip an hour at any moment. The land, the runways and the clock are
 * drawn once and then only moved: lib/widget-layers.ts moves them in the small
 * window, drawWidget puts them together for the floating video. Sizes are in points: 64 high for the
 * small window of a computer, higher for the floating video of a phone.
 */
import type { Stop } from "./journey";

const FONT = "'JetBrains Mono', ui-monospace, Menlo, monospace";
const PLANE = () => (plane ??= new Path2D(PLANE_D));
let plane: Path2D | null = null;
const PLANE_D = "M7 1h2v5l6 3v2l-6-2v4l2 1v1l-3-1-3 1v-1l2-1V9L1 11V9l6-3z";
export const INK = "#1d1d1b";
/** Where the plane is, from the left. */
export const X = 96;
/** Points per second in the air, and seconds until the take-off speed. */
export const SPEED = 16;
export const RUN_S = 5;
/** The runway of the last airport comes by again after this many seconds. */
const AGAIN_S = 90;
/** The land comes back after this many points, the clouds too. They go faster, because they are nearer. */
export const LAND_W = 19 * 46;
export const CLOUDS_W = 12 * 170;
export const CLOUD_SPEED = 1.7;

export type WidgetScene = { /** On the timer. */ sec: number; paused: boolean; /** Three letters of the departure, "" without a journey. */ from: string; stops: Stop[] };

/** How far the plane went, in points. */
export const way = (sec: number) => (sec < RUN_S ? (SPEED * sec * sec) / (2 * RUN_S) : SPEED * (sec - RUN_S / 2));
const rnd = (i: number, n: number) => {
  const x = Math.sin(i * 91.7 + n * 37.3) * 9999;
  return x - Math.floor(x);
};
const mod = (a: number, b: number) => ((a % b) + b) % b;

/** One round of the land, LAND_W wide. */
export function drawLand(g: CanvasRenderingContext2D, h: number) {
  const FIELDS = ["#7cc46d", "#93cc6c", "#c9cf74", "#6db764", "#a8c96a"];
  g.fillStyle = "#5cb2c4";
  g.fillRect(0, 0, LAND_W, h);
  const rows = Math.ceil(h / 22);
  // One more on each side: a field may go over the edge of its place.
  for (let n = -1; n <= 19; n++) {
    const i = mod(n, 19);
    const x = n * 46;
    if (i > 14) {
      g.fillStyle = "rgba(255,255,255,.5)";
      for (let j = 0; j < rows; j += 2) g.fillRect(x + rnd(i, 1 + j) * 30, 8 + j * 22 + rnd(i, 2 + j) * 26, 11, 1.6);
      continue;
    }
    for (let j = 0; j < rows; j++) {
      g.fillStyle = FIELDS[Math.floor(rnd(i, j) * 5)];
      g.fillRect(x + [0, 10, -6][j % 3], j * 22, 46.6, 22.4);
    }
    g.fillStyle = "#3f8a4d";
    g.fillRect(x + 20 * rnd(i, 5), h - 24 + rnd(i, 6) * 14, 5, 5);
  }
}

/** One round of the clouds, CLOUDS_W wide. */
export function drawClouds(g: CanvasRenderingContext2D, h: number) {
  g.fillStyle = "rgba(255,255,255,.88)";
  for (let i = 0; i < 12; i++) {
    if (!(i % 3)) continue;
    const cx = i * 170 + ((i * 53) % 60);
    const cy = h - 52 + ((i * 29) % 44);
    g.fillRect(cx, cy, 23.4, 5.4);
    g.fillRect(cx + 4.5, cy - 3.6, 12.6, 4.5);
    g.fillRect(cx - 4.5, cy + 2.7, 21.6, 3.6);
  }
}

/** A runway and the grass around it, GRASS wide on each side. */
export const GRASS = 60;
export function drawRunway(g: CanvasRenderingContext2D, len: number, code: string, h: number) {
  const x = GRASS;
  const y = h - 28;
  g.fillStyle = "#6fbf62";
  g.fillRect(0, 0, len + 2 * GRASS, h);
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

export function drawPlane(g: CanvasRenderingContext2D, x: number, y: number, k: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(Math.PI / 2);
  g.scale(k, k);
  g.translate(-8, -8);
  g.fillStyle = color;
  g.fill(PLANE());
  g.restore();
}

/** The clock of a departures board. */
export const clockText = (sec: number) => [Math.floor(sec / 3600) % 100, Math.floor(sec / 60) % 60, Math.floor(sec) % 60].map((n) => String(n).padStart(2, "0")).join(":");
export const CLOCK_W = 153;
export const CLOCK_H = 27;
export function drawClock(g: CanvasRenderingContext2D, text: string, x0: number, y0: number, k: number, paused: boolean) {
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

export function drawSign(g: CanvasRenderingContext2D, code: string, x: number, y: number) {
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
export function runways({ sec, from, stops }: WidgetScene) {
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

type Sheet = { key: string; el: HTMLCanvasElement };
/** Draws the floating video, `w` × `h` points at `k` pixels per point. Each part is drawn once and kept. */
export function videoPainter(g: CanvasRenderingContext2D, w: number, h: number, k: number) {
  const sheets = new Map<string, Sheet>();
  /** The sheet of this name; drawn again only when `key` changes. */
  const sheet = (name: string, key: string, sw: number, sh: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const old = sheets.get(name);
    if (old?.key === key) return old.el;
    const el = old?.el ?? document.createElement("canvas");
    el.width = Math.ceil(sw * k);
    el.height = Math.ceil(sh * k);
    const c = el.getContext("2d")!;
    c.scale(k, k);
    draw(c);
    sheets.set(name, { key, el });
    return el;
  };
  const put = (el: HTMLCanvasElement, x: number, y: number) => g.drawImage(el, Math.round(x * k), Math.round(y * k));
  return (scene: WidgetScene) => {
    const { sec, paused, from } = scene;
    const s = way(sec);
    const { list, last } = runways(scene);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const land = sheet("land", "", LAND_W, h, (c) => drawLand(c, h));
    for (let x = -mod(s, LAND_W); x < w; x += LAND_W) put(land, x, 0);
    for (const r of list) {
      const x = r.at - r.len / 2 - GRASS - s;
      if (x < w && x + r.len + 2 * GRASS > 0) put(sheet(`runway ${r.len}`, r.code, r.len + 2 * GRASS, h, (c) => drawRunway(c, r.len, r.code, h)), x, 0);
    }
    // It leaves the ground a little before the end of the runway.
    const up = Math.min(1, Math.max(0, (sec - 9) / 5));
    const lift = up * up * (3 - 2 * up);
    const y = h - 15;
    g.setTransform(k, 0, 0, k, 0, 0);
    drawPlane(g, X + lift * 5, y + 1 + lift * 7, 1.9, `rgba(20,25,35,${0.38 - 0.12 * lift})`);
    if (lift > 0.4) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      const clouds = sheet("clouds", "", CLOUDS_W, h, (c) => drawClouds(c, h));
      for (let x = -mod(s * CLOUD_SPEED, CLOUDS_W); x < w; x += CLOUDS_W) put(clouds, x, 0);
      g.setTransform(k, 0, 0, k, 0, 0);
    }
    drawPlane(g, X, y, 1.9 + 0.25 * lift, INK);
    drawPlane(g, X, y, 1.65 + 0.22 * lift, "#fff");
    const sign = last?.code ?? from;
    const text = clockText(sec);
    const size = (w - 18) / CLOCK_W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const top = sheet("top", `${text} ${paused} ${sign}`, w, h, (c) => {
      drawClock(c, text, 9, 9, size, paused);
      if (!sign) return;
      const at = 15 + CLOCK_H * size;
      drawSign(c, sign, 9, at);
      if (!last) return;
      c.font = `700 12px ${FONT}`;
      const city = last.city.slice(0, 22);
      c.textAlign = "left";
      const tw = c.measureText(city).width;
      c.fillStyle = INK;
      c.fillRect(56, at, tw + 14, 21);
      c.fillStyle = "#fff";
      c.fillText(city, 63, at + 11);
    });
    put(top, 0, 0);
  };
}
