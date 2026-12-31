/** The lounge of the friends' zone: glass walls, sofas, a coffee bar and the departure board with everybody's break. */
import { Iso, circle, drawPlaneOutlined, getModel, mix, shade, withOutline, type RGB } from "./iso";
import { liveryFor } from "@/config/airlines";
import type { GatePlane } from "./social";

const CREAM: RGB = [250, 246, 234];
const RED: RGB = [200, 84, 60];
const STEEL: RGB = [228, 232, 238];
/** Room size in units, and the height of its walls. */
const RW = 16;
const RD = 12;
const WALL = 6.2;

export type Sitter = { gate: number; shirt: RGB; hair: RGB; skin: RGB };
export type BoardRow = { name: string; time: string; /** The break is over. */ boarding: boolean };

type Seat = { x: number; y: number; sit?: boolean; /** Looks to the left of the picture (false: to the right). */ left?: boolean };
/** One for each gate, so nobody changes seat when somebody comes or leaves. */
const SEATS: Seat[] = [
  { x: 8.4, y: 3.8, sit: true, left: true },
  { x: 3.6, y: 7.5, sit: true },
  { x: 11.4, y: 8.7 },
  { x: 3.6, y: 5, sit: true },
  { x: 6.2, y: 3.8, sit: true, left: true },
  { x: 11.7, y: 6.6, left: true },
  { x: 9.6, y: 10.6, left: true },
  { x: 5.4, y: 10.5 },
  { x: 12.6, y: 4.2, left: true },
  { x: 7.5, y: 10.7 },
  { x: 1.4, y: 5.6 },
  { x: 11.8, y: 10.7, left: true },
];
const seatOf = (gate: number) => SEATS[gate % SEATS.length];

/** Where the name of the person of this gate goes. */
export function overHead(s: Iso, gate: number) {
  const { x, y, sit } = seatOf(gate);
  return s.p(x, y, sit ? 2.55 : 2.35);
}

/** Pixels per unit and the place of the origin, for a room that fits between the top bar and the cards. */
export function loungeCamera(w: number, h: number, top: number, low: number) {
  const k = Math.min((w - 24) / 29.5, (h - top - low) / 22);
  return { k, ox: w / 2 - 2 * k, oy: top + (h - top - low - 22 * k) / 2 + 6.8 * k };
}

/** The floor, the walls and the empty board: everything behind the people. */
export function drawRoom(s: Iso, night: boolean) {
  const glass: RGB = night ? [58, 84, 124] : [168, 214, 232];
  const floor: RGB = [206, 196, 178];
  s.box(-0.5, -0.5, RW + 0.5, RD + 0.5, -1.4, -0.05, [236, 214, 160], [134, 98, 66], [104, 74, 50]);
  s.box(0, 0, RW, RD, -0.3, 0, floor, shade(floor, 0.8), shade(floor, 0.66));
  for (let i = 0; i < RW; i += 2) for (let j = 0; j < RD; j += 2) if ((i + j) % 4) s.flat([[i, j], [i + 2, j], [i + 2, j + 2], [i, j + 2]], 0.01, [214, 205, 188]);
  s.flat([[2.6, 2.8], [12, 2.8], [12, 9.6], [2.6, 9.6]], 0.02, [74, 104, 150]);
  s.flat([[2.9, 3.1], [11.7, 3.1], [11.7, 9.3], [2.9, 9.3]], 0.03, [92, 124, 172]);
  s.poly([[0, 0, 0], [0, RD, 0], [0, RD, WALL], [0, 0, WALL]], glass);
  for (let y = 0; y <= RD; y += 2) s.cube(-0.1, y - 0.08, 0.05, y + 0.08, 0, WALL, STEEL);
  s.cube(-0.2, -0.2, 0.1, RD + 0.1, WALL, WALL + 0.35, CREAM);
  s.cube(-0.1, 0, 0.08, RD, 0, 0.45, CREAM);
  s.poly([[0, 0, 0], [RW, 0, 0], [RW, 0, WALL], [0, 0, WALL]], shade(glass, 0.92));
  for (let x = 0; x <= RW; x += 2) s.cube(x - 0.08, -0.1, x + 0.08, 0.05, 0, WALL, STEEL);
  s.cube(-0.2, -0.2, RW + 0.1, 0.1, WALL, WALL + 0.35, CREAM);
  s.cube(0, -0.1, RW, 0.08, 0, 0.45, CREAM);
  const at = (x0: number, x1: number, z0: number, z1: number, y: number, c: RGB) => s.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], c);
  at(BX0 - 0.15, BX1 + 0.15, 1.9, BZ + 0.15, 0.1, [60, 64, 74]);
  at(BX0, BX1, 2.05, BZ, 0.12, [18, 20, 26]);
}

