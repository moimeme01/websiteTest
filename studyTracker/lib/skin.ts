/**
 * SKINS
 * -----
 * Draws a chosen paint (lib/paint.ts) on a plane. Each part has its paint on a
 * flat sheet, like the skin of a car in a racing game: colours, pattern, finish,
 * stripes, stickers, light. The sheet is then laid on the shape of the part, so a
 * sticker follows the round body and turns with the plane.
 *
 * Browser only (canvas). lib/plane.ts calls it for planes with a paint.
 */
import type { PlaneModel } from "@/config/plane-models";
import { stickerArt, type Art } from "@/config/stickers";
import type { Fill, OwnPaint, Sticker } from "./paint";
import type { Iso, P2 } from "./iso";
import type { planeGeom } from "./plane";

type Geom = ReturnType<typeof planeGeom>;
type G2D = CanvasRenderingContext2D;
type Frame = { at: (a: number, b: number) => P2 };
type P3 = [number, number, number];

/* ---------- Measures of the sheets ---------- */

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Height on the body (0 at its lowest, 1 at its highest) ↔ height on its sheet, so that the sheet is not squeezed at the top. */
const up = (zr: number) => 0.5 + Math.asin(clamp(zr * 2 - 1, -1, 1)) / Math.PI;
const down = (v: number) => (Math.sin((v - 0.5) * Math.PI) + 1) / 2;

/** The body sheet: L long, `girth` high (from the belly line to the spine). */
const bodySize = (G: Geom) => ({ w: G.P.L, h: (G.P.fh / 2 + G.P.fw) * 1.45 });
/** The upper half of the sheet stretches over the hump of a 747; the lower half stays level. */
const humpAt = (G: Geom, a: number) => Math.max(0, G.P.topAll(a) - G.P.z0 - G.P.fh);
const share = (G: Geom, a: number, z: number) => {
  const { z0, fh } = G.P;
  const half = fh / 2;
  return z - z0 <= half ? (z - z0) / fh : 0.5 + (0.5 * (z - z0 - half)) / (half + humpAt(G, a));
};
const heightAt = (G: Geom, a: number, t: number) => G.P.z0 + (t <= 0.5 ? t * G.P.fh : G.P.fh / 2 + (t - 0.5) * 2 * (G.P.fh / 2 + humpAt(G, a)));
const finBox = (G: Geom) => ({ a0: G.fin.rootLE - G.fin.chord * 0.5, a1: Math.max(G.fin.rootTE, G.fin.rootLE + G.fin.sweep + G.fin.tipChord) });
/** Middle and half-chord of the fin at height t (0–1), and of the wing at b. */
const finAt = (G: Geom, t: number) => {
  const le = G.fin.rootLE + G.fin.sweep * t;
  const te = G.fin.rootTE + (G.fin.rootLE + G.fin.sweep + G.fin.tipChord - G.fin.rootTE) * t;
  return { le, te };
};

/* ---------- Stickers ---------- */

const paths = new Map<string, Path2D>();
const path = (d: string) => {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};
const FONT = ["700 60px Inter, Arial, sans-serif", "italic 700 60px Inter, Arial, sans-serif", "600 78px Caveat, 'Segoe Script', cursive", "700 54px 'JetBrains Mono', Menlo, monospace"];
/** The letters come from a web font: ask for them early, a canvas does not wait. */
let fonts: Promise<unknown> | null = null;
export const loadFonts = () => (fonts ??= Promise.allSettled(FONT.map((f) => document.fonts.load(f))).then(forgetSkins));

/** Half the width and half the height of a sticker, in the square of drawSticker. */
let ruler: G2D | null = null;
export function stickerHalf(s: Sticker): P2 {
  if (s.a !== "text") return [50, 50];
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = FONT[s.f ?? 0];
  return [Math.max(20, ruler.measureText(s.t ?? "").width / 2 + 6), 34];
}

/** One sticker in a square of 100 × 100 around (0, 0). */
export function drawSticker(g: G2D, s: Pick<Sticker, "a" | "c" | "e" | "t" | "f">) {
  g.lineJoin = g.lineCap = "round";
  const edge = s.e === 1 ? "#ffffff" : s.e === 2 ? "#1d1d1b" : null;
  if (s.a === "text") {
    const f = s.f ?? 0;
    void loadFonts();
    g.font = FONT[f];
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (f === 1) g.transform(1, 0, -0.14, 1, 0, 0);
    if (edge) {
      g.lineWidth = 13;
      g.strokeStyle = edge;
      g.strokeText(s.t ?? "", 0, 3);
    }
    g.fillStyle = s.c[0];
    g.fillText(s.t ?? "", 0, 3);
    return;
  }
  const art = stickerArt(s.a);
  if (!art) return;
  g.translate(-50, -50);
  if (edge)
    for (const l of art.layers) {
      if (typeof l.f !== "number" && l.f !== "k" && l.f !== "w") continue;
      g.lineWidth = 9 + (l.s ?? 0);
      g.strokeStyle = edge;
      g.stroke(path(l.d));
    }
  drawArt(g, art, s.c);
}
function drawArt(g: G2D, art: Art, c: string[]) {
  for (const l of art.layers) {
    const ink = typeof l.f === "number" ? (c[l.f] ?? art.colors[l.f]) : { k: "#1d1d1b", w: "#ffffff", d: "rgba(0,0,0,.17)", l: "rgba(255,255,255,.3)" }[l.f];
    if (l.s) {
      g.lineWidth = l.s;
      g.strokeStyle = ink;
      g.stroke(path(l.d));
    } else {
      g.fillStyle = ink;
      g.fill(path(l.d), l.r ? "evenodd" : "nonzero");
    }
  }
}

