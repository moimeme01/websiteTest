"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useTimer } from "./TimerProvider";
import type { JourneyPlan, Reached, Stop } from "@/lib/journey";

type Journey = {
  /** Null: the journey is off. */
  plan: JourneyPlan | null;
  /** Every airport of this session, in order. */
  stops: Stop[];
  /** The last one reached. */
  reached: Reached | null;
};
const Ctx = createContext<Journey>({ plan: null, stops: [], reached: null });
export const useJourney = () => useContext(Ctx);

/** My journey during this session. The list of airports is only loaded when the journey is on. */
export default function JourneyProvider({ plan, children }: { plan: JourneyPlan | null; children: React.ReactNode }) {
  const { timer, elapsed } = useTimer();
  const [lib, setLib] = useState<typeof import("@/lib/journey") | null>(null);
  const on = !!plan;
  useEffect(() => {
    if (on) import("@/lib/journey").then(setLib, () => {});
  }, [on]);
  const active = timer.state === "running" || timer.state === "paused";
  const { from, every } = plan ?? { from: "", every: 0 };
  // Started without connection: the session has no number yet, so no airports either.
  const id = active ? timer.id : undefined;
  const stops = useMemo(() => (lib && from && id ? lib.stopsOf({ from, every }, id) : []), [lib, from, every, id]);
  const stop = lib && stops.length ? lib.lastStop(stops, elapsed) : null;
  const value = useMemo(() => ({ plan: from ? { from, every } : null, stops, reached: stop && { code: stop.airport.code, city: stop.airport.city } }), [from, every, stops, stop]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
