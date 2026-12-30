"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { Status } from "@/lib/social";
import { getModel } from "@/lib/iso";
import { planeSprite, zoneGround, zoneThings, type ZoneGuest, type ZoneThing } from "@/lib/zone";
import { ZONE_K, beamOf, landingLight, nightLights } from "@/lib/zone-scene";
import { ZoneTraffic, type Mover } from "@/lib/zone-traffic";
import { liveryFor } from "@/config/airlines";
import { LiveTimer } from "./StatusTag";

/** Seconds of the camera from your gate to the whole zone after landing. */
const ZOOM_S = 2.6;
/** Pixels per zone unit at the end of the flight, see WorldMap. */
const CLOSE = 7.3;
const STEP = Math.PI / 90;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const hashN = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** What is written over a plane. */
function Plate({ m, status }: { m: ZoneMember; status: Status }) {
  const active = status.kind === "studying" || status.kind === "break";
  return (
    <>
      {active && status.course && (
        <span className="zone-course" style={{ borderLeftColor: status.color ?? "#c4c4bd" }}>
          {status.course}
        </span>
      )}
      <span className="plate">
        <b>{m.me ? "You" : m.name.split(" ")[0]}</b>
        <span className={`st ${status.kind}`}>{active ? <>{status.kind === "break" && "Break · "}<LiveTimer status={status} /></> : m.me ? "Ready" : "Not studying"}</span>
      </span>
    </>
  );
}

/**
 * The friends' zone, live: planes land, leave, and stand at their gates, with
 * the name, course and timer of their owner. `landed`: you arrive just now.
 */
export default function ZoneCanvas({ state, night, landed, myStatus }: { state: ZoneState; night: boolean; landed: boolean; myStatus: Status | null }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const plates = useRef(new Map<string, HTMLDivElement>());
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

  const json = useMemo(() => JSON.stringify([state.gates, state.members.map(({ username, me, gate, arrived, plane }) => ({ username, me, gate, arrived, plane }))]), [state]);
  useEffect(() => {
    const [gates, members] = JSON.parse(json);
    traffic.current ??= new ZoneTraffic(gates);
    traffic.current.sync(members, gates, secs(), fresh.current);
    fresh.current = false;
  }, [json]);

  const heights = useMemo(() => new Map(state.members.map((m) => [m.username, getModel(m.plane.model, 1)])), [state.members]);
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
    const planes = new Map<string, ReturnType<typeof planeSprite>>();
    const flying = (mv: Mover) => {
      const m = getModel(mv.p.plane.model, 1);
      const step = ((Math.round(mv.pose.heading / STEP) % 180) + 180) % 180;
      const key = `${mv.p.username}|${m.id}|${step}`;
      let hit = planes.get(key);
      if (!hit) {
        if (planes.size > 400) planes.clear();
        hit = planeSprite(m, liveryFor(mv.p.plane.seed, m, mv.p.plane.paint), step * STEP, ZONE_K, night);
        planes.set(key, hit);
      }
      return { ...hit, m };
    };

    const draw = (now: number) => {
      const tr = traffic.current;
      if (!tr) return;
      const { guests: list, mover } = tr.tick(now);
      guests = list;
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
      let done = !mover;
      const p = mover?.pose;
      const sp = mover && flying(mover);
      const on = (a: number, b: number, h: number): [number, number] => {
        const [co, si] = [Math.cos(p!.heading), Math.sin(p!.heading)];
        const [x, y] = [p!.x + co * a - si * b, p!.y + si * a + co * b];
        return [X(x - y), Y((x + y) / 2 - h - p!.lift)];
      };
      const body = () => {
        put(sp!.body.canvas, p!.x - p!.y, (p!.x + p!.y) / 2 - p!.lift, sp!.body.cx, sp!.body.cy);
        if (night) nightLights(c, sp!.m, on, S * dpr, t);
      };
      if (p && sp) {
        if (night) landingLight(c, sp.m, on, beamOf(p, mover!.flight.duration - mover!.t));
        c.globalAlpha = 1 / (1 + p.lift * 0.08);
        put(sp.shade.canvas, p.x - p.y, (p.x + p.y) / 2 + p.lift * 0.35, sp.shade.cx, sp.shade.cy);
        c.globalAlpha = 1;
      }
      for (const o of things(t)) {
        // High in the air: over everything.
        if (!done && p!.lift < 9 && o.depth > p!.x + p!.y) {
          body();
          done = true;
        }
        const s = o.sprite(t);
        put(s.canvas, o.x - o.y, (o.x + o.y) / 2, s.cx, s.cy);
      }
      if (!done) body();

      /* Plates follow their plane. */
      for (const [name, el] of plates.current) {
        const m = tall.current.get(name);
        const g = tr.gateOf(name);
        const rolls = mover?.p.username === name ? p! : null;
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
          className="zone-plate"
          ref={(el) => {
            if (el) plates.current.set(m.username, el);
            else plates.current.delete(m.username);
          }}
        >
          <Plate m={m} status={m.me ? (myStatus ?? { ...m.status, kind: "online" }) : m.status} />
        </div>
      ))}
    </div>
  );
}
