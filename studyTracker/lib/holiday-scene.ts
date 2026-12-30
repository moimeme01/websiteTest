/**
 * The stand of a holiday plane (see lib/holiday.ts): snow, a Christmas tree and
 * a train of sleighs in winter; a lagoon with a jetty and a beach in summer.
 * lib/gate.ts draws the close-up with it, lib/iso.ts the small one on the island.
 */
import type { HolidaySeason } from "./holiday";
import { circle, drawPerson, frame, mix, shade, withOutline, type Iso, type P2, type RGB } from "./iso";

export type HolidayStand = { sx0: number; x1: number; y1: number; XN: number; YP: number; L: number };

/** Even scatter: a number between 0 and 1 for item `i` of a list `k`. */
const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const RED: RGB = [206, 60, 54];
const GOLD: RGB = [245, 200, 66];
const SNOW: RGB = [250, 252, 255];
const CREAM: RGB = [250, 246, 234];
const LIGHTS: RGB[] = [[255, 226, 120], [236, 92, 80], [110, 190, 240], [130, 210, 120]];
const GIFTS: [RGB, RGB][] = [[RED, GOLD], [[66, 130, 190], [250, 250, 250]], [[70, 150, 90], RED], [GOLD, RED], [[150, 90, 170], [250, 250, 250]]];
const pr = (s: Iso, pts: P2[], z0: number, z1: number, c: RGB) => s.prism(pts, z0, z1, c, shade(c, 0.86), shade(c, 0.7));
const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** The water of the lagoon. */
const pond = (o: HolidayStand) => ({ x0: o.sx0 + 2.4, x1: o.x1 - 0.5, y0: 3.6, y1: o.y1 - 6.2 });

/** Ground of the stand, over the concrete. `t` moves the light on the water. */
export function holidayGround(s: Iso, season: HolidaySeason, o: HolidayStand, t: number) {
  const { sx0, x1, y1, XN, YP, L } = o;
  const winter = season === "winter";
  s.flat(rect(sx0, 0.5, x1 - 0.5, y1 - 0.5), 0.02, winter ? [240, 245, 250] : [236, 214, 160]);
  const dots: RGB[] = winter ? [[222, 232, 242], [252, 253, 255], [210, 224, 238]] : [[222, 198, 140], [246, 228, 180], [212, 186, 130]];
  for (let i = 0; i < 700; i++) s.px(sx0 + rnd(i, 1) * (x1 - sx0 - 0.6), 0.6 + rnd(i, 2) * (y1 - 1.2), 0.03, 1 + (i % 2), 1, dots[i % 3]);
  if (winter) {
    // A strip cleared for the plane, with banks of snow on both sides.
    s.flat(rect(sx0 + 1, YP - 1.6, x1 - 0.8, YP + 1.6), 0.04, [206, 216, 226]);
    for (const b of [-1.8, 1.8])
      for (let x = sx0 + 1; x < x1 - 1; x += 0.3) {
        const h = rnd(x, b);
        pr(s, circle(x, YP + b + h * 0.2, 0.24 + h * 0.18, 7), 0.02, 0.2 + h * 0.2, SNOW);
      }
    return;
  }
  const w = pond(o);
  s.flat(rect(w.x0 - 0.5, w.y0 - 0.5, w.x1, w.y1 + 0.5), 0.03, [206, 232, 226]);
  s.flat(rect(w.x0, w.y0, w.x1, w.y1), 0.04, [92, 190, 206]);
  s.flat(rect(w.x0 + 1.6, w.y0 + 1.2, w.x1, w.y1 - 1.2), 0.045, [70, 172, 196]);
  for (let i = 0; i < 70; i++) {
    const len = 0.4 + rnd(i, 3) * 0.9;
    const room = w.x1 - w.x0 - len - 0.6;
    const x = w.x0 + 0.3 + (((rnd(i, 4) * room + t * 0.12) % room) + room) % room;
    const y = w.y0 + 0.4 + rnd(i, 5) * (w.y1 - w.y0 - 0.8);
    if (Math.sin(t * 0.9 + i * 2.4) > -0.6) s.flat([[x, y], [x + len, y], [x + len, y + 0.07], [x, y + 0.07]], 0.05, [170, 226, 232]);
  }
  // The shadow of the floats rests on the water.
  for (const b of [-1.5, 1.5]) s.flat(rect(XN + 1.4, YP + b + 0.2, XN + L * 0.86, YP + b + 1), 0.055, [52, 146, 172]);
}