/**
 * Turns a small smooth picture into pixel art: hard edges, few colours, and
 * mixes made of dots (a 4 × 4 pattern) as in old games. With `ink`: a dark
 * outline of one pixel around it.
 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function toPixels(g: G2D, w: number, h: number, ink?: [number, number, number]) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const solid = new Uint8Array(w * h);
  const step = 255 / 13;
  for (let i = 0; i < w * h; i++) {
    const at = i * 4;
    if (d[at + 3] < 120) {
      d[at + 3] = 0;
      continue;
    }
    solid[i] = 1;
    d[at + 3] = 255;
    const push = ((BAYER[((i / w) & 3) * 4 + ((i % w) & 3)] + 0.5) / 16 - 0.5) * step * 0.6;
    for (let c = 0; c < 3; c++) d[at + c] = Math.min(255, Math.round((d[at + c] + push) / step) * step);
  }
  if (ink)
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      if (!solid[i] && ((x && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || solid[i - w] || solid[i + w])) d.set([...ink, 255], i * 4);
    }
  g.putImageData(img, 0, 0);
}

/* ---------- Patterns ---------- */

const rnd = (i: number, j = 0) => {
  const v = Math.sin(i * 127.1 + j * 311.7 + 7.3) * 43758.5453;
  return v - Math.floor(v);
};
/** Fills w × h with a pattern of cells of about `c`. */
function drawPattern(g: G2D, id: OwnPaint["pattern"]["id"], w: number, h: number, c: number) {
  const cols = Math.ceil(w / c) + 2;
  const rows = Math.ceil(h / c) + 2;
  const each = (fn: (x: number, y: number, i: number, j: number) => void) => {
    for (let j = -1; j < rows; j++) for (let i = -1; i < cols; i++) fn(i * c, j * c, i, j);
  };
  const blob = (x: number, y: number, r: number, k: number, flat = 0.6) => {
    g.beginPath();
    const n = 9;
    const p = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const q = r * (0.62 + rnd(k, i) * 0.7);
      return [x + Math.cos(a) * q, y + Math.sin(a) * q * flat] as P2;
    });
    p.forEach((q, i) => {
      const o = p[(i + 1) % n];
      const m: P2 = [(q[0] + o[0]) / 2, (q[1] + o[1]) / 2];
      if (!i) g.moveTo((p[n - 1][0] + q[0]) / 2, (p[n - 1][1] + q[1]) / 2);
      g.quadraticCurveTo(q[0], q[1], m[0], m[1]);
    });
    g.fill();
  };
  g.lineJoin = g.lineCap = "round";
  if (id === "camo") each((x, y, i, j) => rnd(i, j) > 0.25 && blob(x + rnd(j, i) * c, y + rnd(i + 9, j) * c, c * 0.75, i * 31 + j, 0.62));
  else if (id === "tiger")
    for (let i = -1; i < cols * 1.5; i++)
      for (const side of [0, 1]) {
        // Pointed tongues from the spine and from the belly.
        const x = i * c * 0.72 + rnd(i, side) * c * 0.3;
        const y0 = side ? h : 0;
        const len = h * (0.35 + rnd(i, side + 5) * 0.32) * (side ? -1 : 1);
        const wd = c * (0.2 + rnd(i, 3) * 0.14);
        g.beginPath();
        g.moveTo(x - wd, y0);
        g.quadraticCurveTo(x - wd * 0.2 + c * 0.35, y0 + len * 0.5, x + c * 0.15, y0 + len);
        g.quadraticCurveTo(x + wd * 1.6 + c * 0.35, y0 + len * 0.45, x + wd, y0);
        g.fill();
      }
  else if (id === "leopard")
    each((x, y, i, j) => {
      const [cx, cy] = [x + (j % 2 ? c / 2 : 0) + rnd(i, j) * c * 0.2, y + rnd(j, i) * c * 0.2];
      g.lineWidth = c * 0.17;
      const t = rnd(i, j + 4) * 6;
      for (const [a, b] of [[0, 1.6], [2.2, 3.7], [4.3, 5.6]]) {
        g.beginPath();
        g.ellipse(cx, cy, c * 0.3, c * 0.24, 0, a + t, b + t);
        g.stroke();
      }
    });
  else if (id === "checker") each((x, y, i, j) => (i + j) % 2 === 0 && g.fillRect(x, y, c + 0.5, c + 0.5));
  else if (id === "dots")
    each((x, y, _, j) => {
      g.beginPath();
      g.arc(x + (j % 2 ? c / 2 : 0), y, c * 0.24, 0, 7);
      g.fill();
    });
  else if (id === "stars")
    each((x, y, i, j) => {
      g.save();
      g.translate(x + (j % 2 ? c / 2 : 0), y);
      g.rotate(rnd(i, j) - 0.5);
      const q = (c * (0.5 + rnd(j, i) * 0.4)) / 100;
      g.scale(q, q);
      g.translate(-50, -50);
      g.fill(path("M50 2L63 36L99 38L71 61L81 96L50 76L19 96L29 61L1 38L37 36Z"));
      g.restore();
    });
  else if (id === "hexagons") {
    const r = c * 0.5;
    g.lineWidth = c * 0.09;
    for (let j = -1; j < h / (r * 1.5) + 1; j++)
      for (let i = -1; i < w / (r * 1.732) + 1; i++) {
        const [x, y] = [(i + (j % 2 ? 0.5 : 0)) * r * 1.732, j * r * 1.5];
        g.beginPath();
        for (let q = 0; q < 6; q++) g.lineTo(x + Math.sin((q * Math.PI) / 3) * r, y + Math.cos((q * Math.PI) / 3) * r);
        g.closePath();
        if (rnd(i, j) > 0.72) g.fill();
        g.stroke();
      }
  } else if (id === "waves") {
    g.lineWidth = c * 0.2;
    for (let j = -1; j < rows * 1.6; j++) {
      g.beginPath();
      for (let x = -c; x <= w + c; x += c / 8) g.lineTo(x, j * c * 0.62 + Math.sin((x / c) * Math.PI) * c * 0.2);
      g.stroke();
    }
  } else if (id === "triangles")
    each((x, y, i, j) => {
      for (const q of [0, 1]) {
        g.globalAlpha = [0, 0.25, 0.5, 0.75, 1][Math.floor(rnd(i * 2 + q, j) * 5)];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(q ? x : x + c, q ? y + c : y);
        g.lineTo(x + c, y + c);
        g.fill();
      }
      g.globalAlpha = 1;
    });
  else if (id === "slashes")
    for (let i = -Math.ceil(h / c); i < cols; i++) {
      const x = i * c;
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h * 0.7, 0);
      g.lineTo(x + h * 0.7 + c * 0.45, 0);
      g.lineTo(x + c * 0.45, h);
      g.fill();
    }
  else if (id === "drops")
    each((x, y, i, j) => {
      const r = c * (0.08 + rnd(i, j) ** 3 * 0.42);
      blob(x + rnd(j, i) * c, y + rnd(i, j + 3) * c, r, i * 17 + j, 0.95);
      g.beginPath();
      g.arc(x + rnd(i, j + 8) * c, y + rnd(j, i + 8) * c, c * 0.05, 0, 7);
      g.fill();
    });
}

