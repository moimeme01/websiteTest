"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { Status } from "@/lib/social";
import { getModel } from "@/lib/iso";
import { ZONE_HOLD, zoneGround, zoneThings, type ZoneGuest, type ZoneThing } from "@/lib/zone";
import { ZONE_K, beamOf, landingLight, movingPlanes, nightLights } from "@/lib/zone-scene";
import { ZoneTraffic } from "@/lib/zone-traffic";
import { HOLD_LIFT, HOLD_STEP } from "@/lib/flight";
import { cssAt } from "@/lib/people-colors";
import { AirportSign, LiveTimer, useArrival } from "./StatusTag";
import { Wave } from "./VoiceProvider";

/** Seconds of the camera from your gate to the whole zone after landing. */
const ZOOM_S = 2.6;
/** Pixels per zone unit at the end of the flight, see WorldMap. */
const CLOSE = 7.3;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const hashN = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Somebody's voice right now: a message that plays, or my own recording. */
export type Speaks = { username: string; peaks: string; part: number; live?: boolean };

/** My course, chosen on my own plane. */
export type CourseEdit = { open: boolean; toggle: () => void; /** The boarding pass, while it is open. */ pass: React.ReactNode };

/** What is written over a plane. */
function Plate({ m, status, says, speaks, edit }: { m: ZoneMember; status: Status; says?: { id: number; text: string }; speaks: Speaks | null; /** My plane during a session: choose or change the course. */ edit?: CourseEdit }) {
  const arrival = useArrival(status.reached, m.arrived && (status.kind === "studying" || status.kind === "break"));
  if (m.air === "waiting")
    return (
      <span className="plate">
        <b style={{ background: cssAt(m.gate) }}>{m.name.split(" ")[0]}</b>
        <span className="st">{m.line === 1 ? "Lands next" : `Waits to land · ${m.line}`}</span>
      </span>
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
      <span className="plate">
        <b style={{ background: cssAt(m.gate) }}>{m.me ? "You" : m.name.split(" ")[0]}</b>
        <span className={`st ${status.kind}`}>{m.rest ? "In the lounge" : active ? <>{status.kind === "break" && "Break · "}<LiveTimer status={status} /></> : m.me ? "Ready" : "Not studying"}</span>
        {active && <AirportSign reached={status.reached} />}
      </span>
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
        el.style.opacity = e < 0.75 || (rolls && (sx < 0 || sx > size.w || sy < 0)) ? "0" : "1";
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
      if (smooth || now - last > (reduce ? 1 : 0.1)) {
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
    <div ref={box} className="zone-canvas">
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
    </div>
  );
}
