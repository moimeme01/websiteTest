/**
 * THE MONDAY DEPARTURE
 * --------------------
 * Last week's plane leaves, one step of the departure procedure at a time. The
 * film stops at the end of each step until the pilot (you) presses the button;
 * components/WeekDeparture.tsx shows one number of the week at each step.
 *
 * On the ground it is the first half of the plane-change film (lib/gate-swap.ts).
 * Then the plane flies above the clouds, and the camera turns to the new gate.
 */
import { renderGate, trafficSeconds, GATE_RATIO, withGatePalette, type GateScene } from "./gate";
import { drawMover, mover, planSwap, renderSwap } from "./gate-swap";
import { hash, hiResRender, Iso, mix, rgb, type RGB } from "./iso";

export const STEPS = ["Gate", "Push-back", "Taxi", "Line-up", "Take-off", "Cruise", "New gate"] as const;
export const CRUISE = 5;
export const NEW_GATE = 6;

/** Seconds: clouds closing or opening, camera turning to the new gate, trucks parking there. */
const CLOUDS = 0.9;
const TURN = 0.9;
const ROT = 0.55;

export type DeparturePlan = ReturnType<typeof planDeparture>;

export function planDeparture(from: GateScene, to: GateScene) {
  const film = planSwap(from, from, true);
  const { T, swapAt } = film;
  const parking = to.model ? trafficSeconds(to, "park") : 0;
  const parkRate = Math.max(1, parking / 10);
  return {
    film,
    to,
    /** Film time at which each step starts and ends (it starts where the one before ends). */
    ends: [0, T.unhook.to, T.out.to, T.line.to, swapAt + CLOUDS * 2],
    /** The new gate has its own clock. */
    parked: TURN + parking / parkRate,
    parkRate,
  };
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Middle of each puff (share of the picture); they are spread evenly. */
const PUFF = Array.from({ length: 34 }, (_, i) => ({ x: ((i + 1) * 0.7549) % 1, y: ((i + 1) * 0.5698) % 1, r: 0.14 + ((i * 0.618) % 1) * 0.1 }));

/** Pixel clouds over the picture: 0 = clear, 1 = all white. They grow from the top right, where the plane flies. */
function clouds(canvas: HTMLCanvasElement, u: number) {
  if (u <= 0) return;
  const c = canvas.getContext("2d")!;
  const n = 64;
  const q = canvas.width / n;
  const rows = Math.ceil(canvas.height / q);
  const puffs = PUFF.map((p) => ({ x: p.x * n, y: p.y * rows, r: Math.max(0, u * 1.9 - ((1 - p.x + p.y) / 2) * 0.9) * p.r * n }));
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n; i++) {
      // How deep this pixel is inside the nearest puff.
      let deep = 0;
      for (const p of puffs) deep = Math.max(deep, p.r - Math.hypot(i - p.x, (j - p.y) * 1.35));
      if (deep <= 0 && u < 0.97) continue;
      c.fillStyle = deep > 1.6 || u >= 0.97 ? "#ffffff" : "#dcebf4";
      c.fillRect(Math.floor(i * q), Math.floor(j * q), Math.ceil(q), Math.ceil(q));
    }
}

/** Draw `step` at `t`: film time up to the cruise, seconds since the turn for the new gate. `ratio`: height / width. */
export function renderDeparture(canvas: HTMLCanvasElement, p: DeparturePlan, step: number, t: number, clock: number, width: number, scale: number, ratio = GATE_RATIO) {
  if (step === NEW_GATE) {
    const turned = Math.min(1, t / TURN);
    renderGate(canvas, { ...p.to, anim: { phase: "park", t: (t - TURN * 0.5) * p.parkRate, rot: -ROT * (1 - ease(turned)) } }, clock, width, scale, ratio);
    clouds(canvas, 1 - t / CLOUDS);
    return;
  }
  const air = t - p.film.swapAt;
  if (air < 0) {
    renderSwap(canvas, p.film, t, width, scale, clock, ratio);
    clouds(canvas, 1 + air / CLOUDS);
    return;
  }
  drawCruise(canvas, p, clock, width, scale, ratio);
  clouds(canvas, 1 - air / CLOUDS);
}

