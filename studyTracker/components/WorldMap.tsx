"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ISLAND_PS, getModel, renderIsland, renderIslandLayers, type IslandGeo, type P2 } from "@/lib/iso";
import StatusTag from "./StatusTag";
import { HOLD_LIFT, HOLD_STEP, HOLD_V, holdPose, planFlight, planFromHold, planToHold, type FlightPose, type Hold, type Phase, type ZoneEnd, type ZoneStart } from "@/lib/flight";
import { ZoneTraffic, type Mover } from "@/lib/zone-traffic";
import { cloudPictures, cloudsAlong, flyingPlane, planeShade, type Cloud } from "@/lib/flight-film";
import { api } from "@/lib/client";
import { liveryFor } from "@/config/airlines";
import type { GatePlane, Status, WorldAirport } from "@/lib/social";
import type { ZoneState } from "@/lib/friends-zone";
import { isLight } from "@/lib/plane";
import { ZONE_HOLD, isIsland, islandKey, zoneGround, zoneThings, type ZoneGuest, type Sprite, type ZonePlan, type ZoneThing } from "@/lib/zone";
import { ZONE_K, ZONE_MAP_K, beamOf, guestOf, landingLight, movingPlanes, nightLights, zoneEnd, zonePicture, zoneStart } from "@/lib/zone-scene";
import Padlock from "./Padlock";
import { useNight } from "./useNight";

/**
 * The world view: one sea, one island per friend, yours in the middle. The
 * same canvas also plays the flight between two airports, so the camera goes
 * from the map to the runway and back without a cut. The friends' zone has its
 * own island next to yours, and so has each private island you may see. After sunset the whole map is dark.
 */

/** Pixels per island unit on the map, and for the two airports of a flight (twice as fine). */
const WK = 1.5;
const FK = 6;
const MIN_Z = 0.15;
const MAX_Z = 3;

type Cam = { x: number; y: number; z: number };
/** The friends' zone or a private island on the map: `u`, `v` is its middle. */
type PlacedZone = { key: string;  canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number; u: number; v: number; plan: ZonePlan };
type Placed = { a: WorldAirport; canvas: HTMLCanvasElement; geo: IslandGeo; x: number; y: number };
/** Usernames, or the `islandKey` of a zone. */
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
  /** The friends' zone and the private islands, when this map has them. */
  zones?: ZoneState[];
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

/** An island placed in the world: `x`, `y` is the offset of its units. */
type PlacedGeo = { geo: IslandGeo; x: number; y: number };
/** The start or the end of a flight at the gate `key` of an island, or on a free stand next to it. */
function islandWays({ geo, x, y }: PlacedGeo, key: string | null, id: string, visit: boolean): { start: ZoneStart; end: ZoneEnd } {
  const w = geo.ways(key, id, visit);
  const { x0, x1, y: ry } = geo.runway;
  const at = (list: P2[]) => list.map(([a, b]): P2 => [a + x, b + y]);
  return {
    start: { push: at(w.push), taxi: at(w.taxi), roll: at([w.taxi[w.taxi.length - 1], [x0 + 8, ry]]), heading: w.heading },
    // The wheels touch the runway well after its start.
    end: { touch: at([[x1 - 30, ry]])[0], roll: at([[x1 - 30, ry], w.in[0]]), taxi: at(w.in) },
  };
}

/** The middle of the zone, in island units. */
const zoneOrigin = (z: { u: number; v: number }): [number, number] => [z.v / WK + z.u / WK / 2, z.v / WK - z.u / WK / 2];