type Prop = { x: number; y: number; /** Moves it back in the drawing order. */ bias?: number; draw: (s: Iso) => void };

const outlined = (x: number, y: number, r: number, h: number, draw: (s: Iso) => void): Prop => ({ x, y, draw: (s) => withOutline(s, { x0: x - r, x1: x + r, y0: y - r, y1: y + r, z0: 0, z1: h }, draw) });

function gift(x: number, y: number, w: number, [c, r]: [RGB, RGB], z = 0): Prop {
  const top = z + w * 1.6;
  const p = outlined(x, y, w + 0.3, w * 2 + z + 1, (l) => {
    l.cube(x - w, y - w, x + w, y + w, z + 0.02, top, c);
    l.cube(x - w - 0.01, y - w * 0.24, x + w + 0.02, y + w * 0.24, z + 0.02, top + 0.02, r);
    l.cube(x - w * 0.24, y - w - 0.01, x + w * 0.24, y + w + 0.02, z + 0.02, top + 0.03, r);
    l.cube(x - w * 0.4, y - w * 0.15, x + w * 0.4, y + w * 0.15, top, top + w * 0.35, r);
    l.cube(x - w * 0.15, y - w * 0.4, x + w * 0.15, y + w * 0.4, top, top + w * 0.35, r);
  });
  return { ...p, bias: z };
}

function drawFir(l: Iso, x: number, y: number, h: number) {
  const w = h / 7;
  l.cube(x - 0.25 * w, y - 0.25 * w, x + 0.25 * w, y + 0.25 * w, 0, 0.12 * h, [120, 82, 54]);
  for (let i = 0; i < 5; i++) {
    const r = (2 - 0.36 * i) * w;
    const z = 0.1 * h + i * h * 0.17;
    pr(l, circle(x, y, r, 14), z, z + h * 0.12, [58, 128, 78]);
    pr(l, circle(x, y, r * 0.76, 14), z + h * 0.12, z + h * 0.17, [78, 150, 92]);
  }
  const st = h * 0.93;
  l.cube(x - 0.2 * w, y - 0.2 * w, x + 0.2 * w, y + 0.2 * w, st, st + 0.09 * h, GOLD);
  l.cube(x - 0.45 * w, y - 0.1 * w, x + 0.45 * w, y + 0.1 * w, st + 0.03 * h, st + 0.055 * h, GOLD);
}

function drawPalm(l: Iso, x: number, y: number, h: number) {
  const q = h / 5.4;
  for (let i = 0; i < 9; i++) {
    const e = i / 9;
    const [px, py] = [x + e * e * 0.7 * q, y - e * 0.2 * q];
    l.cube(px - 0.2 * q, py - 0.2 * q, px + 0.2 * q, py + 0.2 * q, e * h, (e + 0.13) * h, i % 2 ? [172, 124, 78] : [150, 106, 66]);
  }
  const [tx, ty] = [x + 0.7 * q, y - 0.2 * q];
  for (let a = 0; a < 8; a++)
    for (let j = 0; j < 6; j++) {
      const an = (a / 8) * Math.PI * 2 + 0.3;
      const r = (0.25 + j * 0.42) * q;
      const z = h + (0.7 + Math.sin((j / 5) * 2.3) * 0.7 - j * 0.26) * q;
      const w = (0.34 - 0.03 * j) * q;
      const [px, py] = [tx + Math.cos(an) * r, ty + Math.sin(an) * r];
      l.cube(px - w, py - w, px + w, py + w, z - 0.09 * q, z + 0.09 * q, (a + j) % 2 ? [84, 164, 86] : [104, 186, 98]);
    }
}

