/** Draws the land of an island (lib/island.ts): coast, beaches, runways, and its sights. */
import { C, Iso, circle, drawTree, frame, hash, mix, rgb, shade, type P2, type RGB } from "./iso";
import { noise, type Contour, type Land, type RunwayPlace } from "./island";

/** Height of the land above the sea. */
export const SLAB = 7;
const SAND: RGB = [240, 218, 160];
const SAND_D: RGB = [214, 186, 128];
const FOAM: RGB = [190, 232, 238];
const ROCK: RGB = [138, 136, 134];
const WOOD: RGB = [160, 118, 76];

export type Obj = { depth: number; draw: () => void };
const pr = (s: Iso, pts: P2[], z0: number, z1: number, c: RGB) => s.prism(pts, z0, z1, c, shade(c, 0.84), shade(c, 0.68));

export function fillLoops(s: Iso, loops: Contour[], z: number, color: RGB) {
  const c = s.ctx;
  c.beginPath();
  for (const l of loops) {
    l.forEach(([x, y], i) => {
      const [u, v] = s.p(x, y, z);
      if (i) c.lineTo(u, v);
      else c.moveTo(u, v);
    });
    c.closePath();
  }
  c.fillStyle = rgb(color);
  c.fill("evenodd");
}

/** The sides of the land that face the viewer. */
function cliffs(s: Iso, loops: Contour[], z0: number, z1: number, left: RGB, right: RGB) {
  const c = s.ctx;
  c.lineWidth = 1;
  for (const l of loops)
    for (let i = 0; i < l.length; i++) {
      const a = l[i];
      const b = l[(i + 1) % l.length];
      const nx = b[1] - a[1];
      const ny = a[0] - b[0];
      if (nx + ny <= 0) continue;
      const col = mix(left, right, (nx / (Math.abs(nx) + Math.abs(ny)) + 1) / 2);
      const p = [s.p(a[0], a[1], z0), s.p(b[0], b[1], z0), s.p(b[0], b[1], z1), s.p(a[0], a[1], z1)];
      c.beginPath();
      p.forEach(([u, v], j) => (j ? c.lineTo(u, v) : c.moveTo(u, v)));
      c.closePath();
      c.fillStyle = c.strokeStyle = rgb(col);
      c.fill();
      // Closes the hairline between two neighbours.
      c.stroke();
    }
}

export function drawLand(s: Iso, land: Land) {
  fillLoops(s, land.shallow, -SLAB, mix(C.water, [255, 255, 255], 0.16));
  fillLoops(s, land.foam, -SLAB, FOAM);
  if (land.beach.length) {
    cliffs(s, land.beach, -SLAB, -SLAB + 0.8, SAND_D, SAND_D);
    fillLoops(s, land.beach, -SLAB + 0.8, SAND);
  }
  cliffs(s, land.coast, land.beach.length ? -SLAB + 0.6 : -SLAB, -2, C.earthL, C.earthR);
  // Pebbles in the earth.
  let n = 0;
  for (const l of land.coast)
    for (let i = 0; i < l.length; i += 3) {
      const a = l[i];
      const b = l[(i + 1) % l.length];
      const nx = b[1] - a[1];
      const ny = a[0] - b[0];
      if (nx + ny <= 0 || hash(`pe${n++}`) < 0.55) continue;
      s.px(a[0], a[1], -2.8 - hash(`pz${n}`) * (SLAB - 4), 2, 1, ny > nx ? [96, 70, 48] : [86, 62, 42]);
    }
  cliffs(s, land.coast, -2, 0, C.grassL, C.grassR);
  fillLoops(s, land.coast, 0, C.grass);
  const B = land.box;
  const count = Math.min(1600, ((B.x1 - B.x0) * (B.y1 - B.y0)) / 60);
  for (let i = 0; i < count; i++) {
    const x = B.x0 + hash(`gx${i}`) * (B.x1 - B.x0);
    const y = B.y0 + hash(`gy${i}`) * (B.y1 - B.y0);
    if (land.at(x, y) < -1) s.px(x, y, 0, 1, 1, i % 3 ? shade(C.grass, 0.86) : mix(C.grass, [255, 255, 200], 0.35));
  }
}

