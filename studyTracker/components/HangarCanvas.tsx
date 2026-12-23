"use client";
import { useEffect, useRef } from "react";
import { renderHangar, type HangarScene } from "@/lib/hangar";
import { textScaleFor } from "@/lib/iso";

/** The animated hangar. Frozen while paused or when the system asks for less motion. */
export default function HangarCanvas({ scene, animate, alt }: { scene: HangarScene; animate: boolean; alt: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const clock = useRef({ t: 0, last: 0 });
  const json = JSON.stringify(scene);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const sc: HangarScene = JSON.parse(json);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reduce) {
      renderHangar(canvas, sc, clock.current.t, textScaleFor());
      return;
    }
    let raf = 0;
    let prev = performance.now();
    let acc = 1;
    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(0.25, (now - prev) / 1000));
      prev = now;
      clock.current.t += dt;
      acc += dt;
      if (acc >= 0.1) {
        // ~10 frames per second keeps the pixel-art feel and saves battery
        acc = 0;
        renderHangar(canvas, sc, clock.current.t, textScaleFor());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [json, animate]);

  return <canvas ref={ref} role="img" aria-label={alt} className="hangar-canvas" />;
}