/* ---------- The sheets ---------- */

/** What the light and the finish do to a round part (v: 0 low, 1 high) or a flat one. */
function finish(g: G2D, p: OwnPaint, w: number, h: number, round: boolean, over: boolean) {
  const grad = (stops: [number, string][]) => {
    const q = round ? g.createLinearGradient(0, h, 0, 0) : g.createLinearGradient(0, h, w * 0.7, 0);
    stops.forEach(([at, c]) => q.addColorStop(at, c));
    g.fillStyle = q;
    g.fillRect(0, 0, w, h);
  };
  if (!over) {
    // Under the stickers: the character of the paint itself.
    if (p.finish === "metal") grad([[0, "rgba(0,0,0,.35)"], [0.3, "rgba(255,255,255,.25)"], [0.46, "rgba(0,0,0,.2)"], [0.62, "rgba(255,255,255,.12)"], [0.78, "rgba(255,255,255,.6)"], [0.88, "rgba(0,0,0,.05)"], [1, "rgba(0,0,0,.16)"]]);
    if (p.finish === "chrome") grad([[0, "rgba(30,26,30,.75)"], [0.36, "rgba(70,60,60,.7)"], [0.46, "rgba(20,24,34,.72)"], [0.5, "rgba(255,255,255,.85)"], [0.64, "rgba(190,220,240,.55)"], [0.8, "rgba(255,255,255,.8)"], [0.92, "rgba(110,160,205,.6)"], [1, "rgba(70,120,175,.6)"]]);
    if (p.finish === "pearl") {
      const q = g.createLinearGradient(0, h, w, 0);
      ["rgba(255,110,200,.26)", "rgba(120,200,255,.3)", "rgba(190,130,255,.26)", "rgba(120,255,215,.26)", "rgba(255,160,190,.26)"].forEach((c, i) => q.addColorStop(i / 4, c));
      g.fillStyle = q;
      g.fillRect(0, 0, w, h);
      grad([[0, "rgba(255,255,255,0)"], [0.8, "rgba(255,255,255,.35)"], [1, "rgba(255,255,255,0)"]]);
    }
    if (p.finish === "glitter") {
      const size = Math.max(1, h / 90);
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = `rgba(255,255,255,${0.25 + rnd(i, 2) * 0.75})`;
        const q = size * (0.5 + rnd(i, 3) * 1.4);
        g.fillRect(rnd(i, 0) * w, rnd(i, 1) * h, q, q);
      }
    }
    return;
  }
  if (p.finish !== "matte") grad(round ? [[0.68, "rgba(255,255,255,0)"], [0.79, "rgba(255,255,255,.34)"], [0.86, "rgba(255,255,255,.06)"], [1, "rgba(255,255,255,0)"]] : [[0.4, "rgba(255,255,255,0)"], [0.56, "rgba(255,255,255,.14)"], [0.6, "rgba(255,255,255,0)"], [1, "rgba(255,255,255,0)"]]);
}