/** Taxiway bridges over the strait: one under each of these lines. */
export function drawBridges(s: Iso, land: Land, lines: P2[][]) {
  for (const line of lines) {
    // A point every 3 units, on the part over the water.
    const steps = line.filter((_, i) => i % 4 === 0);
    const wet = steps.map(([x, y]) => land.at(x, y) > -4);
    const over = steps.filter((_, i) => wet[i - 1] || wet[i] || wet[i + 1]);
    const parts = over.slice(1).map((b, i) => ({ a: over[i], b })).sort((p, q) => p.a[0] + p.a[1] - q.a[0] - q.a[1]);
    const piece = ({ a, b }: { a: P2; b: P2 }, half: number) => frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])).rect(-0.3, Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.3, -half, half);
    parts.forEach((p, i) => i % 2 === 0 && s.prism(piece({ a: p.a, b: [p.a[0] + (p.b[0] - p.a[0]) / 2, p.a[1] + (p.b[1] - p.a[1]) / 2] }, 5.4), -SLAB, -1.4, [150, 154, 160], [130, 134, 140], [108, 112, 120]));
    for (const p of parts) s.prism(piece(p, 6.6), -1.6, 0, [186, 190, 194], [150, 154, 160], [124, 128, 136]);
    // The roadway, on top of every piece.
    for (const p of parts) s.flat(piece(p, 6.6), 0, [186, 190, 194]);
    for (const p of parts) s.flat(piece(p, 5.2), 0.005, C.tarmac);
  }
}

export function drawRunway(s: Iso, r: RunwayPlace) {
  const L = r.along === "x" ? r.x1 - r.x0 : r.y1 - r.y0;
  const f = r.along === "x" ? frame(r.x0, (r.y0 + r.y1) / 2, 0) : frame((r.x0 + r.x1) / 2, r.y0, Math.PI / 2);
  s.flat(f.rect(0, L, -6, 6), 0.02, C.runway);
  for (let a = 8; a < L - 9; a += 9) s.flat(f.rect(a, a + 4.5, -0.6, 0.6), 0.03, C.white);
  for (const a of [2, L - 5]) for (let j = 0; j < 4; j++) s.flat(f.rect(a, a + 3, -5 + j * 2.8, -3.8 + j * 2.8), 0.03, C.white);
  for (let a = 2; a < L; a += 6) for (const b of [-6.6, 6.6]) s.px(...f.at(a, b), 0.1, 1, 1, [250, 230, 140]);
}

/* ---------- Sights ---------- */

function cone(s: Iso, x: number, y: number, r: number, h: number, steps: number, seed: number, color: (t: number) => RGB, top = 0.2) {
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const q = r * (1 - t * (1 - top));
    const pts = circle(0, 0, 1, 22).map(([a, b], j) => [x + a * q * (1 + 0.12 * noise(j * 0.9, i * 0.35, seed)), y + b * q * (1 + 0.12 * noise(j * 0.9, i * 0.35, seed))] as P2);
    pr(s, pts, t * h, ((i + 1) / steps) * h, color(t));
  }
}

function house(s: Iso, x: number, y: number, i: number) {
  const roof = ([[196, 84, 62], [178, 70, 58], [92, 112, 140], [206, 120, 66]] as RGB[])[i % 4];
  const wall = ([[246, 238, 220], [238, 222, 190], [230, 234, 236]] as RGB[])[i % 3];
  s.cube(x - 2, y - 1.6, x + 2, y + 1.6, 0, 2.6, wall);
  s.px(x - 0.7, y + 1.6, 1.4, 2, 3, [80, 100, 130]);
  s.cube(x - 2.3, y - 1.9, x + 2.3, y + 1.9, 2.6, 3.3, roof);
  s.cube(x - 1.8, y - 1.1, x + 1.8, y + 1.1, 3.3, 4.1, roof);
  s.cube(x - 1.4, y - 0.4, x + 1.4, y + 0.4, 4.1, 4.7, shade(roof, 1.08));
}