/** The board on the right wall. */
const BX0 = 2.6;
const BX1 = 15;
const BZ = 5.95;
/** More people than this do not fit: the first to leave are shown. */
export const BOARD_ROWS = 6;

/** What the board says. Sharp text, written along the wall. */
export function drawBoard(s: Iso, rows: BoardRow[]) {
  const c = s.ctx;
  const [u, v] = s.p(BX0, 0.12, BZ);
  c.save();
  // 100 = one unit of the room.
  c.transform(s.k / 100, s.k / 200, 0, s.k / 100, u, v);
  c.textBaseline = "middle";
  const font = (px: number) => (c.font = `700 ${px}px "JetBrains Mono", ui-monospace, Menlo, monospace`);
  font(56);
  c.fillStyle = "#ffc64a";
  c.fillText("DEPARTURES", 30, 44);
  font(32);
  c.fillStyle = "#9aa0ac";
  c.textAlign = "right";
  c.fillText("BREAKS", 1210, 44);
  c.textAlign = "left";
  c.fillStyle = "#3a3f4a";
  c.fillRect(30, 82, 1180, 4);
  const step = Math.min(84, 290 / Math.max(1, rows.length));
  const f = step / 84;
  rows.forEach((r, i) => {
    const y = 90 + step * (i + 0.5);
    c.fillStyle = "#23262f";
    c.fillRect(30, y - 37 * f, 1180, 74 * f);
    font(56 * f);
    c.fillStyle = "#fff";
    c.fillText(r.name, 50, y);
    c.fillStyle = r.boarding ? "#6fe08c" : "#ffc64a";
    c.fillText(r.boarding ? "NOW BOARDING" : r.time, 380, y);
    if (!r.boarding) c.fillText("BEFORE DEPARTURE", 640, y, 555);
  });
  c.restore();
}

function person(s: Iso, p: Sitter) {
  const { x, y, sit, left } = seatOf(p.gate);
  const z = sit ? 0.45 : 0;
  const q = 0.62;
  const trousers: RGB = [66, 74, 104];
  withOutline(s, { x0: x - 0.8, x1: x + 0.8, y0: y - 0.8, y1: y + 0.8, z0: z, z1: z + 2.6 }, (l) => {
    // Drawn looking to the left; the others are the same with x and y exchanged.
    const cube = (a: number, b: number, c: number, d: number, e: number, f: number, co: RGB) =>
      left ? l.cube(x + a * q, y + b * q, x + c * q, y + d * q, z + e * q, z + f * q, co) : l.cube(x + b * q, y + a * q, x + d * q, y + c * q, z + e * q, z + f * q, co);
    if (sit) {
      cube(-0.62, -0.62, 0.62, 0.62, 0.08, 0.6, trousers);
      cube(-0.45, -0.45, 0.45, 0.45, 0.6, 1.75, p.shirt);
      cube(-0.38, -0.38, 0.38, 0.38, 1.75, 2.55, p.skin);
      cube(-0.43, -0.43, 0.43, 0.2, 2.4, 2.85, p.hair);
    } else {
      if (left) {
        cube(-0.35, -0.3, -0.02, 0.3, 0, 1, trousers);
        cube(0.02, -0.3, 0.35, 0.3, 0, 1, trousers);
      } else {
        cube(0.02, -0.3, 0.35, 0.3, 0, 1, trousers);
        cube(-0.35, -0.3, -0.02, 0.3, 0, 1, trousers);
      }
      cube(-0.45, -0.4, 0.45, 0.4, 1, 2.2, p.shirt);
      cube(-0.36, -0.36, 0.36, 0.36, 2.2, 3, p.skin);
      cube(-0.42, -0.42, 0.42, 0.2, 2.85, 3.3, p.hair);
    }
  });
}