function fillOf(g: G2D, f: Fill, x0: number, y0: number, x1: number, y1: number) {
  if (!f.c2) return f.c;
  const q = f.m === "up" ? g.createLinearGradient(0, y1, 0, y0) : f.m === "slant" ? g.createLinearGradient(x0, y1, x1, y0) : g.createLinearGradient(x0, 0, x1, 0);
  // The two colours keep some room of their own.
  q.addColorStop(0.15, f.c);
  q.addColorStop(0.85, f.c2);
  return q;
}

/** Everything that every sheet has. `at`: the middle of a sticker on the sheet. `unit`: what size 1 is. */
function dress(g: G2D, p: OwnPaint, part: Sticker["p"], w: number, h: number, cell: number, unit: number, left: boolean, turn: boolean, at: (s: Sticker) => P2, between?: () => void) {
  const { id, c, size, strong, on, fade } = p.pattern;
  if (id !== "none" && on.includes(part)) {
    const sheet = document.createElement("canvas");
    sheet.width = Math.ceil(w);
    sheet.height = Math.ceil(h);
    const q = sheet.getContext("2d")!;
    q.fillStyle = q.strokeStyle = c;
    drawPattern(q, id, w, h, Math.max(2, cell * size));
    if (fade) {
      q.globalCompositeOperation = "destination-in";
      const f = part === "tail" ? q.createLinearGradient(0, h, 0, 0) : q.createLinearGradient(0, 0, w, 0);
      f.addColorStop(0.1, "rgba(0,0,0,0)");
      f.addColorStop(0.75, "#000");
      q.fillStyle = f;
      q.fillRect(0, 0, w, h);
    }
    g.globalAlpha = strong;
    g.drawImage(sheet, 0, 0);
    g.globalAlpha = 1;
  }
  finish(g, p, w, h, part === "body", false);
  between?.();
  for (const s of p.stickers) {
    if (s.p !== part || (s.m !== "both" && (s.m === "left") !== left)) continue;
    const [x, y] = at(s);
    g.save();
    g.translate(x, y);
    const q = (s.s * unit) / 100;
    // Pictures are mirrored on the other side (flames always point back), letters can be read on both.
    const text = s.a === "text";
    g.rotate((s.r * Math.PI) / 180);
    if (text ? turn : s.fl) g.scale(-1, 1);
    g.scale(q, q);
    drawSticker(g, s);
    g.restore();
  }
  finish(g, p, w, h, part === "body", true);
}

let sheets = new WeakMap<OwnPaint, Map<string, HTMLCanvasElement>>();
/** After the letters have arrived. */
export const forgetSkins = () => (sheets = new WeakMap());

function sheetOf(p: OwnPaint, key: string, w: number, h: number, u: number, draw: (g: G2D, W: number, H: number) => void) {
  let mine = sheets.get(p);
  if (!mine) sheets.set(p, (mine = new Map()));
  let c = mine.get(key);
  if (!c) {
    if (mine.size > 24) mine.clear();
    c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(w * u));
    c.height = Math.max(1, Math.ceil(h * u));
    draw(c.getContext("2d")!, c.width, c.height);
    mine.set(key, c);
  }
  return c;
}
/** Sheet pixels per unit, in a few steps so that a sheet is used again. */
const fine = (k: number) => [6, 12, 24, 48, 80].find((u) => u >= k * 1.15) ?? 96;

