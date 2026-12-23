"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Iso, ISLAND_PS, drawCastShadow, drawPlane, getModel, renderIsland, renderIslandLayers, snapAlpha, withOutline, type IslandGeo } from "@/lib/iso";
import { planFlight, type Flight, type Phase, type PlacedGeo } from "@/lib/flight";
import { liveryFor } from "@/config/airlines";
import type { GatePlane, Status, WorldAirport } from "@/lib/social";
import { fmtDuration } from "@/lib/time";

/**
 * The world view: one sea, one island per friend, yours in the middle. The
 * same canvas also plays the flight between two airports, so the camera goes
 * from the map to the runway and back without a cut.
 */

/** Pixels per island unit on the map, and for the two airports of a flight (twice as fine). */
const WK = 1.5;
const FK = 3;
const MIN_Z = 0.25;
const MAX_Z = 3;

type Cam = { x: number; y: number; z: number };
type Placed = { a: WorldAirport; canvas: HTMLCanvasElement; geo: IslandGeo; x: number; y: number };
export type FlightPlan = { from: string; to: string };

type Props = {
  airports: WorldAirport[];
  /** The plane that flies. */
  plane: GatePlane;
  /** Flight to play; the map calls `onArrived` at the end (or on Skip). */
  flight: FlightPlan | null;
  onArrived: () => void;
  onPick?: (username: string) => void;
  selected?: string | null;
  full?: boolean;
};

const CAPTION: Record<Phase, (to: string) => string> = {
  push: () => "Push-back approved",
  taxi: () => "Taxiing to the runway",
  roll: () => "Cleared for take-off",
  air: (to) => `On the way to ${to}`,
  landed: (to) => `Welcome to ${to}`,
  arrive: () => "Taxiing to the gate next to your friend",
};

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Places on a diamond grid, nearest to the middle first, a bit wider than high. */
function spots(n: number) {
  const list: { x: number; y: number; d: number }[] = [];
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) list.push({ x: i - j, y: i + j, d: Math.hypot((i - j) * 0.8, (i + j) * 1.05) + (i * 0.01 + j * 0.001) });
  return list.sort((a, b) => a.d - b.d).slice(0, n);
}

/** Screen position (map pixels, before the camera) of a point in the units of a placed island. */
const project = (x: number, y: number, z = 0) => ({ u: (x - y) * WK, v: ((x + y) / 2 - z) * WK });

function hashN(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/** The flying plane, drawn once per heading (every 3 degrees). */
function planeSprites(plane: GatePlane) {
  const m = getModel(plane.model, 1);
  const lv = liveryFor(plane.seed, m, plane.paint);
  const k = FK * ISLAND_PS;
  const R = Math.max(m.length / 2, m.wing.span) + 2.5;
  const w = Math.ceil(R * 2 * k) + 8;
  const h = Math.ceil((R * 1.5 + m.height + 5) * k) + 8;
  const cx = w / 2;
  const cy = h - Math.ceil(R * 0.75 * k) - 4;
  const cache = new Map<number, { body: HTMLCanvasElement; shade: HTMLCanvasElement }>();
  const get = (heading: number) => {
    const step = Math.PI / 60;
    const key = ((Math.round(heading / step) % 120) + 120) % 120;
    let hit = cache.get(key);
    if (!hit) {
      const ang = key * step + Math.PI; // the body runs backwards from the nose
      const nx = (-Math.cos(ang) * m.length) / 2;
      const ny = (-Math.sin(ang) * m.length) / 2;
      const make = () => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      };
      const body = make();
      const b = body.getContext("2d")!;
      withOutline(new Iso(b, cx, cy, k), { x0: -R, x1: R, y0: -R, y1: R, z0: -0.5, z1: m.height + 6 }, (l) => drawPlane(l, nx, ny, ang, m, { livery: lv, noText: true }));
      snapAlpha(b, w, h);
      const shade = make();
      drawCastShadow(new Iso(shade.getContext("2d")!, cx, cy, k), nx, ny, ang, m, 0, [-99, -99, 99, 99]);
      hit = { body, shade };
      cache.set(key, hit);
    }
    return hit;
  };
  return { get, cx, cy, w, h, length: m.length * ISLAND_PS };
}