function palm(s: Iso, x: number, y: number, z: number, i: number) {
  const h = 5 + (i % 3);
  for (let q = 0; q < 5; q++) s.cube(x - 0.35 + q * 0.16, y - 0.35, x + 0.35 + q * 0.16, y + 0.35, z + (q / 5) * h, z + ((q + 1) / 5) * h, [168, 128, 84]);
  const leaf: RGB = [84, 168, 88];
  const cx = x + 0.7;
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7]]) {
    s.poly([[cx, y, z + h + 0.9], [cx + a * 1.8 - b * 0.7, y + b * 1.8 + a * 0.7, z + h + 0.9], [cx + a * 3.2, y + b * 3.2, z + h - 0.7], [cx + a * 1.8 + b * 0.7, y + b * 1.8 - a * 0.7, z + h + 0.5]], a + b > 0 ? leaf : shade(leaf, 0.78));
  }
  s.px(cx, y, z + h + 0.4, 2, 2, [120, 80, 50]);
}

function boat(s: Iso, x: number, y: number, z: number, i: number) {
  const hull: RGB = i % 2 ? [200, 70, 60] : [60, 96, 150];
  s.flat(circle(x, y, 3.6, 14).map(([a, b]) => [a, y + (b - y) * 0.6] as P2), z, FOAM);
  s.prism([[x - 2.6, y - 0.9], [x + 1.6, y - 0.9], [x + 3, y], [x + 1.6, y + 0.9], [x - 2.6, y + 0.9]], z, z + 1.2, [236, 226, 206], hull, shade(hull, 0.8));
  s.cube(x - 0.1, y - 0.1, x + 0.1, y + 0.1, z + 1.2, z + 7, [120, 90, 60]);
  s.poly([[x + 0.15, y, z + 7], [x + 0.15, y, z + 1.9], [x + 2.6, y, z + 1.9]], [252, 250, 242]);
  s.poly([[x - 0.15, y, z + 6.2], [x - 0.15, y, z + 1.9], [x - 2.2, y, z + 1.9]], [232, 228, 216]);
}

/** Room a sight takes on the land, and its height. */
const SIZE = { volcano: [26, 36], mountain: [16, 30], hill: [18, 12], lighthouse: [3, 18], village: [9, 8], pier: [5, 3], windmills: [8, 24], boat: [3, 8], rocks: [4, 5], palms: [5, 9] } as const;
const AT_SEA = new Set(["boat", "rocks", "pier"]);

export type Sight = { kind: keyof typeof SIZE; x: number; y: number; r: number; h: number };
/** Sights that have their place on this island (a boat needs water, a village needs land). */
export function sightsOf(land: Land): Sight[] {
  return (land.shape.sights ?? [])
    .map(([kind, at]) => {
      const [x, y] = land.spot(at);
      return { kind, x, y, r: SIZE[kind][0], h: SIZE[kind][1] };
    })
    .filter((q) => (land.shape.lakes?.length && q.kind === "boat") || (AT_SEA.has(q.kind) ? q.kind === "pier" || land.at(q.x, q.y) > 3 : land.at(q.x, q.y) < -1.5));
}

