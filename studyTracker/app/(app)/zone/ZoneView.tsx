"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import WorldMap from "@/components/WorldMap";
import ZoneCanvas from "@/components/ZoneCanvas";
import { StartButton } from "@/components/SessionControls";
import { useTimer } from "@/components/TimerProvider";
import { useNight } from "@/components/useNight";
import { takeZoneJob } from "@/components/StartChoice";
import { api } from "@/lib/client";
import { ZONE } from "@/lib/zone";
import type { ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { WorldAirport } from "@/lib/social";
import { fmtClock } from "@/lib/time";

const EVERY_MS = 4000;

/** Under the scene: who is here, and how you know them. */
function Who({ m, onAsk }: { m: ZoneMember; onAsk: (m: ZoneMember) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <li>
      <span>
        <b>{m.me ? "You" : m.name}</b>
        <span className="lbl">{m.me ? "Your plane" : m.demo ? "Example friend" : m.friend ? "Your friend" : m.via ? `Friend of ${m.via.split(" ")[0]}` : "Friend of a friend"}</span>
      </span>
      {!m.me && !m.friend && (
        <button
          type="button"
          className="btn sm"
          disabled={m.asked || busy}
          onClick={async () => {
            setBusy(true);
            await onAsk(m);
            setBusy(false);
          }}
        >
          {m.asked ? "Request sent" : "Add friend"}
        </button>
      )}
    </li>
  );
}

export default function ZoneView({ me, first, landed, start }: { me: WorldAirport; first: ZoneState; landed: boolean; /** Start the session chosen before take-off. */ start: boolean }) {
  const router = useRouter();
  const { timer, elapsed, busy, act, myStatus } = useTimer();
  const { night, known } = useNight();
  const [state, setState] = useState(first);
  const [home, setHome] = useState(false);
  const [error, setError] = useState("");
  const gone = useRef(false);
  const active = timer.state === "running" || timer.state === "paused";
  const paused = timer.state === "paused";

  const call = useCallback(
    async (body: Record<string, boolean>) => {
      try {
        const s = await api<ZoneState>("/api/zone", "POST", body);
        if (gone.current) return;
        setError("");
        if (s.joined) setState(s);
        else router.replace("/world");
      } catch (e) {
        if (!gone.current) setError((e as Error).message);
      }
    },
    [router],
  );

  // Landed: my plane is at its gate from now on, and the session chosen at the start begins.
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    // A reload must not land again.
    window.history.replaceState(null, "", window.location.pathname);
    (async () => {
      if (landed) await call({ parked: true });
      if (start) await act("start", 0, takeZoneJob());
    })();
  }, [landed, start, act, call]);

  // Still here. Also at once when the timer starts or stops, so the others see it.
  useEffect(() => {
    if (home) return;
    const beat = () => call({ stay: true });
    const soon = setTimeout(beat, 300);
    const id = setInterval(beat, EVERY_MS);
    return () => {
      clearTimeout(soon);
      clearInterval(id);
    };
  }, [call, home, timer.state, timer.id, timer.job]);

  const flyHome = async () => {
    gone.current = true;
    try {
      await api("/api/zone", "POST", { leave: true });
      setHome(true);
    } catch (e) {
      gone.current = false;
      setError((e as Error).message);
    }
  };
  const ask = async (m: ZoneMember) => {
    try {
      await api("/api/friends", "POST", { username: m.username });
      await call({ stay: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (home)
    return (
      <div className="zone">
        <WorldMap full airports={[me]} plane={me.plane} zone={state} flight={{ from: ZONE, to: me.username }} onArrived={() => router.push("/world")} />
      </div>
    );

  const studying = state.members.filter((m) => (m.me ? timer.state === "running" : m.status.kind === "studying")).length;
  return (
    <div className={`zone${night ? " night" : ""}`}>
      {known && <ZoneCanvas state={state} night={night} landed={landed} myStatus={myStatus} />}
      <header className="zone-top">
        <div>
          <h1>{night ? "Campfire" : "Friends' zone"}</h1>
          <span>
            {state.gates} {night ? "stands" : "gates"} · {studying === 1 ? "1 person" : `${studying} people`} studying
          </span>
        </div>
        <div className="zone-clock" role="timer" aria-label={paused ? "Session paused" : "Session time"}>
          {fmtClock(active ? elapsed : 0)}
        </div>
        <div className="row wrap zone-actions">
          <button type="button" className="btn ghost" onClick={flyHome}>
            Fly home
          </button>
          {active ? (
            <>
              <button type="button" className="btn ghost" onClick={() => act(paused ? "resume" : "pause")} disabled={busy}>
                {paused ? "Resume" : "Pause"}
              </button>
              <button type="button" className="btn go" onClick={() => act("stop")} disabled={busy}>
                Stop &amp; save
              </button>
            </>
          ) : (
            <StartButton here />
          )}
        </div>
      </header>
      {error && (
        <p className="zone-error" role="alert">
          {error}
        </p>
      )}
      <ul className="zone-who" aria-label="People at the zone">
        {state.members.map((m) => (
          <Who key={m.username} m={m} onAsk={ask} />
        ))}
      </ul>
    </div>
  );
}
