"use client";
import { useEffect, useRef } from "react";
import { DESK_H, DESK_W, renderDesk } from "@/lib/desk";
import { textScaleFor } from "@/lib/iso";
import { fmtTime } from "@/lib/time";

/** The animated information desk. `sentAt` (performance.now()): a message leaves as a paper plane. */
export default function DeskCanvas({ sentAt }: { sentAt: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sent = useRef(sentAt);
  sent.current = sentAt;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    const draw = (now: number) => {
      const d = new Date();
      renderDesk(canvas, { hour: d.getHours() + d.getMinutes() / 60, clock: fmtTime(d), sent: reduce || sent.current === null ? null : (now - sent.current) / 1000 }, reduce ? 9.6 : 9.6 + (now - t0) / 1000, textScaleFor());
    };
    draw(t0);
    if (reduce) {
      const id = setInterval(() => draw(performance.now()), 60_000);
      return () => clearInterval(id);
    }
    let raf = 0;
    let last = t0;
    const loop = (now: number) => {
      // About 10 pictures per second like the hangar, and 25 while the paper plane flies.
      const flying = sent.current !== null && now - sent.current < 3300;
      if (now - last >= (flying ? 40 : 100)) {
        last = now;
        draw(now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={DESK_W} height={DESK_H} role="img" aria-label="The information desk of the airport, with two agents, travellers in the queue and planes behind the windows" />;
}
