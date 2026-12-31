"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Dialog from "./Dialog";
import { HomePicture, LoungePicture, resting } from "./LoungeCanvas";
import { nameList } from "./StartChoice";
import { useNight } from "./useNight";
import { useSocial } from "./SocialProvider";
import { useTimer } from "./TimerProvider";
import { BREAK_CHOICES, BREAK_DEFAULT, BREAK_MAX_MIN } from "@/config/lounge";
import { allowAlerts, alertState, type AlertState } from "@/lib/alerts";
import { api } from "@/lib/client";
import type { ZoneState } from "@/lib/friends-zone";
import { hearRest } from "@/lib/rest";
import { fmtDuration, fmtTime } from "@/lib/time";

type Ask = { /** The session that was saved. */ ms: number | null; step: "where" | "time" };

/** The session is over: when my plane is at the friends' zone, ask where to go now. */
export async function askWhere(ms: number | null) {
  const z = await api<ZoneState>("/api/zone").catch(() => null);
  if (z?.members.some((m) => m.me && m.arrived)) window.dispatchEvent(new CustomEvent<Ask>("airport:where", { detail: { ms, step: "where" } }));
}
/** The question about the break time alone. */
export const askBreak = () => window.dispatchEvent(new CustomEvent<Ask>("airport:where", { detail: { ms: null, step: "time" } }));
/** To the page of the zone, when it is open: look again, or fly home. */
export const tellZone = (what: "look" | "home") => window.dispatchEvent(new CustomEvent("airport:zone", { detail: what }));

/** The alert at the end of the break: is it allowed on this device? */
function AlertLine() {
  const [state, setState] = useState<AlertState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    alertState().then(setState, () => setState("none"));
  }, []);
  if (!state) return null;
  return (
    <div className="break-alert">
      {state === "on" && <span>The alert also comes when the app is closed.</span>}
      {state === "ask" && (
        <>
          <span>Allow alerts to get it when the app is closed.</span>
          <button
            type="button"
            className="btn ghost sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              await allowAlerts().then(setState, (e) => setError((e as Error).message));
              setBusy(false);
            }}
          >
            Allow alerts
          </button>
        </>
      )}
      {state === "install" && (
        <span>
          On an iPad or iPhone, alerts need the app on the Home Screen. <Link href="/settings?tab=Session#alerts">See how</Link>
        </span>
      )}
      {(state === "none" || state === "https") && <span>Keep this page open to hear it.</span>}
      {state === "blocked" && (
        <span>
          Alerts are blocked in this browser. Keep this page open to hear it, or <Link href="/settings?tab=Session#alerts">see how to allow them</Link>.
        </span>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  );
}

/** After Stop & save at the friends' zone: the lounge or home, then the time of the break. */
export default function AfterStudy() {
  const { fly, timer } = useTimer();
  const { reload } = useSocial();
  const { night } = useNight();
  const path = usePathname();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [zone, setZone] = useState<ZoneState | null>(null);
  const [min, setMin] = useState(String(BREAK_DEFAULT));
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const open = (e: Event) => {
      setZone(null);
      setError("");
      setMin(String(BREAK_DEFAULT));
      setAsk((e as CustomEvent<Ask>).detail);
      api<ZoneState>("/api/zone").then((z) => {
        z.members.forEach((m) => hearRest(m.rest));
        setZone(z);
      }, () => {});
    };
    window.addEventListener("airport:where", open);
    return () => window.removeEventListener("airport:where", open);
  }, []);
  const step = ask?.step;
  useEffect(() => {
    if (step !== "time") return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, [step]);

  const running = timer.state === "running" || timer.state === "paused";
  if (!ask || running) return null;
  const there = resting(zone).filter((m) => !m.me).map((m) => m.name.split(" ")[0]);
  const me = zone?.members.find((m) => m.me);
  const n = Math.round(Number(min));
  const good = n >= 1 && n <= BREAK_MAX_MIN;
  const close = () => setAsk(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      close();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const home = () =>
    run(async () => {
      // Its page shows the flight.
      if (path === "/zone") return void tellZone("home");
      await api("/api/zone", "POST", { leave: true });
      reload();
    });
  const lounge = () =>
    run(async () => {
      await api("/api/zone", "POST", { lounge: n });
      reload();
      if (path === "/zone") tellZone("look");
      else fly("in", "/zone");
    });

  if (ask.step === "where")
    return (
      <Dialog label="Where to now?" className="where" onClose={close}>
        <h2>{ask.ms === null ? "Where to now?" : `Session saved: ${fmtDuration(ask.ms)}. Where to now?`}</h2>
        <div className="where-cards">
          <button type="button" disabled={busy} onClick={() => setAsk({ ...ask, step: "time" })}>
            {zone ? <LoungePicture state={zone} night={night} /> : <span className={`zone-picture${night ? " night" : ""}`} />}
            <span>
              <b>Lounge</b>
              Take a break{there.length ? ` with ${nameList(there)}` : ""}. Your plane waits for you.
            </span>
          </button>
          <button type="button" disabled={busy} onClick={home}>
            {me ? <HomePicture plane={me.plane} night={night} /> : <span className={`zone-picture${night ? " night" : ""}`} />}
            <span>
              <b>Home</b>
              Your plane flies back to your island.
            </span>
          </button>
        </div>
        {error && <div className="error">{error}</div>}
      </Dialog>
    );
  return (
    <Dialog label="How long is your break?" className="small" onClose={close}>
      <h2>How long is your break?</h2>
      <div className="pills" role="group" aria-label="Minutes">
        {BREAK_CHOICES.map((m) => (
          <button key={m} type="button" className={`pill big-pill${n === m ? " on" : ""}`} aria-pressed={n === m} onClick={() => setMin(String(m))}>
            {m} min
          </button>
        ))}
      </div>
      <label className="field">
        Or your own time, in minutes
        <input className="in" type="number" inputMode="numeric" min={1} max={BREAK_MAX_MIN} style={{ width: 120 }} value={min} onChange={(e) => setMin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && good && !busy && lounge()} />
      </label>
      <p style={{ margin: 0, lineHeight: 1.5 }}>{good ? `You get an alert when it is over, at ${fmtTime(new Date((now || Date.now()) + n * 60_000))}.` : `Choose 1 to ${BREAK_MAX_MIN} minutes.`}</p>
      <AlertLine />
      {error && <div className="error">{error}</div>}
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn ghost" onClick={() => (ask.ms === null ? close() : setAsk({ ...ask, step: "where" }))}>
          Back
        </button>
        <button type="button" className="btn go" disabled={!good || busy} onClick={lounge}>
          Go to the lounge
        </button>
      </div>
    </Dialog>
  );
}
