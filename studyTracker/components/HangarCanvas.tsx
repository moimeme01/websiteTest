"use client";
import { useEffect, useRef } from "react";
import { renderHangar, type HangarScene } from "@/lib/hangar";
import { textScaleFor } from "@/lib/iso";
import { RISE_S, riseEase, type RoofPanel } from "@/lib/roof-panel";

/**
 * The animated hangar. Frozen while paused or when the system asks for less motion.
 * The sign on the roof (`scene.panel`) rises when there is something to show. For another
 * course it goes down first and comes back with the new text. `settled`: it is up from the
 * start (the session was already running when the page opened).
 */
export default function HangarCanvas({ scene, animate, alt, settled = false }: { scene: HangarScene; animate: boolean; alt: string; settled?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const clock = useRef({ t: 0 });
  /** The text on the sign now, and how far it is up (0–1). */
  const sign = useRef<{ panel: RoofPanel | null; up: number } | null>(null);
  const json = JSON.stringify(scene);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const sc: HangarScene = JSON.parse(json);
    const target = sc.panel ?? null;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || (settled && !sign.current?.panel)) sign.current = { panel: target, up: target ? 1 : 0 };
    const sg = (sign.current ??= { panel: null, up: 0 });
    const same = () => JSON.stringify(sg.panel) === JSON.stringify(target);
    const still = () => same() && (!target || sg.up >= 1);
    const move = (dt: number) => {
      if (!same()) {
        sg.up = sg.panel ? Math.max(0, sg.up - (dt / RISE_S) * 1.6) : 0;
        if (sg.up === 0) sg.panel = target;
      } else if (target) sg.up = Math.min(1, sg.up + dt / RISE_S);
    };
    const draw = () => renderHangar(canvas, { ...sc, panel: sg.panel && { ...sg.panel, rise: riseEase(sg.up) } }, clock.current.t, textScaleFor());
    if (reduce || (!animate && still())) return draw();
    let raf = 0;
    let prev = performance.now();
    let acc = 1;
    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(0.25, (now - prev) / 1000));
      prev = now;
      if (animate) clock.current.t += dt;
      const moving = !still();
      // The sign waits until the clouds of the flight to the hangar are gone.
      if (moving && !document.documentElement.dataset.fly) move(dt);
      acc += dt;
      // ~10 frames per second keeps the pixel-art feel and saves battery (30 while the sign moves)
      if (acc >= (moving ? 0.033 : 0.1)) {
        acc = 0;
        draw();
      }
      if (animate || moving) raf = requestAnimationFrame(loop);
      else draw();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [json, animate, settled]);

  return <canvas ref={ref} role="img" aria-label={alt} className="hangar-canvas" />;
}