function bodySheet(p: OwnPaint, m: PlaneModel, G: Geom, u: number, left: boolean, light: number, reg: string) {
  const { w, h } = bodySize(G);
  const small = m.engines.kind === "nose-prop";
  return sheetOf(p, `body|${m.id}|${u}|${left}|${light}|${reg}`, w, h, u, (g, W, H) => {
    const y = (v: number) => H * (1 - v);
    const line = up(small ? 0.4 : m.doubleDeck ? 0.26 : 0.36);
    g.fillStyle = fillOf(g, p.body, 0, 0, W, H);
    g.fillRect(0, 0, W, H);
    g.fillStyle = fillOf(g, p.belly, 0, y(line), W, H);
    g.fillRect(0, y(line), W, H);
    // The tail colour comes down over the end of the body.
    if (!small) {
      const t = W * (1 - G.P.tailT / G.P.L);
      g.fillStyle = p.tail.c;
      g.beginPath();
      g.moveTo(t + (W - t) * 0.1, 0);
      g.quadraticCurveTo(t + (W - t) * 0.5, y(0.74), W, y(0.56));
      g.lineTo(W, 0);
      g.fill();
    }
    dress(g, p, "body", W, H, G.P.fh * 0.36 * u, h * u, left, !left, (s) => [s.x * W, y(s.y)], () => {
      stripes(g, p, W, H, line);
      if (p.title && !small) {
        g.save();
        g.translate(W * (m.hump ? 0.36 : 0.33), y(up(m.doubleDeck ? 0.93 : m.hump ? 0.725 : 0.845)));
        g.scale(left ? 1 : -1, 1);
        const q = (H * (m.hump ? 0.15 : 0.2)) / 60;
        g.scale(q, q);
        const text = p.name;
        g.font = FONT[p.title.f];
        // A long name gets smaller letters.
        const fit = Math.min(1, (W * 0.34) / q / Math.max(1, g.measureText(text).width));
        g.scale(fit, fit);
        drawSticker(g, { a: "text", c: [p.title.c], e: 0, t: text, f: p.title.f });
        g.restore();
      }
      if (reg) {
        g.save();
        g.translate(W * (small ? 0.72 : 0.8), y(up(small ? 0.6 : 0.3)));
        g.scale(left ? 1 : -1, 1);
        const q = (H * 0.09) / 54;
        g.scale(q, q);
        // Dark letters on a light belly, light ones on a dark belly.
        const [r0, g0, b0] = [1, 3, 5].map((i) => parseInt((small ? p.body : p.belly).c.slice(i, i + 2), 16));
        drawSticker(g, { a: "text", c: [r0 * 0.3 + g0 * 0.6 + b0 * 0.1 > 120 ? "#24262b" : "#f2f2ee"], e: 0, t: reg, f: 3 });
        g.restore();
      }
    });
    // Light: bright on top, dark below; the side by the way it faces.
    const matte = p.finish === "matte" ? 0.6 : 1;
    const q = g.createLinearGradient(0, H, 0, 0);
    const dark = (1 - light) * matte;
    q.addColorStop(0, `rgba(10,14,30,${0.5 * matte})`);
    q.addColorStop(0.3, `rgba(10,14,30,${dark + 0.1})`);
    q.addColorStop(0.55, `rgba(10,14,30,${dark})`);
    q.addColorStop(0.78, `rgba(10,14,30,${dark * 0.3})`);
    q.addColorStop(0.9, "rgba(10,14,30,0)");
    g.fillStyle = q;
    g.fillRect(0, 0, W, H);
  });
}

