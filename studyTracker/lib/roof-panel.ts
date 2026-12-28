/**
 * The sign on the terminal roof: the course (amber) and the activity (green)
 * of the running session. It rises out of a hatch in the roof. Used in focus
 * mode (lib/hangar.ts) and at the gates when friends visit (lib/gate.ts).
 *
 * The case is drawn with the pixels of the scene. The letters are drawn later
 * on the full-size canvas (see `onFineLayer` in lib/iso.ts): their pixels lie
 * in the slope of the sign, so they stay sharp.
 */
import { FONT7, onFineLayer, shade, type Iso, type RGB } from "./iso";

/** `rise`: 0 = inside the roof, 1 = up. */
export type RoofPanel = { course: string | null; activity: string | null; color: string | null; rise?: number };

/** The sign of a session, or null when there is nothing to show. */
export const roofPanel = (j: { course: string | null; activity: string | null; color: string | null } | null | undefined): RoofPanel | null =>
  j && (j.course || j.activity) ? { course: j.course, activity: j.activity, color: j.color } : null;

export const RISE_S = 1.6;
/** Slow at both ends. */
export const riseEase = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Where the sign stands. Along x the text runs with x; along y it runs against y (both go left to right on screen). */
export type PanelPlace = { axis: "x" | "y"; /** Left end. */ from: number; width: number; /** The front, on the other axis. */ front: number; roof: number; height: number };

const LEGS = 1.1;
const CASE: RGB = [58, 62, 74];
const STEEL: RGB = [150, 154, 162];
const AMBER = "#ffc64a";
const GREEN = "#8df0b2";

/** Characters that course names need and the scene font doesn't have. */
const MORE: Record<string, string> = {
  "&": "01100100101010001000101011001001101",
  "'": "00100001000100000000000000000000000",
  ",": "00000000000000000000001100010001000",
  "(": "00010001000100001000010000010000010",
  ")": "01000001000001000010000100010001000",
  "/": "00000000010001000100010001000000000",
  "!": "00100001000010000100001000000000100",
  "?": "01110100010000100010001000000000100",
  "#": "01010010101111101010111110101001010",
};
const glyph = (ch: string) => FONT7[ch] ?? MORE[ch];

/** Capitals without accents, as on a real airport sign. */
export const signText = (t: string) =>
  t.replace(/œ/gi, "oe").replace(/æ/gi, "ae").replace(/ß/g, "ss").replace(/[’‘]/g, "'").replace(/[–—_]/g, "-").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Smallest letter pixel, in world units. A longer text runs across the sign. */
const MIN_PX = 0.17;

export function drawRoofPanel(s: Iso, at: PanelPlace, panel: RoofPanel, t: number) {
  const { axis, from, width: w, front, roof, height: h } = at;
  const rise = panel.rise ?? 1;
  if (rise <= 0) return;
  const top = roof + (h + LEGS) * rise;
  const low = Math.max(roof, top - h);
  /** u: along the sign, d: depth from the front. */
  const box = (u0: number, u1: number, d0: number, d1: number, z0: number, z1: number, c: RGB) => {
    if (axis === "x") s.box(from + u0, front + d0, from + u1, front + d1, z0, z1, shade(c, 1.12), c, shade(c, 0.8));
    else s.box(front + d0, from - u1, front + d1, from - u0, z0, z1, shade(c, 1.12), shade(c, 0.8), c);
  };
  // The hatch.
  box(-0.5, w + 0.5, -0.95, 0.45, roof, roof + 0.22, [120, 118, 112]);
  box(-0.25, w + 0.25, -0.7, 0.2, roof + 0.2, roof + 0.24, [52, 54, 62]);
  if (low > roof) for (const u of [w * 0.12, w * 0.5, w * 0.88]) box(u - 0.17, u + 0.17, -0.45, -0.1, roof + 0.2, low, STEEL);
  box(0, w, -0.6, 0, low, top, CASE);

  const { k } = s;
  const [ox, oy] = axis === "x" ? s.p(from, front, top) : s.p(front, from, top);
  onFineLayer((c, scale) => {
    c.save();
    // From here 1 unit is 1 world unit: x along the sign, y down from its top.
    c.setTransform(scale * k, ((axis === "x" ? 1 : -1) * scale * k) / 2, 0, scale * k, scale * ox, scale * oy);
    c.beginPath();
    c.rect(0, 0, w, top - low);
    c.clip();
    const m = 0.28; // frame
    const H = h - 2 * m;
    c.fillStyle = "#14161c";
    c.fillRect(m, m, w - 2 * m, H);
    c.fillStyle = panel.color ?? "#c4c4bd";
    c.fillRect(m, m, 0.62, H);
    const x0 = m + 0.62 + 0.45;
    const room = w - m - 0.45 - x0;
    c.beginPath();
    c.rect(x0 - 0.1, m, room + 0.2, H);
    c.clip();
    const cells = (text: string) => text.length * 6 - 1;
    const size = (text: string, high: number) => Math.min(high / 7, Math.max(MIN_PX, room / cells(text)));
    const write = (text: string, y: number, p: number, color: string) => {
      c.fillStyle = color;
      const line = (x: number) => {
        if ([...text].every(glyph))
          [...text].forEach((ch, i) => {
            const g = glyph(ch);
            const cx = x + i * 6 * p;
            if (cx > x0 + room || cx + 5 * p < x0) return;
            for (let r = 0; r < 7; r++)
              for (let q = 0; q < 5; q++) {
                let n = 0;
                while (q + n < 5 && g[r * 5 + q + n] === "1") n++;
                if (n) c.fillRect(cx + q * p, y + r * p, n * p + 0.004, p + 0.004);
                q += n;
              }
          });
        else {
          // Another alphabet: a normal font.
          c.font = `700 ${7 * p * 1.25}px "JetBrains Mono", ui-monospace, monospace`;
          c.textBaseline = "middle";
          c.fillText(text, x, y + 3.5 * p, cells(text) * p);
        }
      };
      const long = cells(text) * p;
      if (long <= room + 0.01) return line(x0);
      // Too long: it runs across the sign, pixel by pixel, after a short stop.
      const turn = long + 18 * p;
      const run = (t * 12 * p) % (turn + 24 * p);
      const x = x0 - Math.round(Math.max(0, run - 24 * p) / p) * p;
      line(x);
      line(x + turn);
    };
    const course = signText(panel.course ?? "");
    const activity = signText(panel.activity ?? "");
    if (course && activity) {
      const a = size(course, H * 0.47);
      const b = Math.min(size(activity, H * 0.3), Math.max(a, MIN_PX));
      write(course, m + H * 0.1 + (H * 0.47 - 7 * a) / 2, a, AMBER);
      write(activity, m + H * 0.65 + (H * 0.27 - 7 * b) / 2, b, GREEN);
    } else {
      const text = course || activity;
      const a = size(text, H * 0.6);
      write(text, m + (H - 7 * a) / 2, a, course ? AMBER : GREEN);
    }
    c.restore();
  });
}