/** Lakes and wooden bridges: flat, part of the ground. */
export function drawWaters(s: Iso, land: Land) {
  for (const [at, r] of land.shape.lakes ?? []) {
    const [x, y] = land.spot(at);
    const pts = circle(x, y, 1, 40).map(([a, b]) => {
      const w = 1 + 0.35 * noise((a - x) * 1.6 + 9, (b - y) * 1.6, 5);
      return [x + (a - x) * r * w, y + (b - y) * r * w] as P2;
    });
    const c = s.ctx;
    c.save();
    s.flat(pts, 0.02, shade(C.earthL, 0.95));
    c.clip();
    s.flat(pts, -1.6, C.water);
    s.flat(pts.map(([a, b]) => [x + (a - x) * 0.72, y + (b - y) * 0.72] as P2), -1.6, shade(C.water, 0.9));
    for (let i = 0; i < 14; i++) s.px(x + (hash(`lk${i}`) - 0.5) * r * 1.5, y + (hash(`lj${i}`) - 0.5) * r * 1.5, -1.6, 3, 1, FOAM);
    c.restore();
  }
  const main = land.coast.reduce((m, l) => (l.length > m.length ? l : m), land.coast[0]);
  for (const at of land.shape.bridges ?? []) {
    const a = land.spot(at);
    const b = main.reduce((m, p) => (Math.hypot(p[0] - a[0], p[1] - a[1]) < Math.hypot(m[0] - a[0], m[1] - a[1]) ? p : m), main[0]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Only the part over the water, with a foot on each side. No bridge when the islet touches the land.
    let d0 = 0;
    while (d0 < len && land.at(a[0] + ((b[0] - a[0]) * d0) / len, a[1] + ((b[1] - a[1]) * d0) / len) < 0) d0++;
    const d1 = len;
    if (d1 - d0 < 2 || d1 - d0 > 60) continue;
    const f = frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]));
    for (let d = d0 + 1; d < d1; d += 4) for (const o of [-1.2, 1.2]) pr(s, f.rect(d - 0.3, d + 0.3, o - 0.3, o + 0.3), -SLAB, -0.6, shade(WOOD, 0.7));
    pr(s, f.rect(d0 - 2, d1 + 2, -1.7, 1.7), -0.7, 0.05, WOOD);
    for (let d = d0 - 1.5; d < d1 + 2; d += 1.6) s.flat(f.rect(d, d + 0.35, -1.7, 1.7), 0.06, shade(WOOD, 0.8));
  }
}