function stripes(g: G2D, p: OwnPaint, W: number, H: number, line: number) {
  const { id, c, c2 } = p.stripe;
  const y = (v: number) => H * (1 - v);
  const run = (pts: [number, number][], width: number, color: string, smooth = true) => {
    g.beginPath();
    pts.forEach(([a, v], i) => {
      const [X, Y] = [a * W, y(v)];
      if (!i) g.moveTo(X, Y);
      else if (smooth && i < pts.length - 1) {
        const n = pts[i + 1];
        g.quadraticCurveTo(X, Y, (X + n[0] * W) / 2, (Y + y(n[1])) / 2);
      } else g.lineTo(X, Y);
    });
    g.lineWidth = H * width;
    g.lineJoin = smooth ? "round" : "miter";
    g.strokeStyle = color;
    g.stroke();
  };
  if (id === "classic") {
    g.fillStyle = c;
    g.fillRect(0, y(line + 0.055), W, H * 0.055);
    g.fillStyle = c2;
    g.fillRect(0, y(line + 0.085), W, H * 0.03);
  } else if (id === "double") {
    g.fillStyle = c;
    g.fillRect(0, y(line + 0.12), W, H * 0.045);
    g.fillStyle = c2;
    g.fillRect(0, y(line + 0.035), W, H * 0.045);
  } else if (id === "racing") {
    g.fillStyle = c;
    g.fillRect(0, 0, W, H * 0.085);
    g.fillStyle = c2;
    g.fillRect(0, H * 0.115, W, H * 0.025);
  } else if (id === "swoosh") {
    for (const [col, d] of [[c2, 0.07], [c, 0]] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(W * 0.05, y(0.12 + d));
      g.bezierCurveTo(W * 0.45, y(0.2 + d), W * 0.72, y(0.28 + d), W * (0.86 - d), 0);
      g.lineTo(W, 0);
      g.lineTo(W, y(0.45 - d));
      g.bezierCurveTo(W * 0.8, y(0.1), W * 0.4, y(0.1), W * 0.05, y(0.12));
      g.fill();
    }
  } else if (id === "zigzag") {
    const pts = Array.from({ length: 17 }, (_, i) => [i / 16, 0.46 + (i % 2 ? 0.1 : -0.06)] as [number, number]);
    run(pts, 0.11, c2, false);
    run(pts, 0.05, c, false);
  } else if (id === "slant") {
    [c, c2, c].forEach((col, i) => {
      g.fillStyle = col;
      const x = W * (0.64 + i * 0.055);
      g.beginPath();
      g.moveTo(x, H);
      g.lineTo(x + W * 0.13, 0);
      g.lineTo(x + W * 0.165, 0);
      g.lineTo(x + W * 0.035, H);
      g.fill();
    });
  } else if (id === "wave") {
    const pts = (d: number) => [[0, 0.3], [0.15, 0.3], [0.38, 0.5], [0.6, 0.24], [0.82, 0.42], [1, 0.72]].map(([a, v]) => [a, v + d] as [number, number]);
    run(pts(-0.09), 0.09, c2);
    run(pts(0), 0.1, c);
  }
}

/* ---------- On the plane ---------- */

/** Lays the piece (sx, sy, sw, sh) of a sheet on four points of the screen: top left, top right, bottom right, bottom left. */
function lay(c: G2D, sheet: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, q: P2[]) {
  const mx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
  const my = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  c.save();
  c.beginPath();
  // A little over the edge on every side, or thin lines stay open between the pieces.
  q.forEach(([x, y], i) => {
    let [u, v] = [x, y];
    for (const [ox, oy] of [q[(i + 1) % 4], q[(i + 3) % 4]]) {
      const d = Math.hypot(x - ox, y - oy);
      if (d < 0.01) continue;
      u += ((x - ox) / d) * 0.7;
      v += ((y - oy) / d) * 0.7;
    }
    c.lineTo(u, v);
  });
  c.clip();
  const ax = (q[1][0] - q[0][0] + q[2][0] - q[3][0]) / 2 / sw;
  const ay = (q[1][1] - q[0][1] + q[2][1] - q[3][1]) / 2 / sw;
  const bx = (q[3][0] - q[0][0] + q[2][0] - q[1][0]) / 2 / sh;
  const by = (q[3][1] - q[0][1] + q[2][1] - q[1][1]) / 2 / sh;
  c.transform(ax, ay, bx, by, mx - ax * (sx + sw / 2) - bx * (sy + sh / 2), my - ay * (sx + sw / 2) - by * (sy + sh / 2));
  // A bit more than the piece, for the edges.
  const [x0, y0] = [Math.max(0, sx - 3), Math.max(0, sy - 3)];
  const [x1, y1] = [Math.min(sheet.width, sx + sw + 3), Math.min(sheet.height, sy + sh + 3)];
  c.drawImage(sheet, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  // At the spine and under the belly the sheet ends: its last line goes on a little.
  if (y0 === 0) c.drawImage(sheet, x0, 0, x1 - x0, 1, x0, -9, x1 - x0, 9.5);
  if (y1 === sheet.height) c.drawImage(sheet, x0, y1 - 1, x1 - x0, 1, x0, y1 - 0.5, x1 - x0, 9);
  c.restore();
}

/** How bright the side of the body is that we look at. */
function sideLight(s: Iso, f: Frame, near: number) {
  const [o, q] = [f.at(0, 0), f.at(0, near)];
  const [nx, ny] = s.dir(q[0] - o[0], q[1] - o[1]);
  const t = (nx / (Math.abs(nx) + Math.abs(ny) || 1) + 1) / 2;
  return Math.round((0.92 - 0.14 * t) * 25) / 25;
}

export function drawBodySkin(s: Iso, f: Frame, m: PlaneModel, G: Geom, p: OwnPaint, near: number, reg: string) {
  const { P } = G;
  const u = fine(s.k);
  const size = bodySize(G);
  if (s.k < 14) reg = "";
  const light = sideLight(s, f, near);
  // Short pieces where the shape changes fast: nose, tail and hump.
  const as: number[] = [];
  const step = Math.max(0.12, 5 / s.k);
  P.samples.forEach((a, i) => {
    const from = P.samples[i - 1];
    if (i && a <= from + 0.001) return;
    const n = i ? Math.max(1, Math.min(6, Math.ceil((a - from) / step))) : 1;
    const bends = i && Math.abs(P.topAll(a) - P.topAll(from)) + Math.abs(P.bot(a) - P.bot(from)) > 0.02;
    if (bends) for (let q = 1; q < n; q++) as.push(from + ((a - from) * q) / n);
    as.push(a);
  });
  const rings = Math.max(6, Math.min(16, Math.round(P.fh * s.k * 0.5)));
  const pt = (a: number, z: number, sg: number): P2 => s.p(...f.at(a, sg * P.hw(a, z)), z);
  const zs = (a: number) => {
    const [b, t] = [P.bot(a), P.topAll(a)];
    return Array.from({ length: rings + 1 }, (_, j) => b + ((t - b) * (1 - Math.cos((Math.PI * j) / rings))) / 2);
  };
  const cuts = as.map((a) => ({ a, z: zs(a) }));
  // The flat ends, where we see them.
  for (const [cut, out] of [[cuts[0], -1], [cuts[cuts.length - 1], 1]] as const) {
    const [o, q] = [f.at(0, 0), f.at(out, 0)];
    const [nx, ny] = s.dir(q[0] - o[0], q[1] - o[1]);
    if (nx + ny <= 0) continue;
    const c = s.ctx;
    c.beginPath();
    for (const z of cut.z) c.lineTo(...pt(cut.a, z, 1));
    for (const z of [...cut.z].reverse()) c.lineTo(...pt(cut.a, z, -1));
    c.fillStyle = out < 0 ? p.body.c : p.tail.c;
    c.fill();
    c.fillStyle = "rgba(10,14,30,.3)";
    c.fill();
  }
  for (const sg of [-near, near]) {
    const sheet = bodySheet(p, m, G, u, sg > 0, sg === near ? light : 0.92, reg);
    const [W, H] = [sheet.width, sheet.height];
    const V = (a: number, z: number) => H * (1 - up(share(G, a, z)));
    for (let j = 0; j < rings; j++)
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [a, b] = [cuts[i], cuts[i + 1]];
        const q = [pt(a.a, a.z[j + 1], sg), pt(b.a, b.z[j + 1], sg), pt(b.a, b.z[j], sg), pt(a.a, a.z[j], sg)];
        // Turned away from us?
        const area = (q[2][0] - q[0][0]) * (q[3][1] - q[1][1]) - (q[2][1] - q[0][1]) * (q[3][0] - q[1][0]);
        if (area * sg <= 0.01) continue;
        const [y0, y1] = [(V(a.a, a.z[j + 1]) + V(b.a, b.z[j + 1])) / 2, (V(a.a, a.z[j]) + V(b.a, b.z[j])) / 2];
        const [x0, x1] = [(a.a / size.w) * W, (b.a / size.w) * W];
        lay(s.ctx, sheet, x0, y0, Math.max(0.5, x1 - x0), Math.max(0.5, y1 - y0), q);
      }
  }
}

