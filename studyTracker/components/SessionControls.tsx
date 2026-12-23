"use client";
import { useTimer } from "./TimerProvider";
import { fmtClock } from "@/lib/time";

export function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 1.5v11l9.5-5.5z" fill="currentColor" />
    </svg>
  );
}

export default function SessionControls({ showFocus = true }: { showFocus?: boolean }) {
  const { timer, elapsed, busy, act, fly } = useTimer();
  if (timer.state === "idle" || timer.state === "stopped") {
    return (
      <button type="button" className="btn go" onClick={() => act("start")} disabled={busy || timer.state === "stopped"}>
        <PlayIcon /> Start session
      </button>
    );
  }
  const paused = timer.state === "paused";
  return (
    <div className="row wrap">
      <span className={`timer${paused ? " paused" : ""}`} role="timer" aria-label={paused ? "Session paused" : "Session running"}>
        <span className="live" />
        {fmtClock(elapsed)}
      </span>
      <button type="button" className="btn ghost" onClick={() => act(paused ? "resume" : "pause")} disabled={busy}>
        {paused ? "Resume" : "Pause"}
      </button>
      <button type="button" className="btn" onClick={() => act("stop")} disabled={busy}>
        Stop &amp; save
      </button>
      {showFocus && (
        <button type="button" className="icon-btn" onClick={() => fly("in", "/focus")} aria-label="Open the construction site (focus mode)" title="Focus mode">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="#1d1d1b" strokeWidth="2">
            <path d="M1 6V1h5M12 1h5v5M17 12v5h-5M6 17H1v-5" />
          </svg>
        </button>
      )}
    </div>
  );
}