/* ---------- Above the clouds ---------- */

const SEA: RGB = [84, 168, 192];
/** Rows of a cloud: x, y, width, height, in cloud pixels. */
const PUFFS = [
  [[4, 0, 6, 3], [1, 2, 14, 3], [0, 4, 20, 3], [12, 1, 5, 3]],
  [[6, 0, 8, 3], [2, 2, 18, 3], [0, 4, 26, 4], [16, 1, 6, 3]],
  [[2, 0, 6, 2], [0, 2, 11, 2]],
];

function drawCruise(canvas: HTMLCanvasElement, p: DeparturePlan, clock: number, width: number, scale: number, ratio: number) {
  const W = Math.max(320, Math.round(width));
  const H = Math.round(W * ratio);
  const { from } = p.film;
  const war = !!from.scene.war;
  const wrap = (v: number, size: number, pad: number) => ((((v + pad) % (size + pad * 2)) + size + pad * 2) % (size + pad * 2)) - pad;
  hiResRender(canvas, W, H, scale, (base) =>
    withGatePalette(war, () => {
      const c = base.getContext("2d")!;
      const box = (x: number, y: number, w: number, h: number, col: RGB) => {
        c.fillStyle = rgb(col);
        c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
      };
      // The plane flies to the top right, so everything below moves to the bottom left.
      // `n` spreads them evenly over the sky.
      const at = (n: number, speed: number, pad: number) => [wrap(((n * 0.7549) % 1) * (W + pad * 2) - clock * speed * W, W, pad), wrap(((n * 0.5698) % 1) * (H + pad * 2) + (clock * speed * W) / 2, H, pad)];
      const sea = war ? mix(SEA, [110, 130, 120], 0.35) : SEA;
      box(0, 0, W, H, sea);
      const u = Math.max(1, W / 320);
      for (let i = 0; i < 90; i++) {
        const [x, y] = at(i, 0.02, 10);
        box(x, y, u * (3 + (i % 4)), u, mix(sea, [255, 255, 255], i % 3 ? 0.14 : 0.26));
      }
      // Two far islands.
      for (let i = 0; i < 2; i++) {
        const r = u * (17 + i * 9);
        const [x, y] = at(i + 2, 0.02, r * 3);
        for (const [grow, col] of [[1.35, mix(sea, [255, 255, 255], 0.22)], [1.12, [236, 214, 160]], [1, [128, 186, 104]], [0.5, [98, 156, 84]]] as [number, RGB][])
          for (let row = -r * 0.5 * grow; row < r * 0.5 * grow; row += u * 2) {
            const half = Math.sqrt(Math.max(0, 1 - (row / (r * 0.5 * grow)) ** 2)) * r * grow * (0.86 + 0.14 * hash(`ir${i}${Math.round(row / u / 4)}`));
            box(x - half, y + row, half * 2, u * 2 + 1, col);
          }
      }
      const layer = (first: number, n: number, speed: number, size: number, tint: number) => {
        for (let i = 0; i < n; i++) {
          const q = u * size;
          const [x, y] = at(first + i, speed, q * 28);
          for (const [dy, col] of [[1, mix([255, 255, 255], sea, tint + 0.22)], [0, mix([255, 255, 255], sea, tint)]] as [number, RGB][])
            for (const [a, b, w, h] of PUFFS[i % PUFFS.length]) box(x + a * q, y + (b + dy) * q, w * q, h * q, col);
        }
      };
      layer(1, 9, 0.05, 1.6, 0.3);
      layer(14, 5, 0.1, 2.4, 0.08);
      const m = from.m;
      const k = Math.min(W / (m.length + m.wing.span * 2 + 5), H / (m.length + m.wing.span + 3)) * 0.82;
      const mv = mover(from, [0, 0], Math.PI / 2, 0);
      const s = new Iso(c, W * 0.5, H * 0.52 + Math.sin(clock * 1.3) * u * 2.4, k);
      drawMover(s, mv, 0, clock, true);
      layer(31, 2, 0.42, 4, 0);
    }),
  );
}
