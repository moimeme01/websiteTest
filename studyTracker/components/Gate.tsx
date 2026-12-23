"use client";
import { useEffect, useRef, useState } from "react";
import { renderGate, type GateScene } from "@/lib/gate";
import { planSwap, renderSwap, swapCaption } from "@/lib/gate-swap";
import { textScaleFor } from "@/lib/iso";

/**
 * A one-off animation on the gate:
 *  - "transition": a new week starts. Last week's plane is pushed back and
 *    taxis away, its ground services drive off, the camera turns to the new
 *    gate, and the services park in its waiting area (about 8 s).
 *  - "arrive": the first session of the week is saved. The plane taxis in
 *    and the services drive from the waiting area to it (about 6 s).
 *  - "swap": a bigger plane is finished. The old one leaves for the runway and
 *    takes off, the new one lands and takes its place (see lib/gate-swap.ts).
 */
export type GatePlay = { kind: "swap"; from: GateScene; to: GateScene; name: string } | { kind: "transition"; from: GateScene; to: GateScene } | { kind: "arrive"; to: GateScene };

const DEPART = 4.2;
const TURN = 0.9;
const PARK = 3.2;
const ARRIVE = 6;
const ROT = 0.55;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Scene at time `t` (seconds) of a play, or null when it is over. */
function frameOf(play: Exclude<GatePlay, { kind: "swap" }>, t: number): GateScene | null {
  if (play.kind === "arrive") {
    if (t >= ARRIVE) return null;
    return { ...play.to, anim: { kind: "arrive", u: t / ARRIVE } };
  }
  if (t < DEPART) return { ...play.from, anim: { kind: "depart", u: t / DEPART } };
  if (t < DEPART + TURN) return { ...play.from, anim: { kind: "depart", u: 1, rot: ROT * ease((t - DEPART) / TURN) } };
  const tp = t - DEPART - TURN;
  if (tp < PARK) {
    const turnIn = Math.min(1, tp / TURN);
    return { ...play.to, anim: { kind: "waiting", u: tp / PARK, rot: -ROT * (1 - ease(turnIn)) } };
  }
  return null;
}

/**
 * Close-up of one gate. The canvas is sized to its box (one canvas pixel per
 * CSS pixel, capped), so the pixel art stays sharp at any window width. With
 * `animate`, passengers walk and baggage trains drive (~8 fps); a `play`
 * runs at ~30 fps and calls `onPlayed` when it ends.
 */
export default function Gate({ scene, alt, animate = false, maxWidth, play, onPlayed, onCaption }: { scene: GateScene; alt: string; animate?: boolean; maxWidth?: number; play?: GatePlay | null; onPlayed?: () => void; onCaption?: (text: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const json = JSON.stringify(scene);
  const playJson = JSON.stringify(play ?? null);
  const done = useRef(onPlayed);
  done.current = onPlayed;
  const say = useRef(onCaption);
  say.current = onCaption;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(1100, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !width) return;
    const sc: GateScene = JSON.parse(json);
    const pl: GatePlay | null = JSON.parse(playJson);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (pl && reduce) {
      done.current?.();
      return;
    }
    if (!pl && (!animate || reduce)) {
      renderGate(canvas, sc, 0, width, textScaleFor());
      return;
    }
    let raf = 0;
    let last = 0;
    let finished = false;
    const t0 = performance.now();
    const film = pl?.kind === "swap" ? { plan: planSwap(pl.from, pl.to), name: pl.name } : null;
    let caption = "";
    const loop = (now: number) => {
      const t = (now - t0) / 1000;
      if (film && !finished) {
        if (now - last > 30) {
          last = now;
          const c = swapCaption(film.plan, t, film.name);
          if (c !== caption) say.current?.((caption = c));
          if (!renderSwap(canvas, film.plan, t, width, textScaleFor())) {
            finished = true;
            done.current?.();
          }
        }
        raf = requestAnimationFrame(loop);
        return;
      }
      const f = pl && pl.kind !== "swap" && !finished ? frameOf(pl, t) : null;
      if (pl && !finished && !f) {
        finished = true;
        done.current?.();
      }
      if (f) {
        if (now - last > 30) {
          last = now;
          renderGate(canvas, f, t, width, textScaleFor());
        }
      } else if (animate && now - last > 125) {
        last = now;
        renderGate(canvas, sc, t, width, textScaleFor());
      } else if (!animate && finished && last >= 0) {
        renderGate(canvas, sc, 0, width, textScaleFor());
        last = -1;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [json, playJson, animate, width]);

  return (
    <div className="island gate-canvas" ref={box} style={{ maxWidth }}>
      <canvas ref={ref} role="img" aria-label={alt} />
    </div>
  );
}