export function sightObjects(s: Iso, land: Land): Obj[] {
  const out: Obj[] = [];
  const seed = land.shape.name.length;
  const lakes = !!land.shape.lakes?.length;
  sightsOf(land).forEach(({ kind, x, y, r, h }, i) => {
    const put = (draw: () => void, px = x, py = y) => out.push({ depth: px + py, draw });
    if (kind === "volcano")
      put(() => {
        cone(s, x, y, r, h, 15, seed, (t) => (t < 0.28 ? mix(C.leaf, [120, 130, 80], t * 3) : mix([128, 100, 84], [84, 70, 70], (t - 0.28) / 0.72)), 0.3);
        const top = h;
        s.flat(circle(x, y, r * 0.3, 18), top + 0.02, [66, 54, 56]);
        s.flat(circle(x, y, r * 0.23, 16), top + 0.03, [240, 120, 44]);
        s.flat(circle(x + 0.6, y + 0.6, r * 0.13, 12), top + 0.04, [255, 206, 84]);
        // Lava running down the front.
        for (const [a0, len] of [[0.9, 0.62], [0.25, 0.4]]) {
          let [ax, ay] = [Math.cos(a0), Math.sin(a0)];
          for (let q = 0; q < len; q += 0.035) {
            const rad = r * (0.3 + q * 0.72);
            const z = top - (q * h * 1.03);
            const w = Math.sin(q * 18 + a0 * 9) * 0.05;
            [ax, ay] = [Math.cos(a0 + w), Math.sin(a0 + w)];
            s.px(x + ax * rad, y + ay * rad, z, 1.3 * s.k, 1.6 * s.k, q % 0.07 < 0.035 ? [244, 124, 44] : [226, 88, 40]);
          }
        }
        for (const [dx, dz, w] of [[0, 4, 5], [1.5, 7.5, 8], [4.5, 11.5, 10]]) s.px(x + dx, y - dx, top + dz, w * s.k, w * 0.5 * s.k, [226, 224, 222]);
      });
    else if (kind === "mountain") {
      const peak = (px: number, py: number, q: number) => put(() => cone(s, px, py, r * q, h * q, 13, i + 3, (t) => (t > 0.66 ? [240, 244, 248] : t < 0.2 ? mix(C.leaf, ROCK, t * 2) : mix(ROCK, [168, 166, 166], t)), 0.1), px, py);
      peak(x - 4, y + 9, 0.55);
      peak(x, y, 1);
      peak(x + 10, y - 3, 0.6);
    } else if (kind === "hill") {
      put(() => cone(s, x, y, r, h, 6, i + 5, (t) => mix(shade(C.leaf, 0.95), C.grass, t), 0.35));
      for (let q = 0; q < 6; q++) {
        const a = q * 1.05;
        const px = x + Math.cos(a) * r * 1.15;
        const py = y + Math.sin(a) * r * 1.15;
        if (land.at(px, py) < -3) put(() => drawTree(s, px, py, q / 6), px, py);
      }
    } else if (kind === "lighthouse")
      put(() => {
        pr(s, circle(x, y, 2.6, 10), 0, 1, [200, 200, 196]);
        for (let q = 0; q < 5; q++) pr(s, circle(x, y, 1.75 - q * 0.14, 10), 1 + q * 2.5, 3.5 + q * 2.5, q % 2 ? [246, 244, 238] : [208, 62, 52]);
        pr(s, circle(x, y, 1.7, 10), 13.5, 14, [90, 94, 104]);
        pr(s, circle(x, y, 0.95, 8), 14, 16, [255, 226, 120]);
        pr(s, circle(x, y, 1.3, 8), 16, 16.8, [170, 50, 44]);
      });
    else if (kind === "village")
      [[-5, -4], [1, -5.5], [6, -2], [-6, 2.5], [0.5, 0.5], [5.5, 4], [-1.5, 6]].forEach(([dx, dy], q) => {
        const px = x + dx;
        const py = y + dy;
        if (land.at(px, py) > -2.5) return;
        put(() => {
          house(s, px, py, q + i);
          if (q === 4) {
            // The church tower.
            s.cube(px - 3.4, py - 1, px - 1.6, py + 0.8, 0, 6.5, [246, 240, 226]);
            s.cube(px - 3.1, py - 0.7, px - 1.9, py + 0.5, 6.5, 8.2, [92, 112, 140]);
          }
        }, px, py);
      });
    else if (kind === "pier") {
      // From the coast straight out to the sea.
      let y0 = y;
      while (land.at(x, y0) > 0 && y0 > y - 80) y0--;
      while (land.at(x, y0) < 0 && y0 < y + 80) y0++;
      for (const dx of [-8, 8])
        put(() => {
          for (let q = 1; q < 24; q += 4.5) for (const o of [-1.2, 1.2]) s.cube(x + dx + o - 0.3, y0 + q - 0.3, x + dx + o + 0.3, y0 + q + 0.3, -SLAB, -4.6, shade(WOOD, 0.7));
          s.cube(x + dx - 1.7, y0 - 1, x + dx + 1.7, y0 + 24, -5, -4.3, WOOD);
          for (let q = 0; q < 24; q += 1.7) s.flat([[x + dx - 1.7, y0 + q], [x + dx + 1.7, y0 + q], [x + dx + 1.7, y0 + q + 0.35], [x + dx - 1.7, y0 + q + 0.35]], -4.28, shade(WOOD, 0.8));
        }, x + dx, y0 + 12);
      for (const [dx, dy] of [[-2, 8], [15, 13], [-14, 15]]) if (land.at(x + dx, y0 + dy) > 3) put(() => boat(s, x + dx, y0 + dy, -SLAB, dy), x + dx, y0 + dy);
    } else if (kind === "windmills")
      for (const [dx, dy, a] of [[-9, 2, 0.2], [0, -2, 1.1], [9, -7, 0.7]]) {
        const px = x + dx;
        const py = y + dy;
        if (land.at(px, py) > -2) continue;
        put(() => {
          pr(s, circle(px, py, 0.55, 8), 0, 17, [240, 242, 244]);
          const [u, v] = s.p(px + 0.6, py + 0.6, 17.4);
          const c = s.ctx;
          c.lineWidth = Math.max(1, 0.75 * s.k);
          c.strokeStyle = rgb([250, 250, 250]);
          for (let b = 0; b < 3; b++) {
            const g = a + (b * Math.PI * 2) / 3;
            c.beginPath();
            c.moveTo(u, v);
            c.lineTo(u + Math.cos(g) * 8 * s.k, v + Math.sin(g) * 8 * s.k);
            c.stroke();
          }
          s.px(px + 0.6, py + 0.6, 17.4, 1.6 * s.k, 1.6 * s.k, [200, 204, 210]);
        }, px, py);
      }
    else if (kind === "palms")
      for (let q = 0; q < 6; q++) {
        const px = x + (hash(`pmx${i}${q}`) - 0.5) * 9;
        const py = y + (hash(`pmy${i}${q}`) - 0.5) * 9;
        if (land.at(px, py) < -0.8) put(() => palm(s, px, py, 0, q), px, py);
      }
    else if (kind === "rocks")
      for (const [dx, dy, w, zz] of [[0, 0, 2.4, 5], [4.5, 1.5, 1.6, 3], [-3, 4, 1.3, 2.2]])
        put(() => {
          s.flat(circle(x + dx, y + dy, w * 1.7, 12), -SLAB, FOAM);
          pr(s, circle(x + dx, y + dy, w, 7), -SLAB, -SLAB + zz * 0.6, ROCK);
          pr(s, circle(x + dx - 0.3, y + dy - 0.3, w * 0.6, 6), -SLAB + zz * 0.6, -SLAB + zz, shade(ROCK, 1.1));
        }, x + dx, y + dy);
    else if (kind === "boat") {
      const inLake = lakes && land.at(x, y) < 0;
      if (inLake || land.at(x, y) > 0) put(() => boat(s, x, y, inLake ? -1.6 : -SLAB, i));
    }
  });
  return out;
}

