"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import WorldMap from "@/components/WorldMap";
import TowerRadio from "@/components/TowerRadio";
import ZoneCanvas from "@/components/ZoneCanvas";
import { StartButton } from "@/components/SessionControls";
import { useTimer } from "@/components/TimerProvider";
import { useSocial } from "@/components/SocialProvider";
import { useNight } from "@/components/useNight";
import { takeZoneJob } from "@/components/StartChoice";
import { api } from "@/lib/client";
import { ZONE } from "@/lib/zone";
import { cssAt } from "@/lib/people-colors";
import type { ZoneChat, ZoneMessage } from "@/lib/zone-chat";
import type { ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { WorldAirport } from "@/lib/social";
import { fmtClock } from "@/lib/time";

const EVERY_MS = 2500;
/** Planes are in the air: look more often. */
const SOON_MS = 1500;

/** What somebody said stays over their plane this long. */
const BUBBLE_MS = 25_000;

/** The newest message seen on the radio, kept while you look at the dashboard. */
let readUpTo = 0;

/** Under the scene: who is here, and how you know them. */
function Who({ m, onAsk }: { m: ZoneMember; onAsk: (m: ZoneMember) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <li style={{ borderLeft: `10px solid ${cssAt(m.gate)}` }}>
      <span>
        <b>{m.me ? "You" : m.name}</b>
        <span className="lbl">{m.air ? (m.air === "waiting" ? `In the sky, number ${m.line} to land` : m.air === "landing" ? "Landing now" : "On the way") : m.me ? "Your plane" : m.demo ? "Example friend" : m.friend ? "Your friend" : m.via ? `Friend of ${m.via.split(" ")[0]}` : "Friend of a friend"}</span>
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
  const { timer, elapsed, busy, act, myStatus, fly } = useTimer();
  const { reload: reloadSocial } = useSocial();
  const { night, known } = useNight();
  const [state, setState] = useState(first);
  const [home, setHome] = useState(false);
  const [error, setError] = useState("");
  const [chat, setChat] = useState<ZoneMessage[]>([]);
  const [talking, setTalking] = useState<string[]>([]);
  const [radio, setRadio] = useState(true);
  /** The newest message seen while the radio was open. */
  const [read, setRead] = useState(readUpTo);
  const [chatError, setChatError] = useState("");
  const gone = useRef(false);
  const active = timer.state === "running" || timer.state === "paused";
  const paused = timer.state === "paused";

  // A small screen has no room for both: the radio waits in its button.
  useEffect(() => {
    if (window.innerWidth < 900 || window.innerHeight < 620) setRadio(false);
  }, []);

  const take = useCallback((c: ZoneChat) => {
    setTalking((old) => (old.join() === c.talking.join() ? old : c.talking));
    if (c.messages.length) setChat((old) => (c.messages[c.messages.length - 1].id === old[old.length - 1]?.id ? old : [...old.filter((o) => !c.messages.some((m) => m.id === o.id)), ...c.messages].sort((a, b) => a.at - b.at || a.id - b.id).slice(-80)));
  }, []);
  const call = useCallback(
    async (body: Record<string, boolean>) => {
      try {
        const s = await api<ZoneState & { chat: ZoneChat }>("/api/zone", "POST", body);
        if (gone.current) return;
        setError("");
        take(s.chat);
        if (s.joined) setState(s);
        else router.replace("/world");
      } catch (e) {
        if (!gone.current) setError((e as Error).message);
      }
    },
    [router, take],
  );
  const say = async (text: string) => {
    try {
      take((await api<{ chat: ZoneChat }>("/api/zone", "POST", { stay: true, text })).chat);
      setChatError("");
      return true;
    } catch (e) {
      setChatError((e as Error).message);
      return false;
    }
  };
  const newest = chat[chat.length - 1]?.id ?? 0;
  useEffect(() => {
    if (radio && newest) setRead((readUpTo = newest));
  }, [radio, newest]);
  /** The last thing each person said, for the bubble over their plane. (Every answer of the server draws this page again.) */
  const says = useMemo(() => {
    const now = Date.now();
    return new Map(chat.filter((m) => now - m.at < BUBBLE_MS).map((m) => [m.username, { id: m.id, text: m.text }]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, state]);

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
  const soonLand = state.members.some((m) => m.air);
  useEffect(() => {
    if (home) return;
    const beat = () => call({ stay: true });
    const soon = setTimeout(beat, 300);
    const id = setInterval(beat, soonLand ? SOON_MS : EVERY_MS);
    return () => {
      clearTimeout(soon);
      clearInterval(id);
    };
  }, [call, home, timer.state, timer.id, timer.job, soonLand]);

  /** To the dashboard and the other pages, as in focus mode. My plane stays here and the session goes on. */
  const toDashboard = useCallback(() => {
    reloadSocial(); // the button that leads back here must know where my plane is
    fly("out", "/");
  }, [fly, reloadSocial]);
  useEffect(() => {
    if (home) return;
    const onKey = (e: KeyboardEvent) => {
      // Not while you write on the radio, and a window that is open comes first.
      if (e.key !== "Escape" || (e.target as HTMLElement).closest?.("input, textarea") || document.querySelector(".overlay, .zone .pass")) return;
      toDashboard();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [home, toDashboard]);

  const flyHome = async () => {
    gone.current = true;
    try {
      await api("/api/zone", "POST", { leave: true });
      setHome(true);
      reloadSocial();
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

  const colorOf = (username: string, gate: number) => cssAt(state.members.find((m) => m.username === username)?.gate ?? gate);
  const talker = state.members.find((m) => talking.includes(m.username));
  const unread = chat.filter((m) => !m.mine && m.id > read).length;
  const studying = state.members.filter((m) => (m.me ? timer.state === "running" : m.arrived && m.status.kind === "studying")).length;
  return (
    <div className={`zone${night ? " night" : ""}`}>
      {known && <ZoneCanvas state={state} night={night} landed={landed} myStatus={myStatus} says={says} />}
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
          <button type="button" className="btn ghost sm" onClick={toDashboard}>
            Dashboard <span className="lbl">Esc</span>
          </button>
        </div>
      </header>
      {error && (
        <p className="zone-error" role="alert">
          {error}
        </p>
      )}
      <div className="zone-radio">
        {radio ? (
          <TowerRadio
            label="Chat of the friends' zone"
            channel="118.4 MHz"
            lines={chat.map((m) => ({ id: m.id, name: m.mine ? "You" : m.name.split(" ")[0], color: colorOf(m.username, m.gate), text: m.text, at: m.at }))}
            talking={talker ? { name: talker.name.split(" ")[0], color: cssAt(talker.gate) } : null}
            empty="Everybody at the zone hears you here. Say hello!"
            error={chatError}
            placeholder="Your message"
            send={say}
            onClose={() => setRadio(false)}
          />
        ) : (
          <button type="button" className="btn ghost" onClick={() => setRadio(true)}>
            Tower radio{unread > 0 && <span className="radio-new">{unread}</span>}
          </button>
        )}
      </div>
      <ul className="zone-who" aria-label="People at the zone">
        {state.members.map((m) => (
          <Who key={m.username} m={m} onAsk={ask} />
        ))}
      </ul>
    </div>
  );
}