/** A flat sheet, shown inside `edge`. `corner`: three of its corners on the screen: top left, top right, bottom left. */
function flat(c: G2D, sheet: HTMLCanvasElement, edge: P2[], [o, r, d]: P2[]) {
  c.save();
  c.beginPath();
  edge.forEach((q) => c.lineTo(...q));
  c.clip();
  c.transform((r[0] - o[0]) / sheet.width, (r[1] - o[1]) / sheet.width, (d[0] - o[0]) / sheet.height, (d[1] - o[1]) / sheet.height, o[0], o[1]);
  c.drawImage(sheet, 0, 0);
  c.restore();
}

/** The face of the fin at `b` (its side is the sign of `near`). */
export function drawFinSkin(s: Iso, m: PlaneModel, G: Geom, p: OwnPaint, near: number, edge: P3[], at: (a: number, z: number) => P3) {
  const { a0, a1 } = finBox(G);
  const F = G.fin;
  const u = fine(s.k);
  const left = near > 0;
  const sheet = sheetOf(p, `tail|${m.id}|${u}|${left}`, a1 - a0, F.h, u, (g, W, H) => {
    const X = (a: number) => ((a - a0) / (a1 - a0)) * W;
    g.fillStyle = fillOf(g, p.tail, X(F.rootLE), 0, W, H);
    g.fillRect(0, 0, W, H);
    dress(g, p, "tail", W, H, G.P.fh * 0.36 * u, F.h * u, left, !left, (q) => {
      const { le, te } = finAt(G, q.y);
      return [X(le + (te - le) * q.x), H * (1 - q.y)];
    });
  });
  const on = (q: P3) => s.p(...q);
  flat(s.ctx, sheet, edge.map(on), [on(at(a0, F.rootZ + F.h)), on(at(a1, F.rootZ + F.h)), on(at(a0, F.rootZ))]);
}

