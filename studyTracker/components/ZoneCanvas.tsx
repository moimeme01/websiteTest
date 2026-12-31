"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Rest, ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { Status } from "@/lib/social";
import { getModel } from "@/lib/iso";
import { ZONE_HOLD, zoneGround, zoneThings, type ZoneGuest, type ZoneThing } from "@/lib/zone";
import { ZONE_K, beamOf, landingLight, movingPlanes, nightLights } from "@/lib/zone-scene";
import { ZoneTraffic } from "@/lib/zone-traffic";
import { HOLD_LIFT, HOLD_STEP } from "@/lib/flight";
import { cssAt } from "@/lib/people-colors";
import { endOf, fmtLeft } from "@/lib/rest";
import { AirportSign, LiveTimer, useArrival } from "./StatusTag";
import { Wave } from "./VoiceProvider";

/** Seconds of the camera from your gate to the whole zone after landing. */
const ZOOM_S = 2.6;
/** Pixels per zone unit at the end of the flight, see WorldMap. */
const CLOSE = 7.3;
/** Never closer than this many pixels per zone unit. */
const NEAREST = 13;
/** What the user did to the camera: closer (z above 1) or further, and moved, in zone units. */
type View = { z: number; u: number; v: number };
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const hashN = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Somebody's voice right now: a message that plays, or my own recording. */
export type Speaks = { username: string; peaks: string; part: number; live?: boolean };

/** My course, chosen on my own plane. */
export type CourseEdit = { open: boolean; toggle: () => void; /** The boarding pass, while it is open. */ pass: React.ReactNode };

/** What is left of a break. */
function RestLeft({ rest }: { rest: Rest }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const left = endOf(rest) - now;
  return <>{left > 0 ? `Break · ${fmtLeft(left)}` : "Boarding"}</>;
}

/** Over the plane of somebody in the lounge: a cup, to see from far away. */
function BreakBadge() {
  return (
    <span className="break-badge" role="img" aria-label="On a break in the lounge">
      <svg width="30" height="30" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#1c1c1e" d="M1 6h1v7H1zM2 5h10v1H2zM12 6h1v1h2v1h-2v3h2v1h-2v1h-1zM15 8h1v3h-1zM2 13h1v1H2zM3 14h9v1H3zM4 1h1v1H4zM5 2h1v2H5zM8 0h1v2H8zM9 2h1v2H9z" />
        <path fill="#8a4b20" d="M3 7h8v2H3z" />
      </svg>
    </span>
  );
}

/** What is written over a plane. */
function Plate({ m, status, says, speaks, edit }: { m: ZoneMember; status: Status; says?: { id: number; text: string }; speaks: Speaks | null; /** My plane during a session: choose or change the course. */ edit?: CourseEdit }) {
  const arrival = useArrival(status.reached, m.arrived && (status.kind === "studying" || status.kind === "break"));
  /** Hangs under the name. */
  const user = (
    <span className="plate-user" style={{ background: cssAt(m.gate) }}>
      @{m.username}
    </span>
  );
  if (m.air === "waiting")
    return (
      <>
        <span className="plate">
          <b style={{ background: cssAt(m.gate) }}>{m.name.split(" ")[0]}</b>
          <span className="st">{m.line === 1 ? "Lands next" : `Waits to land · ${m.line}`}</span>
        </span>
        {user}
      </>
    );
  const active = status.kind === "studying" || status.kind === "break";
  return (
    <>
      {speaks && (
        <span className={`speaks${speaks.live ? " live" : ""}`}>
          {speaks.live && "●"}
          <Wave peaks={speaks.peaks} part={speaks.part} />
        </span>
      )}
      {arrival && (
        <span className="bubble landed" style={{ borderColor: cssAt(m.gate) }}>
          <AirportSign reached={arrival} />
          {m.me ? "You've" : "I've"} just reached {arrival.city}!
        </span>
      )}
      {says && (
        <span key={says.id} className="bubble" style={{ borderColor: cssAt(m.gate) }}>
          {says.text}
        </span>
      )}
      {/* Only while the mouse or the keyboard is on my plane (see v3.css). */}
      {edit && !status.course && <span className="zone-add">+ Course</span>}
      {active && status.course && (
        <span className="zone-course" style={{ borderLeftColor: status.color ?? "#c4c4bd" }}>
          {status.course}
        </span>
      )}
      {m.rest && !active && <BreakBadge />}
      <span className="plate">
        <b style={{ background: cssAt(m.gate) }}>{m.me ? "You" : m.name.split(" ")[0]}</b>
        <span className={`st ${status.kind}`}>{m.rest && !active ? <RestLeft rest={m.rest} /> : active ? <>{status.kind === "break" && "Break · "}<LiveTimer status={status} /></> : m.me ? "Ready" : "Not studying"}</span>
        {active && <AirportSign reached={status.reached} />}
      </span>
      {user}
      {edit && <button type="button" className="zone-hit" data-pass-toggle aria-haspopup="dialog" aria-expanded={edit.open} aria-label={status.course ? `Studying ${status.course}. Change the course` : "Choose a course"} title={status.course ? "Change the course" : undefined} onClick={edit.toggle} />}
    </>
  );
}

