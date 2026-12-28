"use client";
import { useEffect, useRef, useState } from "react";
import { arriving, arrivingSeconds, renderGates, type Anchor, type GateScene } from "@/lib/gate";
import { textScaleFor } from "@/lib/iso";
import StatusTag from "./StatusTag";
import type { GatePlane, Status } from "@/lib/social";
import type { ChatMessage } from "@/lib/social";

/** A bubble stays over the plane this long. */
const BUBBLE_MS = 45_000;

export type Side = { name: string; plane: GatePlane; status: Status | null; bubbles: { id: number; text: string; at: number }[]; typing?: boolean; mine?: boolean };

/** Bubbles of one side, newest last. */
export const bubblesOf = (list: ChatMessage[], mine: boolean) => list.filter((m) => m.mine === mine);

/**
 * Two planes at two gates next to each other: the host's (behind) and the
 * visitor's (in front), each with its owner's chat bubbles. Whoever is studying
 * has a follow-me car next to the plane, with their timer on its board.
 */
export default function GateDuo({ host, visitor, arrive }: { host: Side; visitor: Side; arrive: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [spots, setSpots] = useState<Anchor[]>([]);
  const [now, setNow] = useState(0);
  const [docked, setDocked] = useState(!arrive);
  const t0 = useRef(0);

  // Start of each running timer on this computer's clock (null: not studying).
  const since = (s: Status | null) => (s?.kind === "studying" ? Date.now() - (s.ms ?? 0) : null);
  const timers = useRef<(number | null)[]>([null, null]);
  const [hs, vs] = [host.status, visitor.status];
  useEffect(() => {
    timers.current = [since(hs), since(vs)];
  }, [hs, vs]);
  // Both stands wear the host's skin; each plane keeps its own paint.
  const scenes: [GateScene, GateScene] = [
    { status: host.plane.code ? "building" : "closed", model: host.plane.model, tier: host.plane.tier, seed: host.plane.seed, code: host.plane.code, war: host.plane.war, paint: host.plane.paint },
    { status: "parked", model: visitor.plane.model, tier: visitor.plane.tier, seed: visitor.plane.seed, code: host.plane.nextCode ?? "V1", war: host.plane.war, paint: visitor.plane.paint },
  ];
  const json = JSON.stringify(scenes);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(1300, Math.max(640, Math.round(el.clientWidth)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !width) return;
    const sc: [GateScene, GateScene] = JSON.parse(json);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    let known = "";
    const arrival = arrive && !reduce ? arrivingSeconds(sc[1]) : 0; // also works out the routes, before the clock starts
    if (!t0.current) t0.current = performance.now();
    const paint = (t: number) => {
      const since = (performance.now() - t0.current) / 1000;
      const moving = since < arrival;
      sc.forEach((x, i) => (x.studyMs = timers.current[i] === null ? null : Date.now() - timers.current[i]!));
      const a = renderGates(canvas, moving ? [sc[0], { ...sc[1], anim: arriving(sc[1], since) }] : sc, t, width, textScaleFor());
      const k = JSON.stringify(a);
      if (k !== known) {
        known = k;
        setSpots(a);
      }
      if (!moving || since > 3) setDocked(true);
      return moving;
    };
    if (reduce) {
      paint(0);
      // No motion, but the timer on the car still counts.
      const id = setInterval(() => paint(0), 1000);
      return () => clearInterval(id);
    }
    let moving = arrive;
    const loop = (n: number) => {
      if (n - last > (moving ? 40 : 125)) {
        last = n;
        moving = paint(n / 1000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [json, width, arrive]);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="duo" ref={box}>
      <canvas ref={ref} role="img" aria-label={`${host.name}'s plane at gate ${host.plane.code ?? "closed"}, ${visitor.name}'s plane at the gate next to it`} />
      {docked &&
        [host, visitor].map((s, i) => {
          const at = spots[i];
          if (!at) return null;
          const list = s.bubbles.filter((b) => now - b.at < BUBBLE_MS).slice(-2);
          return (
            <div key={i} className={`bubbles${s.mine ? " mine" : ""}`} style={{ left: `${at.x}%`, top: `${at.y}%` }}>
              {list.map((b) => (
                <div key={b.id} className="bubble">
                  {b.text}
                </div>
              ))}
              {s.typing && (
                <div className="bubble typing" aria-label={`${s.name} is typing`}>
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <div className={`plate${s.status?.kind === "studying" ? " busy" : ""}`}>
                <b>{s.mine ? "You" : s.name}</b>
                {(s.status?.kind === "studying" || s.status?.kind === "break") && <StatusTag status={s.status} />}
              </div>
            </div>
          );
        })}
    </div>
  );
}
