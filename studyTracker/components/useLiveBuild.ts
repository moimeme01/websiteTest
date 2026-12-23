"use client";
import { useMemo } from "react";
import { useTimer } from "./TimerProvider";
import { buildProgress, type BuildClass } from "@/lib/build";

/**
 * This week's hours including the session that is running right now, and the
 * plane's build progress from them. Updates every second while the timer runs.
 * `saved` is the same without the running session: what stands at the gate.
 */
export function useLiveBuild(baseMs: number, classes: BuildClass[], weekKey: string, weekStartIso: string, war = false) {
  const { timer, elapsed } = useTimer();
  const live = (timer.state === "running" || timer.state === "paused") && (!timer.start_at || new Date(timer.start_at) >= new Date(weekStartIso));
  const totalMs = baseMs + (live ? elapsed : 0);
  // Recompute about every 10 s of study: enough for the crane, cheap for React.
  const bucket = Math.floor(totalMs / 10_000);
  const progress = useMemo(() => buildProgress(bucket * 10_000, classes, weekKey, war), [bucket, classes, weekKey, war]);
  const saved = useMemo(() => buildProgress(baseMs, classes, weekKey, war), [baseMs, classes, weekKey, war]);
  return { totalMs, progress, saved, live };
}