/** The furniture and the people. */
export function drawPeople(s: Iso, people: Sitter[]) {
  const list: { d: number; f: () => void }[] = [];
  const add = (x: number, y: number, f: () => void, before = 0) => list.push({ d: x + y + before, f });
  const soft = mix(RED, [255, 255, 255], 0.15);
  add(3.4, 6.4, () =>
    withOutline(s, { x0: 2.4, x1: 4.4, y0: 3.6, y1: 9.2, z0: 0, z1: 2 }, (l) => {
      l.cube(2.6, 4, 3.05, 8.8, 0, 1.35, RED);
      l.cube(3.05, 4, 4, 8.8, 0, 0.55, soft);
      l.cube(2.6, 8.5, 4, 8.8, 0, 0.85, RED);
    }), -3);
  add(7.6, 3.7, () =>
    withOutline(s, { x0: 4.8, x1: 10.4, y0: 2.7, y1: 4.7, z0: 0, z1: 2 }, (l) => {
      l.cube(5.3, 2.9, 9.9, 3.35, 0, 1.35, RED);
      l.cube(5.3, 3.35, 9.9, 4.3, 0, 0.55, soft);
      l.cube(9.6, 2.9, 9.9, 4.3, 0, 0.85, RED);
    }), -3);
  add(7, 6.6, () =>
    withOutline(s, { x0: 5.8, x1: 8.2, y0: 5.4, y1: 7.8, z0: 0, z1: 1.6 }, (l) => {
      const wood: RGB = [190, 140, 92];
      l.cube(6.9, 6.5, 7.1, 6.7, 0, 0.75, [90, 92, 98]);
      l.prism(circle(7, 6.6, 1.1, 16), 0.75, 0.9, wood, shade(wood, 0.85), shade(wood, 0.7));
      l.cube(6.85, 6.5, 7.08, 6.73, 0.9, 1.2, CREAM);
      l.cube(7.25, 6.3, 7.45, 6.5, 0.9, 1.2, [200, 55, 45]);
    }));
  for (const [x, y] of [[1.2, 1.3], [14.8, 1.6], [1.3, 10.8]])
    add(x, y, () =>
      withOutline(s, { x0: x - 1, x1: x + 1, y0: y - 1, y1: y + 1, z0: 0, z1: 3 }, (l) => {
        l.prism(circle(x, y, 0.35, 12), 0, 0.6, [214, 120, 76], [186, 100, 62], [160, 84, 52]);
        l.prism(circle(x, y, 0.6, 10), 0.6, 1.4, [84, 160, 84], [72, 138, 72], [59, 112, 59]);
        l.prism(circle(x, y, 0.38, 10), 1.4, 2, [112, 184, 96], [96, 158, 83], [78, 129, 67]);
      }));
  add(13.6, 8.6, () =>
    withOutline(s, { x0: 12.6, x1: 15, y0: 6.5, y1: 11, z0: 0, z1: 3 }, (l) => {
      l.cube(13, 6.9, 14.4, 10.4, 0, 1.3, [150, 104, 70]);
      l.cube(12.9, 6.8, 14.5, 10.5, 1.3, 1.45, CREAM);
      l.cube(13.3, 7.2, 14.1, 8.2, 1.45, 2.3, [70, 74, 84]);
      l.cube(13.5, 9, 13.8, 9.3, 1.45, 1.8, [200, 55, 45]);
      l.cube(13.5, 9.6, 13.8, 9.9, 1.45, 1.8, CREAM);
    }));
  for (const p of people) {
    const { x, y } = seatOf(p.gate);
    add(x, y, () => person(s, p), 0.4);
  }
  list.sort((a, b) => a.d - b.d).forEach((o) => o.f());
}

/** The sea around the room. `w`, `h` in pixels. */
export function drawSea(c: CanvasRenderingContext2D, w: number, h: number, night: boolean, px: number) {
  c.fillStyle = night ? "rgb(24,52,82)" : "#5cb2c4";
  c.fillRect(0, 0, w, h);
  const n = Math.min(260, Math.round((w * h) / (px * px * 7600)));
  for (let i = 0; i < n; i++) {
    c.fillStyle = night ? (i % 2 ? "#2f6290" : "#28557f") : i % 2 ? "#96d6e2" : "#74c3d2";
    c.fillRect((i * 367 * px) % w, (i * 211 * px) % h, (8 + (i % 3) * 4) * px, 3 * px);
  }
}

/** My plane on its own ground: the picture of "Home". */
export function drawAtHome(c: CanvasRenderingContext2D, w: number, h: number, plane: GatePlane, night: boolean, px: number) {
  drawSea(c, w, h, night, px);
  const k = Math.min(w / 48, h / 27);
  const s = new Iso(c, w / 2 - 1.5 * k, h / 2 - 9.5 * k, k);
  const grass: RGB = [118, 190, 104];
  s.box(-0.5, -0.5, 23.5, 20.5, -1.6, -0.05, [236, 214, 160], [134, 98, 66], [104, 74, 50]);
  s.box(0, 0, 23, 20, -0.3, 0, grass, shade(grass, 0.8), shade(grass, 0.66));
  s.flat([[1.5, 1.5], [21.5, 1.5], [21.5, 18.5], [1.5, 18.5]], 0.01, [172, 176, 184]);
  s.flat([[1.5, 16.2], [21.5, 16.2], [21.5, 16.5], [1.5, 16.5]], 0.02, [250, 206, 40]);
  s.flat([[11.3, 3], [11.6, 3], [11.6, 16.4], [11.3, 16.4]], 0.02, [250, 206, 40]);
  const m = getModel(plane.model, 1);
  drawPlaneOutlined(s, 11.5, 10 - m.length / 2, Math.PI / 2, m, { livery: liveryFor(plane.seed, m, plane.paint) });
}
