"use client";
import { useEffect, useRef } from "react";
import { liveryFor } from "@/config/airlines";
import { frame, getModel, Iso, type P2 } from "@/lib/iso";
import { seedOf, type OwnPaint, type Sticker } from "@/lib/paint";
import { drawPlane, drawPlaneShadow, planeGeom } from "@/lib/plane";
import { loadFonts, stickerFrame, stickerHalf, stickerPlace, toPixels } from "@/lib/skin";

type Drag = { kind: "turn"; x: number; ang: number } | { kind: "move"; i: number; dx: number; dy: number } | { kind: "size"; i: number };
type View = { s: Iso; f: ReturnType<typeof frame>; G: ReturnType<typeof planeGeom>; near: 1 | -1; dpr: number };

/** The size of one pixel of the plane, in points of the screen. */
const PIXEL = 1.5;

/** The picture for the nose at `ang`: does it show the left (1) or the right side (-1)? */
export const sideAt = (ang: number): 1 | -1 => (Math.cos(ang) - Math.sin(ang) > 0 ? 1 : -1);
const shows = (q: Sticker, near: 1 | -1) => q.m === "both" || (q.m === "left") === near > 0;
/** Where the turn button of a selected sticker is, and its corners. */
function corners(v: View, model: string, q: Sticker) {
  const { mid, right, down, unit } = stickerFrame(v.s, v.f, getModel(model, 1), v.G, q, v.near);
  const [hw, hh] = stickerHalf(q).map((h) => (h / 100) * q.s * unit) as P2;
  const [c, n] = [Math.cos((q.r * Math.PI) / 180), Math.sin((q.r * Math.PI) / 180)];
  const at = (x: number, y: number): P2 => {
    const [X, Y] = [x * hw * c - y * hh * n, x * hw * n + y * hh * c];
    return [mid[0] + X * right[0] + Y * down[0], mid[1] + X * right[1] + Y * down[1]];
  };
  /** A point of the screen, from the middle of the sticker, on its sheet. */
  const back = (px: number, py: number): P2 => {
    const det = right[0] * down[1] - right[1] * down[0] || 1;
    const [x, y] = [px - mid[0], py - mid[1]];
    return [(x * down[1] - y * down[0]) / det, (y * right[0] - x * right[1]) / det];
  };
  return { at, back, mid, hw, hh, c, n };
}