/** Trees where nothing is built: woods and lone trees. `free` says if a spot is clear of the airport. */
export function treeObjects(s: Iso, land: Land, seed: number, free: (x: number, y: number) => boolean): Obj[] {
  const out: Obj[] = [];
  const B = land.box;
  const sights = sightsOf(land).filter((q) => q.kind !== "boat" && q.kind !== "palms");
  const lakes = (land.shape.lakes ?? []).map(([at, r]) => ({ p: land.spot(at), r }));
  const G = 6;
  for (let j = Math.floor(B.y0 / G); j * G < B.y1; j++)
    for (let i = Math.floor(B.x0 / G); i * G < B.x1; i++) {
      const r1 = noise(i, j, seed + 101);
      const x = (i + 0.5) * G + noise(i, j, seed + 102) * 1.8;
      const y = (j + 0.5) * G + noise(i, j, seed + 103) * 1.8;
      // Woods: patches of noise. More of them on green islands.
      const wood = noise(x / 30, y / 30, seed + 55) * 0.8 + (land.shape.trees - 0.5) * 1.5;
      if (r1 * 0.55 > wood) continue;
      if (land.at(x, y) > -3.2 || !free(x, y)) continue;
      if (sights.some((q) => Math.hypot(x - q.x, y - q.y) < q.r + 2) || lakes.some((q) => Math.hypot(x - q.p[0], y - q.p[1]) < q.r * 1.35 + 2)) continue;
      out.push({ depth: x + y, draw: () => drawTree(s, x, y, (r1 + 1) / 2) });
    }
  return out;
}
