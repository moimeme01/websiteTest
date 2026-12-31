"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { canFloat, useFloatingVideo } from "@/components/floating-video";
import { api, isOffline } from "@/lib/client";
import type { JourneyPlan, Stop } from "@/lib/journey";
import type { WidgetScene } from "@/lib/runway-widget";

type Answer = { on: false } | { on: true; id: number; paused: boolean; ms: number; journey: JourneyPlan | null };
const EVERY_MS = 5000;

/** One big button that makes the timer float. Then the user goes back to the app. */
export default function SafariTimer() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  const [able, setAble] = useState(true);
  const live = useRef<{ ms: number; at: number; paused: boolean; from: string; stops: Stop[] }>({ ms: 0, at: 0, paused: true, from: "", stops: [] });

  useEffect(() => {
    setAble(canFloat());
    // After the #, so that it is in no log of a server.
    const key = new URLSearchParams(window.location.hash.slice(1)).get("k");
    let stopped = false;
    const look = async () => {
      try {
        const a = await api<Answer>("/api/widget", "POST", { key });
        if (stopped) return;
        if (a.on) {
          const plan = a.journey?.from ? a.journey : null;
          const stops = plan ? (await import("@/lib/journey")).stopsOf(plan, a.id) : [];
          live.current = { ms: a.ms, at: Date.now(), paused: a.paused, from: plan?.from ?? "", stops };
        }
        setError("");
        setAnswer(a);
      } catch (e) {
        // Without connection the timer goes on by itself.
        if (stopped || isOffline(e)) return;
        setAnswer(null);
        setError((e as Error).message);
        clearInterval(id);
      }
    };
    const id = setInterval(look, EVERY_MS);
    look();
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);

  const scene = useCallback((): WidgetScene => {
    const l = live.current;
    return { sec: Math.max(0, l.ms + (l.paused ? 0 : Date.now() - l.at)) / 1000, paused: l.paused, from: l.from, stops: l.stops };
  }, []);
  const on = !!answer?.on;
  const { video, open, float } = useFloatingVideo(on && able, scene);

  return (
    <main className="safari-timer">
      <h1>{on ? (open ? "Your timer is on top" : "Your timer is ready") : error ? "This page has ended" : answer ? "No session is running" : "One moment"}</h1>
      {on && able && <video ref={video} muted playsInline aria-label="Your timer" />}
      {on && able && !open && (
        <button type="button" className="btn go" onClick={() => float().then(() => setError(""), () => setError("Safari did not open the timer. Tap the button again."))}>
          Show widget
        </button>
      )}
      <p>
        {on
          ? able
            ? "Go back to Airport or open any other app. The timer stays on top. Keep this page open in Safari."
            : "This browser can't show a floating timer. Open this page in Safari."
          : error
            ? ""
            : answer
              ? "Start a session in Airport. The timer then shows here."
              : ""}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