/** The plane in the paint shop. Drag next to a sticker to turn the plane, drag a sticker to move it. */
export default function PaintStage({ paint, model, ang, selected, onTurn, onSelect, onSticker }: { paint: OwnPaint; model: string; ang: number; selected: number; onTurn: (ang: number) => void; onSelect: (i: number) => void; onSticker: (i: number, change: Partial<Sticker>) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  const drag = useRef<Drag | null>(null);
  const layers = useRef<HTMLCanvasElement[]>([]);
  const now = useRef({ paint, model, ang, selected });
  now.current = { paint, model, ang, selected };

  const draw = useRef(() => {});
  draw.current = () => {
    const canvas = ref.current;
    if (!canvas) return;
    const { paint, model, ang, selected } = now.current;
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const [W, H] = [Math.round(box.width * dpr), Math.round(box.height * dpr)];
    if (canvas.width !== W || canvas.height !== H) [canvas.width, canvas.height] = [W, H];
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, W, H);
    const m = getModel(model, 1);
    const G = planeGeom(m);
    const mid = m.length * 0.47;
    // As big as it can be, whichever way it is turned.
    const reach = Math.max(m.length * 0.5, m.wing.span * 0.92) + 0.8;
    const k = Math.min(W / (reach * 2.95), H / (reach * 1.5 + G.fin.rootZ + G.fin.h));
    const [nx, ny] = [-Math.cos(ang) * mid, -Math.sin(ang) * mid];
    const spot: P2 = [W / 2, H * 0.5 + (G.fin.rootZ + G.fin.h) * 0.42 * k];
    // Drawn small, then shown big: every pixel of the plane is PIXEL points wide.
    const px = PIXEL * dpr;
    const [w, h] = [Math.ceil(W / px), Math.ceil(H / px)];
    const layer = (n: number) => {
      const c = (layers.current[n] ??= document.createElement("canvas"));
      if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
      const q = c.getContext("2d", { willReadFrequently: true })!;
      q.clearRect(0, 0, w, h);
      return q;
    };
    const small = new Iso(layer(0), spot[0] / px, spot[1] / px, k / px);
    drawPlaneShadow(small, nx, ny, ang, m, 0.5);
    const l = small.like(layer(1));
    l.smooth = true;
    drawPlane(l, nx, ny, ang, m, { livery: liveryFor(seedOf("paint-shop", { ...paint, name: paint.name.trim() || "MY AIRLINE" }), m) });
    toPixels(small.ctx, w, h);
    toPixels(l.ctx, w, h, [36, 38, 43]);
    g.imageSmoothingEnabled = false;
    for (const c of layers.current) g.drawImage(c, 0, 0, w * px, h * px);
    const s = new Iso(g, ...spot, k);

    const v: View = (view.current = { s, f: frame(nx, ny, ang), G, near: sideAt(ang), dpr });
    const q = paint.stickers[selected];
    if (!q || !shows(q, v.near)) return;
    const { at } = corners(v, model, q);
    for (const [color, wide] of [["#ffffff", 4], ["#b4531f", 2]] as const) {
      g.beginPath();
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.lineTo(...at(x, y));
      g.closePath();
      g.strokeStyle = color;
      g.lineWidth = wide * dpr;
      g.stroke();
    }
    g.beginPath();
    g.arc(...at(1, 1), 8 * dpr, 0, 7);
    g.fillStyle = "#b4531f";
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2.5 * dpr;
    g.stroke();
  };
  useEffect(() => {
    const id = requestAnimationFrame(() => draw.current());
    return () => cancelAnimationFrame(id);
  }, [paint, model, ang, selected]);
  useEffect(() => {
    const seen = new ResizeObserver(() => draw.current());
    seen.observe(ref.current!);
    void loadFonts().then(() => draw.current());
    return () => seen.disconnect();
  }, []);

  const spot = (e: React.PointerEvent): P2 => {
    const box = ref.current!.getBoundingClientRect();
    return [(e.clientX - box.left) * (view.current?.dpr ?? 1), (e.clientY - box.top) * (view.current?.dpr ?? 1)];
  };
  /** The sticker under the pointer, the selected one first. */
  const under = ([x, y]: P2) => {
    const v = view.current!;
    const order = paint.stickers.map((_, i) => i).reverse();
    if (paint.stickers[selected]) order.unshift(selected);
    return order.find((i) => {
      const q = paint.stickers[i];
      if (!shows(q, v.near)) return false;
      const { back, hw, hh, c, n } = corners(v, model, q);
      const [X, Y] = back(x, y);
      return Math.abs(X * c + Y * n) <= hw && Math.abs(Y * c - X * n) <= hh;
    });
  };
  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const v = view.current;
    if (!v || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = spot(e);
    const q = paint.stickers[selected];
    if (q && shows(q, v.near)) {
      const c = corners(v, model, q).at(1, 1);
      if (Math.hypot(p[0] - c[0], p[1] - c[1]) < 17 * v.dpr) {
        drag.current = { kind: "size", i: selected };
        return;
      }
    }
    const i = under(p);
    if (i === undefined) {
      drag.current = { kind: "turn", x: e.clientX, ang };
      return;
    }
    if (i !== selected) onSelect(i);
    const { mid } = corners(v, model, paint.stickers[i]);
    drag.current = { kind: "move", i, dx: mid[0] - p[0], dy: mid[1] - p[1] };
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [d, v] = [drag.current, view.current];
    if (!v) return;
    const p = spot(e);
    if (!d) {
      const q = paint.stickers[selected];
      const c = q && shows(q, v.near) ? corners(v, model, q).at(1, 1) : null;
      e.currentTarget.style.cursor = c && Math.hypot(p[0] - c[0], p[1] - c[1]) < 17 * v.dpr ? "nwse-resize" : under(p) === undefined ? "grab" : "move";
      return;
    }
    if (d.kind === "turn") return onTurn(d.ang - (e.clientX - d.x) / 130);
    const q = paint.stickers[d.i];
    if (!q) return;
    if (d.kind === "move") return onSticker(d.i, stickerPlace(v.s, v.f, getModel(model, 1), v.G, q, v.near, p[0] + d.dx, p[1] + d.dy));
    // The corner follows the pointer: size and turn at once.
    const { back, hw, hh } = corners(v, model, q);
    const [X, Y] = back(...p);
    let r = ((Math.atan2(Y, X) - Math.atan2(hh, hw)) * 180) / Math.PI;
    r = Math.round(((r + 540) % 360) - 180);
    for (const straight of [-180, -90, 0, 90, 180]) if (Math.abs(r - straight) < 5) r = straight;
    onSticker(d.i, { s: Math.min(3, Math.max(0.08, (q.s * Math.hypot(X, Y)) / Math.hypot(hw, hh))), r });
  };
  const key = (e: React.KeyboardEvent) => {
    const q = paint.stickers[selected];
    const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!go) return;
    e.preventDefault();
    if (!q) return onTurn(ang - go[0] * 0.15);
    onSticker(selected, { x: Math.min(0.98, Math.max(0.02, q.x + go[0] * 0.01 * sideAt(ang))), y: Math.min(0.96, Math.max(0.04, q.y + go[1] * 0.015)) });
  };
  const end = () => (drag.current = null);
  return <canvas ref={ref} className="paint-stage" role="img" tabIndex={0} aria-label="Your plane. Drag to turn it, or drag a sticker to move it. The arrow keys do the same." onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={key} />;
}