function snowman(x: number, y: number): Prop {
  return outlined(x, y, 1.3, 6, (l) => {
    for (const [r, a, b] of [[0.62, 0, 0.25], [0.85, 0.25, 0.9], [0.6, 0.9, 1.15], [0.48, 1.15, 1.3], [0.62, 1.3, 1.8], [0.4, 1.8, 2], [0.36, 2, 2.1], [0.5, 2.1, 3]]) pr(l, circle(x, y, r, 14), a, b, SNOW);
    pr(l, circle(x, y, 0.52, 12), 1.98, 2.14, RED);
    pr(l, circle(x, y, 0.55, 12), 3, 3.12, [40, 40, 46]);
    pr(l, circle(x, y, 0.34, 12), 3.12, 3.7, [40, 40, 46]);
    const e = Math.max(1, Math.round(l.k / 6));
    l.px(x + 0.5, y + 0.12, 2.75, e, e, [30, 30, 34]);
    l.px(x + 0.12, y + 0.5, 2.75, e, e, [30, 30, 34]);
    l.cube(x + 0.25, y + 0.25, x + 0.7, y + 0.7, 2.4, 2.52, [236, 130, 50]);
  });
}

function parasol(x: number, y: number, a: RGB): Prop {
  return outlined(x, y, 2, 4, (l) => {
    l.cube(x - 0.06, y - 0.06, x + 0.06, y + 0.06, 0, 2.9, [236, 236, 230]);
    const n = 12;
    const at = (i: number, r: number): P2 => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r];
    for (let ring = 0; ring < 4; ring++) {
      const r = 1.6 * (1 - ring * 0.24);
      const z = 2.35 + ring * 0.24;
      for (let i = 0; i < n; i++) {
        const [p, q] = [at(i, r), at(i + 1, r)];
        const col = i % 2 ? a : CREAM;
        const [mx, my] = at(i + 0.5, 1);
        if (mx - x + my - y > -0.1) l.poly([[...p, z], [...q, z], [...q, z + 0.12], [...p, z + 0.12]], shade(col, 0.8));
        l.poly([[x, y, z + 0.3], [...p, z + 0.12], [...q, z + 0.12]], col);
      }
    }
  });
}

function deckChair(x: number, y: number, c: RGB): Prop {
  return outlined(x, y, 1.4, 2, (l) => {
    for (const b of [-0.32, 0.32]) l.cube(x - 0.8, y + b - 0.04, x + 0.8, y + b + 0.04, 0.1, 0.32, [190, 140, 92]);
    for (let i = 0; i < 6; i++) l.cube(x - 0.8 + i * 0.2, y - 0.34, x - 0.62 + i * 0.2, y + 0.34, 0.32, 0.4, i % 2 ? c : CREAM);
    for (let i = 0; i < 5; i++) l.cube(x + 0.4 + i * 0.12, y - 0.34, x + 0.52 + i * 0.12, y + 0.34, 0.36 + i * 0.18, 0.54 + i * 0.18, i % 2 ? CREAM : c);
  });
}

const post = (x: number, y: number): Prop => ({ x, y, draw: (s) => s.cube(x - 0.08, y - 0.08, x + 0.08, y + 0.08, 0, 5, [150, 110, 76]) });