function hashN(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/** Map pixels per zone unit: planes have the same size there as on the islands. */
const ZU = ISLAND_PS * WK;
/** Two directions of the flying plane are this far apart. */
const STEP = Math.PI / 120;

/** The flying plane, drawn once for each way it can stand in the air. `k`: pixels per plane unit. */
/** How much bigger the plane looks at this height. */
const nearer = (lift: number) => 1 + 0.55 * ease(Math.min(1, Math.max(0, lift - 4) / 42));

function planeSprites(plane: GatePlane, k: number, night: boolean) {
  const m = getModel(plane.model, 1);
  const lv = liveryFor(plane.seed, m, plane.paint);
  // Small planes, and planes on floats, cannot fold their wheels.
  const folds = !isLight(m) && !m.holiday;
  const bodies = new Map<string, Sprite>();
  const shades = new Map<number, Sprite>();
  const turn = (heading: number) => ((Math.round(heading / STEP) % 240) + 240) % 240;
  const body = (p: FlightPose) => {
    const [h, a, b] = [turn(p.heading), Math.round((p.pitch ?? 0) / 0.025), Math.round((p.bank ?? 0) / 0.05)];
    const wheels = !folds || p.lift < 13;
    const key = `${h} ${a} ${b} ${wheels}`;
    let hit = bodies.get(key);
    if (!hit) {
      hit = flyingPlane(m, lv, h * STEP, a * 0.025, b * 0.05, wheels, k, night);
      if (bodies.size > 260) bodies.delete(bodies.keys().next().value!);
      bodies.set(key, hit);
    }
    return hit;
  };
  const shade = (heading: number) => {
    const h = turn(heading);
    let hit = shades.get(h);
    if (!hit) shades.set(h, (hit = planeShade(m, h * STEP, k)));
    return hit;
  };
  return { body, shade, k, model: m };
}

/** Darken an island after sunset. */
function dusk(c: HTMLCanvasElement) {
  const x = c.getContext("2d")!;
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "source-atop";
  x.fillStyle = "rgba(14,28,72,.62)";
  x.fillRect(0, 0, c.width, c.height);
  x.restore();
}

const STATUS: Record<Status["kind"], string> = { studying: "Studying", break: "On a break", online: "Online", away: "Away" };

const NO_ZONES: ZoneState[] = [];

export default function WorldMap({ airports, plane, flight, onArrived, onPick, selected, full, zones = NO_ZONES }: Props) {
  const { night: dark, known } = useNight();
  // The light does not change in the middle of a flight.
  const lit = useRef(dark);
  const settled = useRef(false);
  if (!flight || !settled.current) lit.current = dark;
  settled.current = known && !!flight;
  const night = lit.current;
  const kind = night ? "camp" : "terminal";
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [zonesAt, setZonesAt] = useState<PlacedZone[]>([]);
  const zonePics = useRef(new Map<string, { json: string; pic: ReturnType<typeof zonePicture> }>());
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
  // On the picture of a zone: the planes that are there (not mine while it flies).
  const looks = zones.map((zone) => JSON.stringify([kind, zone.gates, zone.members.filter((m) => m.arrived && !(m.me && flying)).map((m) => [m.username, m.gate, m.plane.model, m.plane.seed, m.plane.paint])]));
  const zoneJson = JSON.stringify(zones.map((z, i) => [islandKey(z.island), looks[i]]));
  useEffect(() => {
    if (!known) return;
    let stop = false;
    (async () => {
      for (const a of airports) {
        const j = JSON.stringify(a.model) + night;
        if (old.current.get(a.username)?.json === j) continue;
        const canvas = document.createElement("canvas");
        const { geo } = renderIsland(canvas, a.model, WK, { sea: true });
        if (night) dusk(canvas);
        old.current.set(a.username, { json: j, canvas, geo });
        await new Promise((r) => setTimeout(r));
        if (stop) return;
      }
      const pics = zones.map((zone, i) => {
        const key = islandKey(zone.island);
        let hit = zonePics.current.get(key);
        if (hit?.json !== looks[i]) {
          const guests = zone.members.filter((m) => m.arrived && !(m.me && flying)).map((m) => guestOf(m, m.gate));
          zonePics.current.set(key, (hit = { json: looks[i], pic: zonePicture(zone.gates, kind, ZONE_MAP_K, guests) }));
        }
        return { key, pic: hit.pic };
      });
      const zs = ZU / ZONE_MAP_K;
      const all = airports.map((a) => ({ a, ...old.current.get(a.username)! }));
      const mw = Math.max(...pics.map((p) => p.pic.canvas.width * zs), ...all.map((p) => p.geo.width));
      const mh = Math.max(...pics.map((p) => p.pic.canvas.height * zs), ...all.map((p) => p.geo.height));
      // You in the middle, the zones next to you, then your friends.
      const at = spots(all.length + pics.length);
      const near = at.splice(1, pics.length);
      // The zone fills more of its corner than an airport does.
      const gap = pics.length ? 0.67 : 0.56;
      setZonesAt(pics.map(({ key, pic }, i) => {
        const spot = near[i];
        const [w, h] = [pic.canvas.width * zs, pic.canvas.height * zs];
        const x = Math.round(spot.x * (mw * gap + 20) - w / 2);
        const y = Math.round(spot.y * (mh * gap + 26) - h / 2);
        return { key, canvas: pic.canvas, x, y, w, h, u: x + pic.ox * zs, v: y + pic.oy * zs, plan: pic.z };
      }));
      setPlaced(
        all.map((p, i) => ({
          a: p.a,
          canvas: p.canvas,
          geo: p.geo,
          x: Math.round(at[i].x * (mw * gap + 20) - p.geo.width / 2 + (i ? (hashN(i) - 0.5) * 36 : 0)),
          y: Math.round(at[i].y * (mh * gap + 26) - p.geo.height / 2 + (i ? (hashN(i + 50) - 0.5) * 24 : 0)),
        })),
      );
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json, zoneJson, night, known]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bounds = useMemo(() => {
    if (!placed.length) return null;
    const all = [...placed.map((p) => ({ x: p.x, y: p.y, w: p.geo.width, h: p.geo.height })), ...zonesAt];
    return {
      x0: Math.min(...all.map((p) => p.x)),
      y0: Math.min(...all.map((p) => p.y)),
      x1: Math.max(...all.map((p) => p.x + p.w)),
      y1: Math.max(...all.map((p) => p.y + p.h)),
    };
  }, [placed, zonesAt]);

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
  type Hi = { p: Placed; /** Pixels per unit. */ k: number; ground: HTMLCanvasElement; layers: { canvas: HTMLCanvasElement; depth: number; x: number; y: number }[]; world: PlacedGeo };
  /** The zone up close, for a flight there or back. */
  type HiZone = { key: string; ground: ReturnType<typeof zoneGround>; things: (t: number) => ZoneThing[]; /** The planes of the others that move there now. */ others: Mover[]; sprite: ReturnType<typeof movingPlanes> };
  const film = useRef<{ /** My plane now, and the seconds until it stops. */ pose: FlightPose; left: number; from: Hi | null; to: Hi | null; zone: HiZone | null; sprites: ReturnType<typeof planeSprites>; clouds: Cloud[]; pics: HTMLCanvasElement[]; /** Where it was, newest last. */ past: { t: number; pose: FlightPose }[]; /** Touch-down. */ smoke: { t: number; pose: FlightPose } | null } | null>(null);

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
      c.fillStyle = night ? "rgb(24,52,82)" : "#5cb2c4";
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
          c.fillStyle = night ? (h > 0.5 ? "#2f6290" : "#28557f") : h > 0.5 ? "#96d6e2" : "#74c3d2";
          const ux = X((i + hashN(i + j * 17)) * G + Math.sin(t * 0.4 + h * 9) * 3);
          const vy = Y((j + hashN(i * 13 + j)) * G);
          c.fillRect(Math.round(ux), Math.round(vy), px * (3 + Math.round(h * 4)), px);
          if (h > 0.7) c.fillRect(Math.round(ux + px * 2), Math.round(vy + px * 2), px * 3, px);
        }

      const me = placed.find((p) => p.a.me);
      const F = film.current;
      /** Dashed routes to your friends: from the end of your runway, where planes take off, to the start of theirs, where they land. */
      const drawRoutes = () => {
        if (!me || F) return;
        /** A point of a runway on the map. Planes roll towards -x: they land at `x1` and take off at `x0`. */
        const point = (x: number, y: number, u: number, v: number, k: number): P2 => [u + (x - y) * k, v + ((x + y) / 2) * k];
        const from = ({ geo, x, y }: Placed, end: "x0" | "x1") => point(geo.runway[end], geo.runway.y, x + geo.ox, y + geo.oy, geo.k);
        const a = from(me, "x0");
        const ends = placed.filter((p) => p !== me).map((p) => ({ who: p.a.username, b: from(p, "x1") }));
        for (const zoneAt of zonesAt) ends.push({ who: zoneAt.key, b: point(zoneAt.plan.runway.x1, zoneAt.plan.runway.y, zoneAt.u, zoneAt.v, ZU) });
        c.strokeStyle = "rgba(255,255,255,.85)";
        c.lineCap = "round";
        c.setLineDash([7 * S, 9 * S]);
        c.lineDashOffset = -t * 6 * S;
        for (const { who, b } of ends) {
          // It leaves along my runway and arrives along theirs.
          const reach = Math.min(170, 40 + Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.3);
          const [hx, hy] = [0.894 * reach, 0.447 * reach];
          c.globalAlpha = who === selected ? 1 : 0.62;
          c.lineWidth = Math.max(1.2, (who === selected ? 2.4 : 1.5) * S);
          c.beginPath();
          c.moveTo(X(a[0]), Y(a[1]));
          c.bezierCurveTo(X(a[0] - hx), Y(a[1] - hy), X(b[0] + hx), Y(b[1] + hy), X(b[0]), Y(b[1]));
          c.stroke();
        }
        c.globalAlpha = 1;
        c.lineCap = "butt";
        c.setLineDash([]);
      };

      const put = (img: HTMLCanvasElement, u: number, v: number, w: number, h: number, scale: number) => {
        const dx = X(u);
        const dy = Y(v);
        if (dx > W || dy > H || dx + w * scale * S < 0 || dy + h * scale * S < 0) return;
        c.imageSmoothingEnabled = scale * S < 0.98 || (scale * S) % 1 > 0.02;
        c.imageSmoothingQuality = "medium";
        c.drawImage(img, dx, dy, w * scale * S, h * scale * S);
      };

      const pose = F ? F.pose : null;
      const at = pose ? project(pose.x, pose.y) : null;
      const ps = F ? ZU / F.sprites.k : 1;
      /** The higher the plane, the nearer it is to the eye. */
      const big = pose ? nearer(pose.lift) : 1;
      /** A point of the flying plane on the screen: `a` ahead of its middle, `b` to the right, `h` high (plane units). */
      const on = (a: number, b: number, h: number): [number, number] => {
        const [co, si] = [Math.cos(pose!.heading), Math.sin(pose!.heading)];
        const q = project(pose!.x + (co * a - si * b) * ISLAND_PS * big, pose!.y + (si * a + co * b) * ISLAND_PS * big, h * ISLAND_PS * big + pose!.lift);
        return [X(q.u), Y(q.v)];
      };
      const drawShadow = () => {
        if (!F || !pose || !at) return;
        if (night) landingLight(c, F.sprites.model, on, beamOf(pose, F.left));
        const shade = F.sprites.shade(pose.heading);
        c.globalAlpha = 1 / (1 + pose.lift * 0.08);
        put(shade.canvas, at.u - shade.cx * ps, at.v - shade.cy * ps + pose.lift * 0.35 * WK, shade.canvas.width, shade.canvas.height, ps);
        c.globalAlpha = 1;
      };
      const drawBody = () => {
        if (!F || !pose || !at) return;
        const body = F.sprites.body(pose);
        put(body.canvas, at.u - body.cx * ps * big, at.v - body.cy * ps * big - pose.lift * WK, body.canvas.width, body.canvas.height, ps * big);
        if (night) nightLights(c, F.sprites.model, on, ZU * S, t);
      };
      /** Thin white trails from the wing tips, when the plane climbs or turns. */
      const drawTrails = () => {
        if (!F || !pose) return;
        const { span, sweep, pos } = F.sprites.model.wing;
        const back = F.sprites.model.length * (0.5 - pos) - sweep * span - 1.5;
        c.lineCap = "round";
        for (const sg of [-1, 1])
          for (let i = 1; i < F.past.length; i++) {
            const [a, b] = [F.past[i - 1], F.past[i]];
            const q = b.pose;
            const force = Math.min(1, Math.max(0, (q.lift - 14) / 10)) * Math.min(1, Math.abs(q.bank ?? 0) * 3.4 + Math.max(0, (q.pitch ?? 0) - 0.05) * 5);
            const fade = 1 - (F.past[F.past.length - 1].t - b.t) / 1.1;
            if (force < 0.05 || fade <= 0) continue;
            const tip = (p: FlightPose) => {
              const [co, si] = [Math.cos(p.heading), Math.sin(p.heading)];
              const g = nearer(p.lift);
              const w = span * Math.cos(p.bank ?? 0) * g;
              const r = project(p.x + co * back * g - si * sg * w, p.y + si * back * g + co * sg * w, p.lift + (F.sprites.model.height * 0.3 - sg * span * Math.sin(p.bank ?? 0)) * g);
              return [X(r.u), Y(r.v)] as const;
            };
            c.strokeStyle = `rgba(255,255,255,${(0.5 * force * fade * fade).toFixed(3)})`;
            c.lineWidth = Math.max(1, (0.35 + (1 - fade) * 0.7) * WK * S);
            c.beginPath();
            c.moveTo(...tip(a.pose));
            c.lineTo(...tip(q));
            c.stroke();
          }
      };
      /** A puff of smoke where the wheels touch the runway. */
      const drawSmoke = () => {
        if (!F?.smoke) return;
        const age = t - F.smoke.t;
        if (age > 1.6) return;
        const { x: sx, y: sy, heading } = F.smoke.pose;
        const [co, si] = [Math.cos(heading), Math.sin(heading)];
        for (let i = 0; i < 28; i++) {
          const born = (i >> 1) * 0.022;
          const e = (age - born) / 1.1;
          if (e <= 0 || e >= 1) continue;
          const [a, b] = [(i >> 1) * 1.7 - e * 6 + (hashN(i + 3) - 0.5) * 3, (i % 2 ? 1 : -1) * (1.5 + e * 2.6) + (hashN(i) - 0.5) * 2.2];
          const q = project(sx + co * a - si * b, sy + si * a + co * b, 0.6 + e * 3.4);
          c.globalAlpha = 0.42 * (1 - e) ** 1.5;
          const [px, py, pr] = [X(q.u), Y(q.v), (1.2 + e * (3.4 + hashN(i + 5) * 3)) * WK * S];
          const soft = c.createRadialGradient(px, py, 0, px, py, pr);
          soft.addColorStop(0, "rgba(240,243,246,1)");
          soft.addColorStop(0.45, "rgba(232,236,240,.6)");
          soft.addColorStop(1, "rgba(225,230,235,0)");
          c.fillStyle = soft;
          c.beginPath();
          c.arc(px, py, pr, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
      };
      /** Clouds with their shadow. `over`: the ones higher than the plane. */
      const drawClouds = (over: boolean) => {
        if (!F || !pose) return;
        const show = ease((pose.lift - 11) / 16);
        if (show <= 0) return;
        for (const q of F.clouds) {
          if (q.h > pose.lift !== over) continue;
          const pic = F.pics[q.pic];
          const [w, h] = [pic.width * q.size, pic.height * q.size];
          const x0 = q.x + t * 2.2;
          if (!over) {
            const g = project(x0 + 10, q.y + 10);
            c.globalAlpha = 0.13 * show;
            c.fillStyle = "#0c2238";
            c.beginPath();
            c.ellipse(X(g.u), Y(g.v), w * 0.42 * S, w * 0.15 * S, 0, 0, Math.PI * 2);
            c.fill();
          }
          const p = project(x0, q.y, q.h);
          c.globalAlpha = show * (over ? 0.5 : 0.94);
          put(pic, p.u - w / 2, p.v - h / 2, pic.width, pic.height, q.size);
        }
        c.globalAlpha = 1;
      };
      let shadowDone = false;
      let highs: { lift: number; body: () => void }[] = [];
      const zoneTurn = (zoneAt: PlacedZone) => {
        const Z = F?.zone?.key === zoneAt.key ? F.zone : null;
        if (!Z || !pose) return put(zoneAt.canvas, zoneAt.x, zoneAt.y, zoneAt.canvas.width, zoneAt.canvas.height, ZU / ZONE_MAP_K);
        const zs = ZU / ZONE_K;
        const g = Z.ground;
        put(g.canvas, zoneAt.u - g.ox * zs, zoneAt.v - g.oy * zs, g.canvas.width, g.canvas.height, zs);
        const o = zoneOrigin(zoneAt);
        const [qx, qy] = [(pose.x - o[0]) / ISLAND_PS, (pose.y - o[1]) / ISLAND_PS];
        const R = zoneAt.plan.ring + 75;
        let done = !(pose.lift < 9 && Math.abs(qx) < R && Math.abs(qy) < R);
        if (!done) drawShadow();
        /* The others: on the ground between the buildings, in the sky over them. */
        const moving = Z.others.map(({ p: who, pose: q, left, rolls }) => {
          const sp = Z.sprite(who, q.heading);
          const [co, si] = [Math.cos(q.heading), Math.sin(q.heading)];
          const onto = (a: number, b: number, h: number): [number, number] => {
            const [px, py] = [q.x + co * a - si * b, q.y + si * a + co * b];
            return [X(zoneAt.u + (px - py) * ZU), Y(zoneAt.v + ((px + py) / 2 - h - q.lift) * ZU)];
          };
          if (night) landingLight(c, sp.m, onto, rolls ? beamOf(q, left) : 0);
          c.globalAlpha = 1 / (1 + q.lift * 0.08);
          put(sp.shade.canvas, zoneAt.u + (q.x - q.y) * ZU - sp.shade.cx * zs, zoneAt.v + ((q.x + q.y) / 2 + q.lift * 0.35) * ZU - sp.shade.cy * zs, sp.shade.canvas.width, sp.shade.canvas.height, zs);
          c.globalAlpha = 1;
          const body = () => {
            put(sp.body.canvas, zoneAt.u + (q.x - q.y) * ZU - sp.body.cx * zs, zoneAt.v + ((q.x + q.y) / 2 - q.lift) * ZU - sp.body.cy * zs, sp.body.canvas.width, sp.body.canvas.height, zs);
            if (night) nightLights(c, sp.m, onto, ZU * S, t);
          };
          return { q, body };
        });
        const lows = moving.filter((m) => m.q.lift < 9).sort((a, b) => a.q.x + a.q.y - b.q.x - b.q.y);
        // Mine may circle between them: the highest is drawn last.
        highs = moving.filter((m) => m.q.lift >= 9).map((m) => ({ lift: m.q.lift * ISLAND_PS, body: m.body }));
        for (const th of Z.things(t)) {
          while (lows.length && th.depth > lows[0].q.x + lows[0].q.y) lows.shift()!.body();
          if (!done && th.depth > qx + qy) {
            drawBody();
            done = shadowDone = true;
          }
          const sp = th.sprite(t);
          put(sp.canvas, zoneAt.u + (th.x - th.y) * ZU - sp.cx * zs, zoneAt.v + ((th.x + th.y) / 2) * ZU - sp.cy * zs, sp.canvas.width, sp.canvas.height, zs);
        }
        lows.forEach((m) => m.body());
        if (!done) {
          drawBody();
          shadowDone = true;
        }
      };
      const order = [...placed].sort((a, b) => a.y + a.geo.height - b.y - b.geo.height);
      const later = [...zonesAt].sort((a, b) => a.y + a.h - b.y - b.h);
      order.forEach((p) => {
        while (later.length && later[0].y + later[0].h <= p.y + p.geo.height) zoneTurn(later.shift()!);
        const hi = F && (F.from?.p.a.username === p.a.username ? F.from : F.to?.p.a.username === p.a.username ? F.to : null);
        if (!hi || !pose) {
          put(p.canvas, p.x, p.y, p.geo.width, p.geo.height, 1);
          return;
        }
        const w = hi.ground.width;
        const h = hi.ground.height;
        const f = WK / hi.k;
        put(hi.ground, hi.p.x, hi.p.y, w, h, f);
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
          put(l.canvas, hi.p.x + l.x * f, hi.p.y + l.y * f, l.canvas.width, l.canvas.height, f);
        }
        if (!done) {
          drawShadow();
          drawBody();
          shadowDone = true;
        }
      });
      later.forEach(zoneTurn);
      drawRoutes();
      highs.sort((a, b) => a.lift - b.lift);
      if (F && pose && !shadowDone) {
        drawShadow();
        highs.filter((h) => h.lift <= pose.lift).forEach((h) => h.body());
        drawClouds(false);
        drawTrails();
        drawBody();
        highs = highs.filter((h) => h.lift > pose.lift);
      }
      highs.forEach((h) => h.body());
      drawSmoke();
      drawClouds(true);

      // Clouds drift over the map; a flight has its own clouds.
      const cloudA = F ? 0 : 0.9;
      if (cloudA > 0.02 && bounds) {
        c.globalAlpha = cloudA * (night ? 0.35 : 0.8);
        c.fillStyle = night ? "#8fa3cc" : "#ffffff";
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
    [size, placed, zonesAt, selected, bounds, night],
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
  const ready = placed.length === airports.length && placed.length > 0 && size.w > 0 && zones.every((z) => zonesAt.some((p) => p.key === islandKey(z.island)));
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const zoneRef = useRef({ zones, zonesAt });
  zoneRef.current = { zones, zonesAt };
  const sizeRef = useRef(size);
  sizeRef.current = size;
  useEffect(() => {
    if (!flight || !ready) return;
    const list = placedRef.current;
    const from = list.find((p) => p.a.username === flight.from);
    const to = list.find((p) => p.a.username === flight.to);
    const zoneOf = (key: string) => ({ zn: zoneRef.current.zones.find((z) => islandKey(z.island) === key), za: zoneRef.current.zonesAt.find((z) => z.key === key) });
    const toZone = isIsland(flight.to);
    const fromZone = isIsland(flight.from);
    // Up close: the island where I land. When I leave one for another, the first stays as it is on the map.
    const { zn, za } = zoneOf(toZone ? flight.to : flight.from);
    const { zn: zf, za: zfa } = zoneOf(flight.from);
    if ((!from && !fromZone) || (!to && !toZone) || ((toZone || fromZone) && (!zn || !za)) || (fromZone && (!zf || !zfa)) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      arrived.current();
      return;
    }
    let raf = 0;
    let stop = false;
    setCaption("The crew is getting ready");
    (async () => {
      const wait = () => new Promise((r) => setTimeout(r, 20));
      await wait();
      const hi = (p: Placed): Hi => {
        const visitor = p.a.me ? null : { key: p.a.weekKey, id: getModel(plane.model, 1).id };
        // As fine as the screen, but not too big a picture for the memory.
        const k = Math.min(FK * Math.min(1.4, Math.max(1, window.devicePixelRatio || 1)), WK * Math.sqrt(14e6 / (p.geo.width * p.geo.height)));
        const { ground, layers, geo } = renderIslandLayers(p.a.model, k, { hide: p.a.me ? p.a.weekKey : null, visitor });
        if (night) [ground, ...layers.map((l) => l.canvas)].forEach(dusk);
        // Offset of the island's units in the world: from its picture's place on the map.
        const u = p.x + (geo.ox / k) * WK;
        const v = p.y + (geo.oy / k) * WK;
        return { p, k, ground, layers, world: { geo, x: v / WK + u / WK / 2, y: v / WK - u / WK / 2 } };
      };
      const home = !!to?.a.me;
      const A = from ? hi(from) : null;
      await wait();
      const B = to ? hi(to) : null;
      await wait();
      let Z: HiZone | null = null;
      let traffic: ZoneTraffic | null = null;
      let guests: ZoneGuest[] = [];
      let mine: ZoneGuest | null = null;
      let flown = !toZone;
      if ((toZone || fromZone) && zn && za) {
        const ground = zoneGround(za.plan, kind, ZONE_K);
        mine = guestOf({ username: airports[0].username, plane }, zn.myGate, 0, false, 0, !toZone);
        const own = mine;
        traffic = new ZoneTraffic(zn.gates);
        traffic.sync(zn.members.filter((m) => !m.me), zn.gates, performance.now() / 1000);
        Z = { key: za.key, ground, things: zoneThings(za.plan, kind, ZONE_K, () => [...guests, own]), others: [], sprite: movingPlanes(ZONE_K, night) };
        await wait();
      }
      if (stop) return;
      const sprites = planeSprites(plane, ZONE_K, night);
      const m = sprites.model.length;
      const start_ = A && from ? islandWays(A.world, from.a.weekKey, sprites.model.id, !from.a.me).start : zoneStart(zfa!.plan, zf!.myGate, m, zoneOrigin(zfa!), ISLAND_PS);
      const end_ = B && to ? islandWays(B.world, to.a.weekKey, sprites.model.id, !home).end : zoneEnd(za!.plan, zn!.myGate, m, zoneOrigin(za!), ISLAND_PS);
      const plan = planFlight(start_, end_);
      if (Z) {
        // The plane in every direction it will need, so nothing has to be drawn during the flight.
        let last = performance.now();
        for (let t = 0; t < plan.duration; t += 0.05) {
          sprites.body(plan.at(t));
          if (performance.now() - last > 30) {
            await wait();
            if (stop) return;
            last = performance.now();
          }
        }
      }
      /** Clouds stay over the water, so they never hide an island. */
      const overSea = (x: number, y: number, h: number) => {
        const q = project(x, y, h);
        return placed.every((p) => Math.hypot((q.u - p.x - p.geo.width / 2) / (p.geo.width / 2 + 45), (q.v - p.y - p.geo.height / 2) / (p.geo.height / 2 + 30)) > 1);
      };
      film.current = { pose: plan.at(0), left: plan.duration, from: A, to: B, zone: Z, sprites, clouds: cloudsAlong(plan.at, plan.times.air, plan.times.landed, overSea), pics: cloudPictures(night), past: [], smoke: null };

      /*
       * Only one plane lands at the friends' zone at a time. After take-off mine
       * asks to land. If somebody else is on the way down, it joins the queue in
       * the sky and circles there until it is its turn.
       */
      const o = za ? zoneOrigin(za) : [0, 0];
      const circle: Hold = { x: o[0] + ZONE_HOLD.x * ISLAND_PS, y: o[1] + ZONE_HOLD.y * ISLAND_PS, r: ZONE_HOLD.r * ISLAND_PS };
      const heightOf = (place: number) => (HOLD_LIFT + Math.max(0, place) * HOLD_STEP) * ISLAND_PS;
      const speed = HOLD_V * ISLAND_PS;
      let queue: { clear: boolean; place: number; first: string } = { clear: !toZone, place: 0, first: "" };
      let asking = false;
      let asked = -9;
      let failed = 0;
      const ask = async (now: number) => {
        if (asking || now - asked < 1.3) return;
        asking = true;
        asked = now;
        try {
          const s = await api<ZoneState & { clear: boolean }>("/api/zone", "POST", { land: true });
          failed = 0;
          if (stop) return;
          const others = s.members.filter((m) => !m.me);
          // The gates of this map stay as they were at take-off.
          traffic?.sync(others.filter((m) => m.gate < za!.plan.gates), zn!.gates, performance.now() / 1000);
          const line = s.members.find((m) => m.me)?.line ?? 0;
          const first = others.find((m) => m.air === "landing") ?? others.find((m) => m.line === line - 1);
          queue = { clear: queue.clear || s.clear, place: line, first: first?.name.split(" ")[0] ?? "" };
        } catch {
          // No connection: do not stay in the sky for ever.
          if (++failed > 3) queue = { ...queue, clear: true };
        } finally {
          asking = false;
        }
      };
      /** Where my plane is: on the plan, on its way to the circle, on the circle, or coming down from it. */
      let leg: { kind: "plan" | "join" | "circle" | "down"; plan: typeof plan; from: number; angle: number; lift: number } = { kind: "plan", plan, from: 0, angle: 0, lift: 0 };
      let clearAt = 0;
      const { times, duration } = plan;
      /** From here on it is too late to join the circle. */
      const decide = times.air + (times.landed - times.air) * 0.42;
      const fly = (t: number, dt: number): { pose: FlightPose; left: number } => {
        if (toZone && t > times.air) ask(t);
        if (queue.clear && !clearAt) clearAt = t;
        // Cleared, and on my screen too the one before me stands at its gate.
        const free = queue.clear && (!traffic?.busy || t - clearAt > 12);
        if (leg.kind === "plan" && toZone && t >= decide && t < times.landed && t - dt < decide && !free) {
          const lift = heightOf(queue.place - 1);
          const { flight: join, angle } = planToHold(plan.at(t), circle, lift, 95);
          leg = { kind: "join", plan: join, from: t, angle, lift };
        }
        const e = t - leg.from;
        if (leg.kind === "join" && e >= leg.plan.duration) leg = { ...leg, kind: "circle", from: leg.from + leg.plan.duration };
        if (leg.kind === "circle") {
          leg.lift += (heightOf(queue.place - 1) - leg.lift) * (1 - Math.exp(-dt * 0.9));
          const pose = holdPose(circle, leg.angle + ((t - leg.from) * speed) / circle.r, leg.lift);
          if (!free) return { pose, left: 99 };
          leg = { kind: "down", plan: planFromHold(pose, end_, circle.r, speed), from: t, angle: 0, lift: 0 };
        }
        const s = t - leg.from;
        return { pose: leg.plan.at(s), left: leg.kind === "join" ? 99 : leg.plan.duration - s };
      };
      const small = Math.min(1, sizeRef.current.w / 1000);
      const near = 3.7 * Math.max(0.6, small);
      const start = { ...cam.current };
      const INTRO = 1.5;
      /** How close the camera is at second t. */
      const zoomAt = (t: number) => {
        if (leg.kind === "join" || leg.kind === "circle") return near * 0.3;
        if (leg.kind === "down") {
          const { times: d, duration: end } = leg.plan;
          const s = t - leg.from;
          return near * (s < d.landed - 1.5 ? 0.36 : s < d.arrive ? 0.6 : s < end - 1.2 ? 0.85 : 1.3);
        }
        const keys: [number, number][] = [
          [0, near],
          [times.taxi, near],
          [times.taxi + 1.2, near * 0.8],
          [times.roll, near * 0.8],
          [times.air + 0.6, near * 0.72],
          [(times.air + times.landed) / 2, near * 0.6],
          [times.landed - 0.8, near * 0.8],
          [times.arrive + 0.5, near * 0.8],
          [duration - 1.2, near],
          [duration, near * 1.45],
        ];
        for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return keys[i - 1][1] * Math.pow(keys[i][1] / keys[i - 1][1], ease((t - keys[i - 1][0]) / Math.max(0.01, keys[i][0] - keys[i - 1][0])));
        return keys[keys.length - 1][1];
      };
      const focus = (p: FlightPose) => project(p.x, p.y, p.lift * 0.8);
      const t0 = performance.now();
      let phase = "";
      let last = t0;
      let up = false;
      const loop = (now: number) => {
        const s = (now - t0) / 1000;
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const t = Math.max(0, s - INTRO);
        const { pose: p, left } = fly(t, dt);
        // My part of the building grows when I touch the runway, and goes when I take off.
        if (p.lift > 0.05) flown = true;
        if (mine) mine.down = toZone ? mine.down || (flown && p.lift < 0.05) : mine.down && p.lift < 0.05;
        const fm = film.current!;
        if (p.lift > 2) up = true;
        else if (up && p.lift < 0.05) {
          up = false;
          fm.smoke = { t: now / 1000, pose: p };
        }
        fm.past.push({ t: now / 1000, pose: p });
        while (fm.past[0].t < now / 1000 - 1.1) fm.past.shift();
        Object.assign(fm, { pose: p, left });
        if (traffic && Z) {
          const seen = traffic.tick(now / 1000, leg.kind === "down" || (leg.kind === "plan" && t >= decide));
          guests = seen.guests;
          Z.others = seen.movers;
        }
        const waits = leg.kind === "join" || leg.kind === "circle";
        // Look a little ahead of the plane. In the queue, look at the whole circle.
        const f = waits ? project(circle.x + 25, circle.y + 45, leg.lift * 0.5) : focus(leg.kind === "plan" ? plan.at(Math.min(duration, t + 0.35)) : p);
        const z = zoomAt(t);
        if (s < INTRO) {
          const e = ease(s / INTRO);
          cam.current = { x: start.x + (f.u - start.x) * e, y: start.y + (f.v - start.y) * e, z: start.z * Math.pow(z / start.z, e) };
        } else {
          const slow = leg.kind !== "plan";
          const q = 1 - Math.exp(-dt * (waits ? 1.6 : slow ? 3.5 : 7));
          const cur = cam.current;
          cam.current = { x: cur.x + (f.u - cur.x) * q, y: cur.y + (f.v - cur.y) * q, z: slow ? cur.z * Math.pow(z / cur.z, 1 - Math.exp(-dt * 1.7)) : z };
        }
        const key = waits ? `wait ${queue.place} ${queue.first}` : p.phase;
        if (waits && key !== phase) {
          phase = key;
          setCaption(queue.place > 1 ? `Waiting in the sky: number ${queue.place} in the queue` : `Waiting in the sky: ${queue.first || "another plane"} lands first`);
        } else if (key !== phase) {
          phase = key;
          const camp = zn?.name ? zn.name : zn?.island ? "the private island" : night ? "the campfire" : "the friends' zone";
          setCaption(toZone && p.phase === "landed" ? "Welcome! Leave the runway by W" : toZone && p.phase === "arrive" ? `Around the ring to ${night ? "stand" : "gate"} ${zn!.myGate + 1}` : home && p.phase === "arrive" ? "Taxiing to your gate" : CAPTION[p.phase](toZone ? camp : home ? "your airport" : `${to!.a.name.split(" ")[0]}'s airport`));
        }
        drawRef.current(now / 1000);
        if (left <= 0) {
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
                <StatusTag status={st} today={p.a.todayMs} short />
              </span>
            </button>
          );
        })}
      {!flying &&
        zones.map((zone) => {
          const key = islandKey(zone.island);
          const zoneAt = zonesAt.find((z) => z.key === key);
          if (!zoneAt) return null;
          const pos = toScreen(zoneAt.x + zoneAt.w / 2, zoneAt.y + zoneAt.h * 0.52);
          const [w, h] = [zoneAt.w * c.z, zoneAt.h * c.z];
          const names = zone.members.flatMap((m) => (m.me ? (zone.island ? ["You"] : []) : [m.name.split(" ")[0]])).sort((a, b) => Number(b === "You") - Number(a === "You"));
          const who = names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ");
          const name = zone.name ? zone.name : zone.island ? "Private island" : night ? "Campfire" : "Friends' zone";
          return (
            <button key={key} type="button" className={`world-spot${selected === key ? " on" : ""}${zone.island ? " private" : ""}`} style={{ left: pos.left - w * 0.42, top: pos.top - h * 0.42, width: w * 0.84, height: h * 0.96 }} onClick={() => onPick?.(key)} aria-label={`${name}, ${who ? `${who} there now` : "nobody there"}`}>
              <span className="world-tag">
                <b>
                  {zone.island ? <Padlock /> : null}
                  {name}
                </b>
                <span className={`st${who ? " studying" : ""}`}>{who || "Nobody yet"}</span>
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
