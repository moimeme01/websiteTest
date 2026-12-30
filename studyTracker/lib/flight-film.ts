/**
 * What makes the flight look good: the plane tilts when it climbs, lands and
 * turns, folds its wheels away, leaves smoke at touch-down and thin trails from
 * its wing tips, and there are clouds under and over it. Drawn at the sharpness
 * of the screen.
 */
import type { Livery } from "@/config/airlines";
import type { PlaneModel } from "@/config/plane-models";
import type { FlightPose } from "./flight";
import { Iso, withOutline, type P2, type PlanePart } from "./iso";
import { drawCastShadow, drawPlane } from "./plane";
import { sprite, type Sprite } from "./zone";

/** An Iso camera that sees everything tilted around (0, 0, `h`): nose up by `pitch`, right wing down by `bank`. */
class Tilted extends Iso {
  private t = { ch: 1, sh: 0, cp: 1, sp: 0, cb: 1, sb: 0, h: 0 };
  tilt(heading: number, pitch: number, bank: number, h: number) {
    this.t = { ch: Math.cos(heading), sh: Math.sin(heading), cp: Math.cos(pitch), sp: Math.sin(pitch), cb: Math.cos(bank), sb: Math.sin(bank), h };
    return this;
  }
  like(ctx: CanvasRenderingContext2D, ox = this.ox, oy = this.oy) {
    const s = new Tilted(ctx, ox, oy, this.k);
    s.t = this.t;
    return s;
  }
  p(x: number, y: number, z = 0): P2 {
    const { ch, sh, cp, sp, cb, sb, h } = this.t;
    const a = x * ch + y * sh;
    const b = -x * sh + y * ch;
    const z0 = z - h;
    const b1 = b * cb + z0 * sb;
    const z1 = z0 * cb - b * sb;
    const a1 = a * cp - z1 * sp;
    const z2 = z1 * cp + a * sp + h;
    return super.p(a1 * ch - b1 * sh, a1 * sh + b1 * ch, z2);
  }
}

const FLYING = new Set<PlanePart>(["body", "wingL", "wingR", "engL", "engR", "stabL", "stabR", "fin"]);

/** The plane with its middle at the sprite's point. `wheels`: down. */
export function flyingPlane(m: PlaneModel, livery: Livery, heading: number, pitch: number, bank: number, wheels: boolean, k: number, night: boolean): Sprite {
  const ang = heading + Math.PI;
  const R = (Math.max(m.length / 2, m.wing.span) + 2) * 1.25;
  const [nx, ny] = [(-Math.cos(ang) * m.length) / 2, (-Math.sin(ang) * m.length) / 2];
  return sprite(0, 0, R, m.height + 8, k, (flat) => {
    const s = new Tilted(flat.ctx, flat.ox, flat.oy, k).tilt(heading, pitch, bank, m.height * 0.3);
    withOutline(s, { x0: -R, x1: R, y0: -R, y1: R, z0: -2, z1: m.height + 6 }, (l) => drawPlane(l, nx, ny, ang, m, { livery, noText: true, only: wheels ? undefined : FLYING }), night ? [16, 20, 38] : [44, 52, 70]);
    if (night) {
      const c = flat.ctx;
      c.globalCompositeOperation = "source-atop";
      c.fillStyle = "rgba(22,30,74,.5)";
      c.fillRect(0, 0, c.canvas.width, c.canvas.height);
      c.globalCompositeOperation = "source-over";
    }
  });
}
export function planeShade(m: PlaneModel, heading: number, k: number): Sprite {
  const ang = heading + Math.PI;
  const R = Math.max(m.length / 2, m.wing.span) + 3;
  return sprite(0, 0, R, 1, k, (s) => drawCastShadow(s, (-Math.cos(ang) * m.length) / 2, (-Math.sin(ang) * m.length) / 2, ang, m, 0, [-99, -99, 99, 99]));
}

/* ---------- Clouds ---------- */

const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** A few cloud pictures: round heads, a flat foot, lit from the top left. */
export function cloudPictures(night: boolean): HTMLCanvasElement[] {
  const tones = night ? [[74, 88, 128], [96, 112, 154], [122, 138, 180], [146, 162, 202]] : [[196, 214, 230], [222, 234, 243], [242, 248, 252], [255, 255, 255]];
  return Array.from({ length: 5 }, (_, n) => {
    const [w, h] = [150 + n * 14, 74];
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const heads = Array.from({ length: 9 }, (_, i) => {
      const e = i / 8;
      const r = (10 + 20 * Math.sin(Math.PI * (0.12 + e * 0.76))) * (0.75 + rnd(n * 20 + i, 1) * 0.4);
      return { x: 20 + e * (w - 40), y: h - 12 - r * 0.62 - rnd(n * 20 + i, 2) * 10 * Math.sin(Math.PI * e), r };
    });
    const x = c.getContext("2d")!;
    const img = x.createImageData(w, h);
    for (let v = 0; v < h; v++)
      for (let u = 0; u < w; u++) {
        let lit = -9;
        let inside = false;
        for (const q of heads) {
          const [dx, dy] = [(u - q.x) / q.r, (v - q.y) / (q.r * 0.86)];
          const d = dx * dx + dy * dy;
          if (d > 1 || v > h - 8 - (Math.abs(u / w - 0.5) > 0.4 ? 3 : 0)) continue;
          inside = true;
          lit = Math.max(lit, Math.sqrt(1 - d) * 0.5 - dy * 0.62 - dx * 0.22);
        }
        if (!inside) continue;
        const foot = Math.max(0, (v - h * 0.62) / (h * 0.3));
        const tone = tones[Math.max(0, Math.min(3, Math.floor((lit - foot * 0.55 + 0.32) * 3.4)))];
        img.data.set([...tone, 255], (v * w + u) * 4);
      }
    x.putImageData(img, 0, 0);
    return c;
  });
}

export type Cloud = { x: number; y: number; h: number; size: number; pic: number };
/** Clouds along the way, some under the plane and some over it. In island units. */
export function cloudsAlong(at: (t: number) => FlightPose, from: number, to: number, free: (x: number, y: number, h: number) => boolean): Cloud[] {
  const out: Cloud[] = [];
  const n = Math.max(8, Math.round((to - from) * 7));
  for (let i = 0; i < n; i++) {
    const e = (i + 0.5) / n;
    const p = at(from + (to - from) * (0.12 + e * 0.72));
    const over = i % 4 === 1;
    const side = (rnd(i, 5) - 0.5) * 340;
    const c: Cloud = { x: p.x + Math.cos(p.heading + 1.57) * side + (rnd(i, 7) - 0.5) * 60, y: p.y + Math.sin(p.heading + 1.57) * side + (rnd(i, 8) - 0.5) * 60, h: over ? 74 + rnd(i, 6) * 16 : 16 + rnd(i, 6) * 14, size: (over ? 0.62 : 0.34) * (0.7 + rnd(i, 9) * 0.6), pic: i % 5 };
    if (free(c.x, c.y, c.h)) out.push(c);
  }
  return out;
}