/** The top of one half of the wing. `z(b)`: its height there. */
export function drawWingSkin(s: Iso, f: Frame, m: PlaneModel, G: Geom, p: OwnPaint, sg: number, edge: P2[], z: (b: number) => number) {
  const span = m.wing.span;
  const [a0, a1] = [G.aw, Math.max(G.TE(0), G.TE(span))];
  const u = fine(s.k);
  const left = sg > 0;
  const sheet = sheetOf(p, `wing|${m.id}|${u}|${left}`, span, a1 - a0, u, (g, W, H) => {
    const Y = (a: number) => ((a - a0) / (a1 - a0)) * H;
    g.fillStyle = fillOf(g, p.wings, 0, 0, W, H);
    g.fillRect(0, 0, W, H);
    dress(g, p, "wings", W, H, G.P.fh * 0.36 * u, m.wing.chord * u, left, left, (q) => {
      const b = q.x * span;
      return [q.x * W, Y(G.TE(b) + (G.LE(b) - G.TE(b)) * q.y)];
    });
  });
  const at = (a: number, b: number) => s.p(...f.at(a, sg * b), z(b));
  flat(s.ctx, sheet, edge.map(([x, y]) => {
    // How far out on the wing this corner is.
    const [o, q] = [f.at(0, 0), f.at(0, 1)];
    const b = Math.abs((x - o[0]) * (q[0] - o[0]) + (y - o[1]) * (q[1] - o[1]));
    return s.p(x, y, z(b));
  }), [at(a0, 0), at(a0, span), at(a1, 0)]);
}

/** Where a sticker is on the plane, for the side we look at. */
export function stickerPoint(f: Frame, G: Geom, span: number, part: Sticker["p"], x: number, y: number, near: number): P3 {
  if (part === "tail") {
    const { le, te } = finAt(G, y);
    return [...f.at(le + (te - le) * x, near * 0.14), G.fin.rootZ + G.fin.h * y] as P3;
  }
  if (part === "wings") {
    const b = x * span;
    return [...f.at(G.TE(b) + (G.LE(b) - G.TE(b)) * y, near * b), G.wingZ(b) + G.thRoot * (1 - 0.55 * x)] as P3;
  }
  const { P } = G;
  const a = x * P.L;
  const z = clamp(heightAt(G, a, down(y)), P.bot(a), P.topAll(a));
  return [...f.at(a, near * P.hw(a, z)), z] as P3;
}

/** For the paint shop: the middle of a sticker on the screen, and how far one unit to the right and one unit down of its sheet reach there. `unit`: size 1. */
export function stickerFrame(s: Iso, f: Frame, m: PlaneModel, G: Geom, q: Sticker, near: number) {
  const at = (x: number, y: number) => s.p(...stickerPoint(f, G, m.wing.span, q.p, x, y, near));
  const less = (a: P2, b: P2, d: number): P2 => [(a[0] - b[0]) / d, (a[1] - b[1]) / d];
  const mid = at(q.x, q.y);
  const o = s.p(...f.at(0, 0), 0);
  if (q.p === "tail") return { mid, right: less(s.p(...f.at(1, 0), 0), o, 1), down: less(o, s.p(...f.at(0, 0), 1), 1), unit: G.fin.h };
  if (q.p === "wings") return { mid, right: less(s.p(...f.at(0, near), 0), o, 1), down: less(s.p(...f.at(1, 0), 0), o, 1), unit: m.wing.chord };
  const { w, h } = bodySize(G);
  const e = 0.02;
  const [x, y] = [clamp(q.x, 0.2, 0.75), clamp(q.y, 0.2, 0.75)];
  return { mid, right: less(at(x + e, y), at(x - e, y), 2 * e * w), down: less(at(x, y - e), at(x, y + e), 2 * e * h), unit: h };
}

/** The place on the part that is nearest to (px, py) on the screen. */
export function stickerPlace(s: Iso, f: Frame, m: PlaneModel, G: Geom, q: Sticker, near: number, px: number, py: number) {
  const at = (x: number, y: number) => s.p(...stickerPoint(f, G, m.wing.span, q.p, x, y, near));
  let [x, y] = [q.x, q.y];
  for (let i = 0; i < 6; i++) {
    const e = 0.01;
    const p = at(x, y);
    const [x0, x1, y0, y1] = [at(x - e, y), at(x + e, y), at(x, y - e), at(x, y + e)];
    const [a, b, c, d] = [(x1[0] - x0[0]) / (2 * e), (y1[0] - y0[0]) / (2 * e), (x1[1] - x0[1]) / (2 * e), (y1[1] - y0[1]) / (2 * e)];
    const det = a * d - b * c;
    if (Math.abs(det) < 50) break;
    x = clamp(x + clamp((d * (px - p[0]) - b * (py - p[1])) / det, -0.2, 0.2), 0.02, 0.98);
    y = clamp(y + clamp((a * (py - p[1]) - c * (px - p[0])) / det, -0.2, 0.2), 0.04, 0.96);
  }
  return { x, y };
}
