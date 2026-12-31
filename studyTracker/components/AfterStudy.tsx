"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Dialog from "./Dialog";
import { HomePicture, LoungePicture, resting } from "./LoungeCanvas";
import { keepZoneJob, nameList } from "./StartChoice";
import { useNight } from "./useNight";
import { useSocial } from "./SocialProvider";
import { useTimer } from "./TimerProvider";
import { BREAK_CHOICES, BREAK_DEFAULT, BREAK_MAX_MIN, WHERE_MS } from "@/config/lounge";
import { allowAlerts, alertState, type AlertState } from "@/lib/alerts";
import { api } from "@/lib/client";
import type { ZoneState } from "@/lib/friends-zone";
import { endOf, fmtLeft, hearRest } from "@/lib/rest";
import { fmtDuration, fmtTime } from "@/lib/time";

type Ask = { /** The session that was saved. */ ms: number | null; step: "where" | "time"; /** After a session: no answer until then, and the plane flies home. Null: I asked for a break myself. */ end: number | null };

/** The session is over: when my plane is at the friends' zone, ask where to go now. */
export async function askWhere(ms: number | null) {
  const z = await api<ZoneState>("/api/zone").catch(() => null);
  if (z?.members.some((m) => m.me && m.arrived)) window.dispatchEvent(new CustomEvent<Ask>("airport:where", { detail: { ms, step: "where", end: Date.now() + WHERE_MS } }));
}
/** The question about the break time alone. */
export const askBreak = () => window.dispatchEvent(new CustomEvent<Ask>("airport:where", { detail: { ms: null, step: "time", end: null } }));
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

/** What is left to answer. */
function Left({ end, over }: { end: number; over: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const act = useRef(over);
  act.current = over;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    const go = setTimeout(() => act.current(), Math.max(0, end - Date.now()));
    return () => {
      clearInterval(id);
      clearTimeout(go);
    };
  }, [end]);
  return (
    <span className="lbl">
      Without an answer your plane flies home in <b className="clock">{fmtLeft(end - now)}</b>.
    </span>
  );
}

/**
 * After a session on an island: the lounge or home, then the time of the break.
 * It has to be answered, so nobody stays at a gate without studying.
 */
export default function AfterStudy() {
  const { fly, timer, act } = useTimer();
  const { reload, where } = useSocial();
  const { night } = useNight();
  const path = usePathname();
  const router = useRouter();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [zone, setZone] = useState<ZoneState | null>(null);
  const [min, setMin] = useState(String(BREAK_DEFAULT));
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** Answered here, but the last news of the server may be older than that. */
  const answered = useRef(false);

  useEffect(() => {
    const open = (e: Event) => {
      answered.current = false;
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
  // The page was loaded again before the answer, or the session ended on another device.
  const until = where?.until ?? 0;
  useEffect(() => {
    if (!until) answered.current = false;
    else if (!answered.current && !ask && where) window.dispatchEvent(new CustomEvent<Ask>("airport:where", { detail: { ms: null, step: "where", end: endOf(where) } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until]);
  // Answered on another device, or the server sent my plane home.
  const had = useRef(0);
  useEffect(() => {
    if (had.current && !until) setAsk((a) => (a?.end ? null : a));
    had.current = until;
  }, [until]);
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
  const close = () => {
    answered.current = true;
    setAsk(null);
  };
  const must = ask.end !== null;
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
  const again = () =>
    run(async () => {
      if (path === "/zone") return act("start");
      keepZoneJob(null);
      router.push("/zone?start=1");
    });
  const lounge = () =>
    run(async () => {
      await api("/api/zone", "POST", { lounge: n });
      reload();
      if (path === "/zone") tellZone("look");
      else fly("in", "/zone");
    });

  const left = ask.end !== null && <Left end={ask.end} over={home} />;
  if (ask.step === "where")
    return (
      <Dialog label="Where to now?" className="where" onClose={() => {}}>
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
        <div className="between wrap">
          {left}
          <button type="button" className="btn ghost" disabled={busy} onClick={again}>
            Study again
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog label="How long is your break?" className="small" onClose={must ? () => {} : close}>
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
      {left}
      {error && <div className="error">{error}</div>}
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn ghost" onClick={() => (must ? setAsk({ ...ask, step: "where" }) : close())}>
          Back
        </button>
        <button type="button" className="btn go" disabled={!good || busy} onClick={lounge}>
          Go to the lounge
        </button>
      </div>
    </Dialog>
  );
}