/**
 * The friends' zone, live: planes land, leave, and stand at their gates, with
 * the name, course and timer of their owner. `landed`: you arrive just now.
 */
export default function ZoneCanvas({ state, night, landed, myStatus, says, speaks, edit }: { edit?: CourseEdit; speaks: Speaks | null; /** What each person said last, by username. */ says: Map<string, { id: number; text: string }>; state: ZoneState; night: boolean; landed: boolean; myStatus: Status | null }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const plates = useRef(new Map<string, HTMLDivElement>());
  const passBox = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const t0 = useRef(0);
  const traffic = useRef<ZoneTraffic | null>(null);
  const fresh = useRef(landed);
  const secs = () => performance.now() / 1000;
  const view = useRef<View>({ z: 1, u: 0, v: 0 });
  /** The view glides there. Null: it is there. */
  const goal = useRef<View | null>(null);
  /** The view changed: draw it now. */
  const dirty = useRef(false);
  /** The camera without the user, and the land in zone units around the middle, from the last drawing. */
  const base = useRef({ S: 1, u: 0, v: 0, land: { u: 0, v: 0, w: 1, h: 1 } });
  /** The whole island between the top bar and the cards. */
  const whole = (): View => {
    const { S, u, v, land } = base.current;
    const [top, low] = [84, 96];
    const all = Math.min((size.w - 16) / land.w, (size.h - top - low) / land.h);
    return { z: all / S, u: land.u - u, v: land.v + (low - top) / 2 / all - v };
  };
  const limit = (n: View): View => {
    const { S, u, v, land } = base.current;
    const clamp = (x: number, mid: number, half: number) => Math.max(mid - half, Math.min(mid + half, x));
    return { z: Math.max(Math.min(1, whole().z) * 0.9, Math.min(Math.max(NEAREST / S, 1.2), n.z)), u: clamp(n.u, land.u - u, land.w / 2), v: clamp(n.v, land.v - v, land.h / 2) };
  };
  const zoomBy = (f: number) => {
    const n = goal.current ?? view.current;
    goal.current = limit({ ...n, z: n.z * f });
  };
  /** Closer or further at a point of the screen, which stays where it is. */
  const zoomAt = (f: number, clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    const [x, y] = [clientX - r.left - size.w / 2, clientY - r.top - size.h / 2];
    const o = view.current;
    const S = base.current.S;
    const { z } = limit({ ...o, z: o.z * f });
    goal.current = null;
    view.current = limit({ z, u: o.u + x / S / o.z - x / S / z, v: o.v + y / S / o.z - y / S / z });
    dirty.current = true;
  };
  const moveBy = (dx: number, dy: number) => {
    const o = view.current;
    const k = base.current.S * o.z;
    goal.current = null;
    view.current = limit({ ...o, u: o.u - dx / k, v: o.v - dy / k });
    dirty.current = true;
  };
  const zoomer = useRef(zoomAt);
  zoomer.current = zoomAt;
  /** Fingers or the mouse on the island. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const press = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".zoom-ctl, .zone-pass")) return;
    if (!fingers.current.size) {
      dragged.current = false;
      start.current = { x: e.clientX, y: e.clientY };
    }
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent) => {
    const f = fingers.current;
    const was = f.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    if (f.size === 1 && !dragged.current && Math.hypot(now.x - start.current.x, now.y - start.current.y) < 6) return;
    if (!dragged.current) {
      dragged.current = true;
      for (const id of f.keys()) box.current?.setPointerCapture(id);
    }
    const other = [...f].find(([id]) => id !== e.pointerId)?.[1];
    f.set(e.pointerId, now);
    if (!other) return moveBy(now.x - was.x, now.y - was.y);
    // Two fingers: the middle moves the island, their distance zooms.
    moveBy((now.x - was.x) / 2, (now.y - was.y) / 2);
    zoomAt(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), (now.x + other.x) / 2, (now.y + other.y) / 2);
  };
  const release = (e: React.PointerEvent) => fingers.current.delete(e.pointerId);
  useEffect(() => {
    const el = box.current!;
    // Ctrl or ⌘ and the wheel, and two fingers on a trackpad. Safari has its own event for those.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomer.current(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    };
    let scale = 1;
    const gesture = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      if (e.type === "gesturechange" && !fingers.current.size) zoomer.current(g.scale / scale, g.clientX, g.clientY);
      scale = e.type === "gesturestart" ? 1 : g.scale;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gesture);
    el.addEventListener("gesturechange", gesture);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", gesture);
      el.removeEventListener("gesturechange", gesture);
    };
  }, []);

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    t0.current = secs();
    return () => ro.disconnect();
  }, []);

  const json = useMemo(() => JSON.stringify([state.gates, state.members.map(({ username, me, gate, arrived, air, line, plane }) => ({ username, me, gate, arrived, air, line, plane }))]), [state]);
  useEffect(() => {
    const [gates, members] = JSON.parse(json);
    traffic.current ??= new ZoneTraffic(gates);
    traffic.current.sync(members, gates, secs(), fresh.current);
    fresh.current = false;
  }, [json]);

  const heights = useMemo(() => new Map(state.members.map((m) => [m.username, getModel(m.plane.model, 1)])), [state.members]);
  const breaks = useRef(new Set<number>());
  breaks.current = new Set(state.members.filter((m) => m.arrived && m.rest).map((m) => m.gate));
  const tall = useRef(heights);
  tall.current = heights;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !size.w) return;
    const kind = night ? "camp" : "terminal";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = (canvas.width = Math.round(size.w * dpr));
    const H = (canvas.height = Math.round(size.h * dpr));
    const c = canvas.getContext("2d")!;
    let gates = 0;
    let ground: ReturnType<typeof zoneGround>;
    let guests: ZoneGuest[] = [];
    let things: (t: number) => ZoneThing[];
    const flying = movingPlanes(ZONE_K, night);
    /** 0–1: the camera shows the queue in the sky too. */
    let wide = 0;
    let rows = 0;
    let before = 0;

    const draw = (now: number) => {
      const tr = traffic.current;
      if (!tr) return;
      const { guests: list, movers } = tr.tick(now);
      // Whoever takes a break sits in the lounge, not at the fire.
      const out = breaks.current;
      guests = out.size ? list.map((g) => (out.has(g.gate) ? { ...g, walk: 0 } : g)) : list;
      const z = tr.plan;
      if (gates !== z.gates) {
        gates = z.gates;
        ground = zoneGround(z, kind, ZONE_K);
        things = zoneThings(z, kind, ZONE_K, () => guests);
      }
      /* Camera: everything between the top bar and the cards; on a phone, the gates only. */
      const [top, low] = [70, 96];
      const whole = Math.min(size.w / (2.83 * z.ring + 26), (size.h - top - low) / (1.42 * z.ring + 22));
      const close = Math.min(size.w / (2.3 * (z.nose + 20)), (size.h - top - low) / (1.42 * (z.nose + 20)));
      const S1 = size.w < 700 ? Math.max(whole, close) : whole;
      // Planes wait in the sky: step back to see them. Until the last one is down, or it would jump at each landing.
      const dt = Math.min(0.2, now - before);
      const high = tr.inSky;
      const busy = high > 0 || (wide > 0.5 && movers.some((mv) => mv.rolls && mv.pose.lift > 3));
      const go = !before || reduce ? 1 : 1 - Math.exp(-dt * 1.3);
      wide += ((busy ? 1 : 0) - wide) * go;
      rows += (Math.max(high, 1) - rows) * go;
      before = now;
      const e = landed && !reduce ? ease((now - t0.current - 0.2) / ZOOM_S) : 1;
      let [u0, v0, S] = [0, -3 + (low - top) / 2 / S1, S1];
      const mine = tr.gateOf(state.members.find((m) => m.me)?.username ?? "");
      if (e < 1 && mine !== null) {
        const a = z.angles[mine];
        const r = z.nose + 7;
        const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
        S = CLOSE * Math.pow(S1 / CLOSE, e);
        u0 = (x - y) * (1 - e) + u0 * e;
        v0 = ((x + y) / 2) * (1 - e) + v0 * e;
      }
      if (wide > 0.001) {
        const up = ZONE_HOLD.y / 2 - ZONE_HOLD.r * 0.72 - HOLD_LIFT - (rows - 1) * HOLD_STEP - 16;
        const down = 0.71 * z.ring + 8;
        const Sw = Math.min(S1, size.w / (size.w < 700 ? 150 : 210), (size.h - top - low) / (down - up));
        const vw = (up + down) / 2 + (low - top) / 2 / Sw;
        const f = wide * e;
        S *= Math.pow(Sw / S, f);
        v0 += (vw - v0) * f;
      }
      /* The user's zoom, on top of all that. */
      base.current = { S, u: u0, v: v0, land: { u: (ground.canvas.width / 2 - ground.ox) / ZONE_K, v: (ground.canvas.height / 2 - ground.oy) / ZONE_K, w: ground.canvas.width / ZONE_K, h: ground.canvas.height / ZONE_K } };
      const to = goal.current;
      if (to) {
        const o = view.current;
        const q = reduce ? 1 : 1 - Math.exp(-dt * 9);
        view.current = { z: o.z * Math.pow(to.z / o.z, q), u: o.u + (to.u - o.u) * q, v: o.v + (to.v - o.v) * q };
        if (reduce || Math.abs(to.z / view.current.z - 1) + (Math.abs(to.u - view.current.u) + Math.abs(to.v - view.current.v)) / 60 < 0.002) {
          view.current = to;
          goal.current = null;
        }
      }
      dirty.current = false;
      S *= view.current.z;
      u0 += view.current.u;
      v0 += view.current.v;
      const X = (u: number) => (u - u0) * S * dpr + W / 2;
      const Y = (v: number) => (v - v0) * S * dpr + H / 2;
      const f = (S * dpr) / ZONE_K;
      const put = (img: HTMLCanvasElement, u: number, v: number, cx: number, cy: number) => {
        const [x, y, w, h] = [X(u) - cx * f, Y(v) - cy * f, img.width * f, img.height * f];
        if (x > W || y > H || x + w < 0 || y + h < 0) return;
        c.drawImage(img, x, y, w, h);
      };
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = f < 0.6 ? "high" : "medium";
      c.fillStyle = night ? "rgb(24,52,82)" : "#5cb2c4";
      c.fillRect(0, 0, W, H);
      // Waves.
      const G = 20;
      const px = Math.max(1, Math.round(0.7 * S * dpr));
      const t = reduce ? 0 : now;
      for (let j = Math.floor((v0 - size.h / 2 / S) / G); j <= Math.ceil((v0 + size.h / 2 / S) / G); j++)
        for (let i = Math.floor((u0 - size.w / 2 / S) / G); i <= Math.ceil((u0 + size.w / 2 / S) / G); i++) {
          const h = hashN(i * 57 + j * 131);
          if (Math.sin(t * 0.9 + h * 20) < -0.2) continue;
          c.fillStyle = night ? (h > 0.5 ? "#2f6290" : "#28557f") : h > 0.5 ? "#96d6e2" : "#74c3d2";
          c.fillRect(Math.round(X((i + hashN(i + j * 17)) * G + Math.sin(t * 0.4 + h * 9) * 1.3)), Math.round(Y((j + hashN(i * 13 + j)) * G)), px * (3 + Math.round(h * 4)), px);
        }

      put(ground.canvas, 0, 0, ground.ox, ground.oy);
      /* Planes that move: low ones between the buildings by depth, high ones over everything, the highest last. */
      const moving = movers.map((mv) => {
        const p = mv.pose;
        const sp = flying(mv.p, p.heading);
        const [co, si] = [Math.cos(p.heading), Math.sin(p.heading)];
        const on = (a: number, b: number, h: number): [number, number] => {
          const [x, y] = [p.x + co * a - si * b, p.y + si * a + co * b];
          return [X(x - y), Y((x + y) / 2 - h - p.lift)];
        };
        const body = () => {
          put(sp.body.canvas, p.x - p.y, (p.x + p.y) / 2 - p.lift, sp.body.cx, sp.body.cy);
          if (night) nightLights(c, sp.m, on, S * dpr, t);
        };
        if (night) landingLight(c, sp.m, on, mv.rolls ? beamOf(p, mv.left) : 0);
        c.globalAlpha = 1 / (1 + p.lift * 0.08);
        put(sp.shade.canvas, p.x - p.y, (p.x + p.y) / 2 + p.lift * 0.35, sp.shade.cx, sp.shade.cy);
        c.globalAlpha = 1;
        return { p, body };
      });
      const lows = moving.filter((o) => o.p.lift < 9).sort((a, b) => a.p.x + a.p.y - b.p.x - b.p.y);
      for (const o of things(t)) {
        while (lows.length && o.depth > lows[0].p.x + lows[0].p.y) lows.shift()!.body();
        const s = o.sprite(t);
        put(s.canvas, o.x - o.y, (o.x + o.y) / 2, s.cx, s.cy);
      }
      lows.forEach((o) => o.body());
      moving.filter((o) => o.p.lift >= 9).sort((a, b) => a.p.lift - b.p.lift).forEach((o) => o.body());

      /* Plates follow their plane. */
      for (const [name, el] of plates.current) {
        const m = tall.current.get(name);
        const g = tr.gateOf(name);
        const rolls = movers.find((mv) => mv.p.username === name)?.pose ?? null;
        if (!m || (g === null && !rolls)) {
          el.style.opacity = "0";
          continue;
        }
        const r = g === null ? 0 : z.nose + m.length * 0.55;
        const [x, y] = rolls ? [rolls.x, rolls.y] : [Math.cos(z.angles[g!]) * r, Math.sin(z.angles[g!]) * r];
        const h = m.height + 6.5 + (rolls?.lift ?? 0);
        const half = el.offsetWidth / 2 + 6;
        const sx = X(x - y) / dpr;
        const sy = Y((x + y) / 2 - h) / dpr;
        el.style.transform = `translate(${Math.max(half, Math.min(size.w - half, sx)).toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
        // A plane next to the screen has no name on it (zoomed in, a plane at the gate may be half in the picture).
        const edge = rolls ? 0 : half;
        el.style.opacity = e < 0.75 || sx < -edge || sx > size.w + edge || sy < 0 || sy > size.h + 60 ? "0" : "1";
        if (!el.classList.contains("mine")) continue;
        // The plane under my plate answers to the mouse too, and the boarding pass opens next to it.
        el.style.setProperty("--hit-w", `${Math.max(70, m.length * 1.3 * S).toFixed(0)}px`);
        el.style.setProperty("--hit-h", `${((h + m.length * 0.4) * S).toFixed(0)}px`);
        const pb = passBox.current;
        if (pb) {
          const [bw, bh] = [pb.offsetWidth, pb.offsetHeight];
          const right = sx + half + 14;
          const bx = right + bw < size.w - 12 ? right : sx - half - 14 - bw;
          pb.style.transform = `translate(${Math.max(12, Math.min(size.w - bw - 12, bx)).toFixed(1)}px, ${Math.max(76, Math.min(size.h - bh - 16, sy - 60)).toFixed(1)}px)`;
        }
      }
    };

    let raf = 0;
    let last = 0;
    const loop = (ms: number) => {
      const now = ms / 1000;
      const smooth = (traffic.current?.lively(now) && !reduce) || (landed && now - t0.current < ZOOM_S + 0.5);
      // Nobody moves: 10 pictures a second are enough for the fire and the people.
      if (smooth || goal.current || dirty.current || now - last > (reduce ? 1 : 0.1)) {
        last = now;
        draw(now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, night, landed]);

  const others = state.members.filter((m) => !m.me).length;
  return (
    <div
      ref={box}
      className="zone-canvas zone-move"
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onClickCapture={(e) => {
        // The end of a drag is no click on my plane.
        if (dragged.current && !(e.target as HTMLElement).closest(".zoom-ctl, .zone-pass")) e.stopPropagation();
        dragged.current = false;
      }}
    >
      <canvas ref={ref} role="img" aria-label={`${night ? "The campfire" : "The friends' zone"}: your plane and ${others} other${others === 1 ? "" : "s"}`} />
      {state.members.map((m) => (
        <div
          key={m.username}
          className={`zone-plate${m.me && m.arrived && edit ? " mine" : ""}`}
          ref={(el) => {
            if (el) plates.current.set(m.username, el);
            else plates.current.delete(m.username);
          }}
        >
          <Plate m={m} says={says.get(m.username)} speaks={speaks?.username === m.username ? speaks : null} status={m.me ? (myStatus ?? { ...m.status, kind: "online" }) : m.status} edit={m.me && m.arrived ? edit : undefined} />
        </div>
      ))}
      {edit?.open && (
        <div ref={passBox} className="zone-pass">
          {edit.pass}
        </div>
      )}
      <div className="zoom-ctl">
        <button type="button" onClick={() => zoomBy(1.5)} aria-label="Zoom in" title="Zoom in">
          +
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out" title="Zoom out">
          −
        </button>
        <button type="button" onClick={() => (goal.current = whole())} aria-label="See the whole island" title="See the whole island">
          <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
          </svg>
        </button>
      </div>
    </div>
  );
}
