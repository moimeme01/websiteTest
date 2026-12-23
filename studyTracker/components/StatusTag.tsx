"use client";
import { useEffect, useRef, useState } from "react";
import type { Status } from "@/lib/social";
import { fmtAgo, fmtClock, fmtDuration } from "@/lib/time";

/** A friend's running timer, second by second (it stands still on a break). */
export function LiveTimer({ status }: { status: Status }) {
  // Counted from the moment the number arrived, so a wrong clock on this computer doesn't matter.
  const base = useRef({ ms: 0, at: 0 });
  const [now, setNow] = useState(0);
  const running = status.kind === "studying";
  useEffect(() => {
    base.current = { ms: status.ms ?? 0, at: Date.now() };
    setNow(Date.now());
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status, running]);
  const ms = now ? base.current.ms + (running ? Math.max(0, now - base.current.at) : 0) : (status.ms ?? 0);
  return <span className="clock">{fmtClock(ms)}</span>;
}

/**
 * What a friend is doing. While they study: their timer. Otherwise `today`
 * (on the map) shows the hours they studied today.
 */
export default function StatusTag({ status: s, today, short }: { status: Status; today?: number; short?: boolean }) {
  const active = s.kind === "studying" || s.kind === "break";
  return (
    <span className={`st ${s.kind}`}>
      {active ? (
        <>
          {s.kind === "studying" ? "Studying" : "On a break"}
          {!short && s.course ? ` ${s.kind === "break" ? "from " : ""}${s.course}` : ""} · <LiveTimer status={s} />
        </>
      ) : today !== undefined ? (
        `Today ${fmtDuration(today, { zero: "0h" })}`
      ) : s.kind === "online" ? (
        "Online"
      ) : s.seen ? (
        `Seen ${fmtAgo(new Date(s.seen))}`
      ) : (
        "Away"
      )}
    </span>
  );
}