/** Everything that stands still around the plane. */
export function holidayProps(season: HolidaySeason, o: HolidayStand): Prop[] {
  const { sx0, x1, y1, YP } = o;
  if (season === "winter") {
    const out: Prop[] = [post(sx0 + 0.8, 1.2), post(x1 - 1.2, 1.2), outlined(sx0 + 2.6, y1 - 3, 2.6, 9.6, (l) => drawFir(l, sx0 + 2.6, y1 - 3, 7.6)), snowman(x1 - 3, y1 - 3.4)];
    [[4.8, 3.2, 0.6], [5.9, 4.1, 0.45], [4.3, 4.6, 0.42], [6.4, 2.4, 0.5]].forEach(([a, b, w], i) => out.push(gift(sx0 + a, y1 - b, w, GIFTS[i])));
    for (let i = 0; i < 3; i++) {
      const [x, y] = [sx0 + 6.4 + i * 3.1, 3];
      out.push(
        outlined(x, y, 2, 2, (l) => {
          for (const b of [-0.8, 0.8]) l.cube(x - 1.3, y + b - 0.06, x + 1.3, y + b + 0.06, 0.05, 0.18, [232, 186, 70]);
          l.cube(x - 1.2, y - 0.8, x + 1.2, y + 0.8, 0.35, 0.7, [180, 44, 42]);
          l.cube(x + 1.05, y - 0.8, x + 1.25, y + 0.8, 0.7, 1.3, [180, 44, 42]);
        }),
        gift(x - 0.55, y - 0.1, 0.45, GIFTS[i], 0.7),
        gift(x + 0.45, y + 0.1, 0.38, GIFTS[(i + 2) % 5], 0.7),
      );
    }
    return out;
  }
  const w = pond(o);
  const palm = (x: number, y: number, h: number) => outlined(x, y, 3, h + 2.4, (l) => drawPalm(l, x, y, h));
  const red: RGB = [230, 84, 70];
  const blue: RGB = [66, 150, 190];
  const out: Prop[] = [
    palm(sx0 + 1.8, y1 - 2.2, 6), palm(x1 - 2, y1 - 1.9, 5), palm(sx0 + 1.5, 2, 5.2),
    parasol(sx0 + 7.4, y1 - 3.2, red), deckChair(sx0 + 6.2, y1 - 1.9, red), deckChair(sx0 + 8.8, y1 - 1.9, blue),
    parasol(x1 - 6, y1 - 2.8, blue), deckChair(x1 - 4.6, y1 - 1.6, GOLD),
  ];
  // Surfboards, a lifebuoy on the water and the jetty.
  [GOLD, red, [66, 170, 180] as RGB].forEach((c, i) => {
    const x = sx0 + 4.6 + i * 0.55;
    out.push(outlined(x, 1.4, 0.8, 4.4, (l) => {
      for (let j = 0; j < 8; j++) {
        const h = 0.26 * Math.sin(((j + 1) / 9) * Math.PI) + 0.06;
        l.cube(x - 0.05, 1.4 - h, x + 0.05, 1.4 + h, j * 0.42, (j + 1) * 0.42, j === 4 ? CREAM : c);
      }
    }));
  });
  const [bx, by] = [w.x1 - 3, w.y0 + 1.4];
  out.push(outlined(bx, by, 1.2, 1.3, (l) => {
    for (const far of [true, false])
      for (let i = 0; i < 16; i++) {
        const a = ((i + 0.5) / 16) * Math.PI * 2;
        if (Math.cos(a) + Math.sin(a) < 0 !== far) continue;
        pr(l, circle(bx + Math.cos(a) * 0.6, by + Math.sin(a) * 0.6, 0.22, 8), 0.08, 0.44, i % 4 < 2 ? [240, 240, 236] : [226, 70, 60]);
      }
  }));
  for (let i = 0; i < 13; i++) {
    const [x, y] = [sx0 + 1.4 + i * 0.62, YP + 3.4];
    out.push({ x, y, bias: -30, draw: (s) => s.cube(x, y - 0.7, x + 0.55, y + 0.7, 0.28, 0.42, i % 2 ? [184, 136, 92] : [170, 124, 82]) });
  }
  return out;
}

/** People of the stand. They are drawn live, so they can move a little. */
export function holidayPeople(season: HolidaySeason, o: HolidayStand): { x: number; y: number; z: number; draw: (s: Iso, t: number) => void }[] {
  const { sx0, y1, YP } = o;
  const hat = season === "winter";
  const list: [number, number, RGB, number][] = hat
    ? [[sx0 + 4.6, 3.1, [200, 52, 48], 0], [sx0 + 7.6, y1 - 2.6, [70, 130, 80], 0], [sx0 + 8.6, y1 - 3.2, [90, 120, 180], 0]]
    : [[sx0 + 4.6, YP + 3.4, [214, 74, 60], 0.42], [sx0 + 6.2, YP + 3.7, [74, 122, 190], 0.42], [sx0 + 7.6, YP + 3.2, [240, 190, 70], 0.42]];
  return list.map(([x, y, shirt, z], i) => ({
    x, y, z,
    draw: (s, t) => {
      // A small hop now and then: they are on holiday.
      const hop = Math.max(0, Math.sin(t * 2.2 + i * 2.1) - 0.75) * 0.9;
      const zz = z + hop;
      drawPerson(s, x, y, zz + 0.03, shirt, 0, 1.2);
      if (!hat) return;
      s.cube(x - 0.25, y - 0.25, x + 0.25, y + 0.25, zz + 1.45, zz + 1.63, [250, 250, 250]);
      s.cube(x - 0.17, y - 0.17, x + 0.17, y + 0.17, zz + 1.63, zz + 1.95, RED);
    },
  }));
}