const STATUS: Record<Status["kind"], string> = { studying: "Studying", break: "On a break", online: "Online", away: "Away" };

export default function WorldMap({ airports, plane, flight, onArrived, onPick, selected, full }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [placed, setPlaced] = useState<Placed[]>([]);
  const cam = useRef<Cam>({ x: 0, y: 0, z: 1 });
  const goal = useRef<Cam | null>(null);
  const [, redraw] = useState(0);
  const [caption, setCaption] = useState("");
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const touched = useRef(false);
  const arrived = useRef(onArrived);
  arrived.current = onArrived;
  const flying = !!flight;

  /* ---- Islands: drawn one per frame, so the page never freezes ---- */
  const json = useMemo(() => JSON.stringify(airports.map((a) => [a.username, a.model])), [airports]);
  const old = useRef(new Map<string, { json: string; canvas: HTMLCanvasElement; geo: IslandGeo }>());
  useEffect(() => {
    let stop = false;
    (async () => {
      for (const a of airports) {
        const j = JSON.stringify(a.model);
        if (old.current.get(a.username)?.json === j) continue;
        const canvas = document.createElement("canvas");
        const { geo } = renderIsland(canvas, a.model, WK, { sea: true });
        old.current.set(a.username, { json: j, canvas, geo });
        await new Promise((r) => setTimeout(r));
        if (stop) return;
      }
      const all = airports.map((a) => ({ a, ...old.current.get(a.username)! }));
      const mw = Math.max(...all.map((p) => p.geo.width));
      const mh = Math.max(...all.map((p) => p.geo.height));
      const at = spots(all.length);
      setPlaced(
        all.map((p, i) => ({
          a: p.a,
          canvas: p.canvas,
          geo: p.geo,
          x: Math.round(at[i].x * (mw * 0.56 + 20) - p.geo.width / 2 + (i ? (hashN(i) - 0.5) * 36 : 0)),
          y: Math.round(at[i].y * (mh * 0.56 + 26) - p.geo.height / 2 + (i ? (hashN(i + 50) - 0.5) * 24 : 0)),
        })),
      );
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bounds = useMemo(() => {
    if (!placed.length) return null;
    return {
      x0: Math.min(...placed.map((p) => p.x)),
      y0: Math.min(...placed.map((p) => p.y)),
      x1: Math.max(...placed.map((p) => p.x + p.geo.width)),
      y1: Math.max(...placed.map((p) => p.y + p.geo.height)),
    };
  }, [placed]);

  const fit = useCallback((): Cam => {
    if (!bounds || !size.w) return { x: 0, y: 0, z: 1 };
    const z = Math.min((size.w - 40) / (bounds.x1 - bounds.x0), (size.h - 70) / (bounds.y1 - bounds.y0), 1.6);
    return { x: (bounds.x0 + bounds.x1) / 2, y: (bounds.y0 + bounds.y1) / 2, z: Math.max(MIN_Z, z) };
  }, [bounds, size]);

  useEffect(() => {
    if (bounds && size.w && !touched.current && !flying) {
      cam.current = fit();
      redraw((n) => n + 1);
    }
  }, [bounds, size, fit, flying]);

  /* ---- Drawing ---- */
  type Hi = { p: Placed; ground: HTMLCanvasElement; layers: { canvas: HTMLCanvasElement; depth: number }[]; world: PlacedGeo };
  const film = useRef<{ plan: Flight; from: Hi; to: Hi; sprites: ReturnType<typeof planeSprites>; t: number } | null>(null);

  const draw = useCallback(
    (t: number) => {
      const canvas = ref.current;
      if (!canvas || !size.w) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(size.w * dpr);
      const H = Math.round(size.h * dpr);
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const c = canvas.getContext("2d")!;
      const { x, y, z } = cam.current;
      const S = z * dpr;
      const X = (u: number) => (u - x) * S + W / 2;
      const Y = (v: number) => (v - y) * S + H / 2;
      c.fillStyle = "#5cb2c4";
      c.fillRect(0, 0, W, H);

      // Waves: short dashes on a fixed grid, each with its own rhythm.
      const G = 46;
      const px = Math.max(1, Math.round(1.6 * S));
      const x0 = Math.floor((x - W / 2 / S) / G);
      const x1 = Math.ceil((x + W / 2 / S) / G);
      const y0 = Math.floor((y - H / 2 / S) / G);
      const y1 = Math.ceil((y + H / 2 / S) / G);
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const h = hashN(i * 57 + j * 131);
          const on = Math.sin(t * 0.9 + h * 20);
          if (on < -0.2) continue;
          c.fillStyle = h > 0.5 ? "#96d6e2" : "#74c3d2";
          const ux = X((i + hashN(i + j * 17)) * G + Math.sin(t * 0.4 + h * 9) * 3);
          const vy = Y((j + hashN(i * 13 + j)) * G);
          c.fillRect(Math.round(ux), Math.round(vy), px * (3 + Math.round(h * 4)), px);
          if (h > 0.7) c.fillRect(Math.round(ux + px * 2), Math.round(vy + px * 2), px * 3, px);
        }

      // Dashed air routes from your island to your friends.
      const me = placed.find((p) => p.a.me);
      const F = film.current;
      if (me && !F) {
        c.strokeStyle = "rgba(255,255,255,.4)";
        c.lineWidth = Math.max(1, 1.4 * S);
        c.setLineDash([7 * S, 9 * S]);
        c.lineDashOffset = -t * 6 * S;
        for (const p of placed) {
          if (p === me) continue;
          const ax = me.x + me.geo.width / 2;
          const ay = me.y + me.geo.height / 2;
          const bx = p.x + p.geo.width / 2;
          const by = p.y + p.geo.height / 2;
          c.globalAlpha = p.a.username === selected ? 1 : 0.7;
          c.beginPath();
          c.moveTo(X(ax), Y(ay));
          c.quadraticCurveTo(X((ax + bx) / 2), Y((ay + by) / 2 - Math.abs(bx - ax) * 0.12 - 30), X(bx), Y(by));
          c.stroke();
        }
        c.globalAlpha = 1;
        c.setLineDash([]);
      }

      const put = (img: HTMLCanvasElement, u: number, v: number, w: number, h: number, scale: number) => {
        const dx = X(u);
        const dy = Y(v);
        if (dx > W || dy > H || dx + w * scale * S < 0 || dy + h * scale * S < 0) return;
        c.imageSmoothingEnabled = scale * S < 0.98 || (scale * S) % 1 > 0.02;
        c.imageSmoothingQuality = "medium";
        c.drawImage(img, dx, dy, w * scale * S, h * scale * S);
      };

      const pose = F ? F.plan.at(F.t) : null;
      const at = pose ? project(pose.x, pose.y) : null;
      const drawShadow = () => {
        if (!F || !pose || !at) return;
        const sp = F.sprites.get(pose.heading);
        c.globalAlpha = 1 / (1 + pose.lift * 0.08);
        put(sp.shade, at.u - F.sprites.cx / 2, at.v - F.sprites.cy / 2 + pose.lift * 0.35 * WK, sp.shade.width, sp.shade.height, 0.5);
        c.globalAlpha = 1;
      };
      const drawBody = () => {
        if (!F || !pose || !at) return;
        const sp = F.sprites.get(pose.heading);
        put(sp.body, at.u - F.sprites.cx / 2, at.v - F.sprites.cy / 2 - pose.lift * WK, sp.body.width, sp.body.height, 0.5);
      };
      let shadowDone = false;
      for (const p of [...placed].sort((a, b) => a.y + a.geo.height - b.y - b.geo.height)) {
        const hi = F && (F.from.p === p ? F.from : F.to.p === p ? F.to : null);
        if (!hi || !pose) {
          put(p.canvas, p.x, p.y, p.geo.width, p.geo.height, 1);
          continue;
        }
        const w = hi.ground.width;
        const h = hi.ground.height;
        put(hi.ground, p.x, p.y, w, h, WK / FK);
        // Position on this island: the plane goes between the layers behind and in front of it.
        const lx = pose.x - hi.world.x;
        const ly = pose.y - hi.world.y;
        const I = hi.world.geo.island;
        const here = pose.lift < 9 && lx > I.x0 - 25 && lx < I.x1 + 25 && ly > I.y0 - 25 && ly < I.y1 + 25;
        const depth = lx + ly;
        let done = !here;
        for (const l of hi.layers) {
          if (!done && l.depth > depth) {
            drawShadow();
            drawBody();
            done = shadowDone = true;
          }
          put(l.canvas, p.x, p.y, w, h, WK / FK);
        }
        if (!done) {
          drawShadow();
          drawBody();
          shadowDone = true;
        }
      }
      if (F && pose && !shadowDone) {
        drawShadow();
        drawBody();
      }

      // Clouds drift over the map; during a flight they pass between you and the ground.
      const cloudA = F && pose ? Math.min(1, pose.lift / 30) : 0.9;
      if (cloudA > 0.02 && bounds) {
        c.globalAlpha = cloudA * 0.8;
        c.fillStyle = "#ffffff";
        const span = bounds.x1 - bounds.x0 + 900;
        for (let i = 0; i < 9; i++) {
          const u = bounds.x0 - 450 + ((hashN(i + 3) * span + t * (5 + hashN(i) * 6)) % span);
          const v = bounds.y0 - 60 + hashN(i + 30) * (bounds.y1 - bounds.y0 + 120);
          const q = (F ? 7 : 4) * (0.7 + hashN(i + 9) * 0.7);
          for (const [bx, by, bw, bh] of [[0, 2, 12, 2], [2, 1, 7, 1], [3, 0, 3, 1], [-2, 3, 13, 1]]) c.fillRect(Math.round(X(u + bx * q)), Math.round(Y(v + by * q)), Math.ceil(bw * q * S), Math.ceil(bh * q * S));
        }
        c.globalAlpha = 1;
      }
    },
    [size, placed, selected, bounds],
  );

  /* ---- Idle: slow waves and clouds; the camera glides to its goal ---- */
  useEffect(() => {
    if (flying) return;
    film.current = null;
    let raf = 0;
    let last = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loop = (now: number) => {
      const g = goal.current;
      if (g) {
        const cur = cam.current;
        const f = reduce ? 1 : 0.16;
        cam.current = { x: cur.x + (g.x - cur.x) * f, y: cur.y + (g.y - cur.y) * f, z: cur.z * Math.pow(g.z / cur.z, f) };
        if (Math.abs(g.z / cur.z - 1) < 0.002 && Math.hypot(g.x - cur.x, g.y - cur.y) * cur.z < 0.5) {
          cam.current = g;
          goal.current = null;
        }
        redraw((n) => n + 1);
      }
      if (g || now - last > 80) {
        last = now;
        draw(reduce ? 0 : now / 1000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [draw, flying]);

  /* ---- The flight ---- */
  const ready = placed.length === airports.length && placed.length > 0 && size.w > 0;
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  useEffect(() => {
    if (!flight || !ready) return;
    const list = placedRef.current;
    const from = list.find((p) => p.a.username === flight.from);
    const to = list.find((p) => p.a.username === flight.to);
    if (!from || !to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      arrived.current();
      return;
    }
    let raf = 0;
    let stop = false;
    setCaption("The crew is getting ready");
    (async () => {
      const wait = () => new Promise((r) => setTimeout(r, 20));
      await wait();
      const hi = (p: Placed, hide: string | null): Hi => {
        const { ground, layers, geo } = renderIslandLayers(p.a.model, FK, { hide });
        // Offset of the island's units in the world: from its picture's place on the map.
        const u = p.x + (geo.ox / FK) * WK;
        const v = p.y + (geo.oy / FK) * WK;
        return { p, ground, layers, world: { geo, x: v / WK + u / WK / 2, y: v / WK - u / WK / 2 } };
      };
      const home = to.a.me;
      const A = hi(from, from.a.me ? from.a.weekKey : null);
      await wait();
      const B = hi(to, home ? to.a.weekKey : null);
      await wait();
      if (stop) return;
      const sprites = planeSprites(plane);
      const own = B.world.geo.gates.find((g) => g.key === to.a.weekKey);
      const park = (home ? own : null) ?? B.world.geo.free ?? { x: (B.world.geo.tarmac.x0 + B.world.geo.tarmac.x1) / 2, y: B.world.geo.tarmac.y1 - 20, ang: Math.PI / 2 };
      const plan = planFlight(A.world, B.world, from.a.me ? from.a.weekKey : "", sprites.length, park);
      film.current = { plan, from: A, to: B, sprites, t: 0 };

      const { times, duration } = plan;
      const small = Math.min(1, sizeRef.current.w / 1000);
      const near = 3.4 * Math.max(0.6, small);
      const start = { ...cam.current };
      const INTRO = 1.5;
      /** How close the camera is at second t. */
      const zoomAt = (t: number) => {
        const keys: [number, number][] = [
          [0, near],
          [times.taxi, near],
          [times.taxi + 1.2, near * 0.8],
          [times.roll, near * 0.8],
          [times.air + 0.4, near * 0.5],
          [(times.air + times.landed) / 2, near * 0.28],
          [times.landed - 0.4, near * 0.55],
          [times.arrive + 0.5, near * 0.8],
          [duration - 1.2, near],
          [duration, near * 1.45],
        ];
        for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return keys[i - 1][1] * Math.pow(keys[i][1] / keys[i - 1][1], ease((t - keys[i - 1][0]) / Math.max(0.01, keys[i][0] - keys[i - 1][0])));
        return keys[keys.length - 1][1];
      };
      const focus = (t: number) => {
        const p = plan.at(t);
        const { u, v } = project(p.x, p.y, p.lift * 0.8);
        return { u, v };
      };
      const t0 = performance.now();
      let phase = "";
      let last = t0;
      const loop = (now: number) => {
        const s = (now - t0) / 1000;
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const t = Math.max(0, s - INTRO);
        film.current!.t = Math.min(t, duration);
        const p = plan.at(t);
        // Look a little ahead of the plane.
        const f = focus(Math.min(duration, t + 0.35));
        const z = zoomAt(t);
        if (s < INTRO) {
          const e = ease(s / INTRO);
          cam.current = { x: start.x + (f.u - start.x) * e, y: start.y + (f.v - start.y) * e, z: start.z * Math.pow(z / start.z, e) };
        } else {
          const q = 1 - Math.exp(-dt * 7);
          const cur = cam.current;
          cam.current = { x: cur.x + (f.u - cur.x) * q, y: cur.y + (f.v - cur.y) * q, z };
        }
        if (p.phase !== phase) {
          phase = p.phase;
          setCaption(CAPTION[p.phase](home ? "your airport" : `${to.a.name.split(" ")[0]}'s airport`));
        }
        drawRef.current(now / 1000);
        if (t >= duration) {
          arrived.current();
          return;
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      setCaption("");
    };
    // The flight plays once; new data for the map must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight?.from, flight?.to, ready]);

  /* ---- Move and zoom the map ---- */
  const limit = useCallback(
    (c: Cam): Cam => {
      if (!bounds) return c;
      const low = Math.min(fit().z, 1);
      return { z: Math.max(low * 0.9, Math.min(MAX_Z, c.z)), x: Math.max(bounds.x0, Math.min(bounds.x1, c.x)), y: Math.max(bounds.y0, Math.min(bounds.y1, c.y)) };
    },
    [bounds, fit],
  );
  const zoomBy = (f: number) => {
    touched.current = true;
    const c = goal.current ?? cam.current;
    goal.current = limit({ ...c, z: c.z * f });
  };
  useEffect(() => {
    const el = box.current;
    if (!el || flying) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      touched.current = true;
      const r = el.getBoundingClientRect();
      const c = cam.current;
      const mx = (e.clientX - r.left - r.width / 2) / c.z + c.x;
      const my = (e.clientY - r.top - r.height / 2) / c.z + c.y;
      const n = limit({ ...c, z: c.z * Math.exp(-e.deltaY * 0.01) });
      const k = c.z / n.z;
      goal.current = null;
      cam.current = limit({ z: n.z, x: mx + (c.x - mx) * k, y: my + (c.y - my) * k });
      redraw((v) => v + 1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [flying, limit]);

  const c = cam.current;
  const toScreen = (u: number, v: number) => ({ left: (u - c.x) * c.z + size.w / 2, top: (v - c.y) * c.z + size.h / 2 });

  return (
    <div
      ref={box}
      className={`world${flying ? " flying" : ""}${full ? " full" : ""}`}
      onPointerDown={(e) => {
        if (flying || (e.target as HTMLElement).closest(".zoom-ctl")) return;
        drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) > 5) {
          d.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        if (!d.moved) return;
        touched.current = true;
        goal.current = null;
        cam.current = limit({ ...cam.current, x: d.cx - dx / cam.current.z, y: d.cy - dy / cam.current.z });
        redraw((v) => v + 1);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <canvas ref={ref} role="img" aria-label={flying ? caption : `World map with your airport and ${airports.length - 1} friends`} />
      {!ready && <div className="world-load">Drawing the islands…</div>}
      {!flying &&
        placed.map((p) => {
          const pos = toScreen(p.x + p.geo.width / 2, p.y + p.geo.height * 0.52);
          const w = p.geo.width * c.z;
          const h = p.geo.height * c.z;
          const st = p.a.status;
          return (
            <button
              key={p.a.username}
              type="button"
              className={`world-spot${selected === p.a.username ? " on" : ""}${p.a.me ? " me" : ""}`}
              style={{ left: pos.left - w * 0.42, top: pos.top - h * 0.42, width: w * 0.84, height: h * 0.96 }}
              onClick={() => onPick?.(p.a.username)}
              aria-label={p.a.me ? "Your airport" : `${p.a.name}'s airport, ${STATUS[st.kind].toLowerCase()}`}
            >
              <span className="world-tag">
                <b>{p.a.me ? "You" : p.a.name}</b>
                <span className={`st ${st.kind}`}>
                  {st.kind === "studying" ? "⚑ " : ""}
                  {STATUS[st.kind]}
                  {st.kind === "studying" && st.since && ` · ${fmtDuration(Date.now() - Date.parse(st.since), { zero: "now" })}`}
                </span>
              </span>
            </button>
          );
        })}
      {flying ? (
        <>
          <div className="world-caption" role="status">
            {caption}
          </div>
          <button type="button" className="btn ghost world-skip" onClick={() => arrived.current()}>
            Skip
          </button>
        </>
      ) : (
        <div className="zoom-ctl">
          <button type="button" onClick={() => zoomBy(1.5)} aria-label="Zoom in" title="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out" title="Zoom out">
            −
          </button>
          <button
            type="button"
            onClick={() => {
              touched.current = false;
              goal.current = fit();
            }}
            aria-label="See the whole world"
            title="See the whole world"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