/** What glows and falls in winter: the lights on the string and in the tree, and the snow. */
export function holidayLights(s: Iso, o: HolidayStand, t: number) {
  const { sx0, x1, y1 } = o;
  const p = Math.max(2, Math.round(s.k / 4));
  const [a, b] = [sx0 + 0.8, x1 - 1.2];
  for (let i = 0; i <= 60; i++) {
    const e = i / 60;
    const [x, z] = [a + (b - a) * e, 5 - Math.sin(e * Math.PI) * 1.1];
    s.px(x, 1.2, z, 1, 1, [50, 50, 60]);
    if (i % 5 === 2) {
      const n = Math.floor(i / 5);
      const on = Math.sin(t * 2.5 + n * 1.7) > -0.5;
      s.px(x, 1.2, z - 0.2, p, p + 1, on ? LIGHTS[n % 4] : mix(LIGHTS[n % 4], [70, 70, 80], 0.6));
    }
  }
}
export function treeLights(s: Iso, o: HolidayStand, t: number) {
  const [x, y, h] = [o.sx0 + 2.6, o.y1 - 3, 7.6];
  const p = Math.max(2, Math.round(s.k / 4));
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 9; j++) {
      const an = (j / 9) * Math.PI * 2 + i;
      if (Math.cos(an) + Math.sin(an) <= -0.2) continue;
      const r = ((2 - 0.36 * i) * h) / 7;
      const c = ([GOLD, RED, [120, 190, 236], [250, 250, 250]] as RGB[])[(i + j) % 4];
      s.px(x + Math.cos(an) * r, y + Math.sin(an) * r, 1.1 + i * h * 0.17, p, p, Math.sin(t * 2 + i * 3 + j * 2.3) > -0.6 ? c : shade(c, 0.6));
    }
}
export function snowfall(s: Iso, o: HolidayStand, t: number) {
  for (let i = 0; i < 130; i++) {
    const fall = (rnd(i, 6) + t * (0.05 + (i % 3) * 0.012)) % 1;
    const x = rnd(i, 7) * o.x1 + Math.sin(t * 0.8 + i) * 0.3;
    s.px(x, rnd(i, 8) * o.y1, 13 * (1 - fall), 1 + (i % 3), 1 + (i % 3), [255, 255, 255]);
  }
}

/** The same stand on the island: `st` is the frame of the gate, `half` half its width. */
export function islandHoliday(season: HolidaySeason, st: ReturnType<typeof frame>, L: number, half: number): { ground: (s: Iso) => void; props: Prop[] } {
  const winter = season === "winter";
  const prop = (a: number, b: number, h: number): Prop => {
    const [x, y] = st.at(a, b);
    return { x, y, draw: (s) => (winter ? drawFir(s, x, y, h) : drawPalm(s, x, y, h)) };
  };
  return {
    ground: (s) => {
      s.flat(st.rect(0.4, L + 2, -half, half), 0.03, winter ? [238, 244, 250] : [236, 214, 160]);
      if (winter) s.flat(st.rect(0.6, L + 2, -1.4, 1.4), 0.04, [208, 218, 228]);
      else s.flat(st.rect(2.4, L + 2, -half + 2, half - 2), 0.04, [84, 184, 204]);
    },
    props: winter ? [prop(L + 0.6, half - 1.4, 7), prop(L + 0.6, -half + 1.4, 5.4)] : [prop(L + 0.8, half - 1, 6), prop(L + 0.8, -half + 1, 5)],
  };
}
