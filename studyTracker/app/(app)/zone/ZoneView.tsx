"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import WorldMap from "@/components/WorldMap";
import TowerRadio from "@/components/TowerRadio";
import ZoneCanvas, { type Speaks } from "@/components/ZoneCanvas";
import VoiceButton from "@/components/VoiceButton";
import { useVoice } from "@/components/VoiceProvider";
import { useJourney } from "@/components/JourneyProvider";
import { AirportSign } from "@/components/StatusTag";
import { ShowWidget } from "@/components/TimerWidget";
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
/** The same for voice messages. */
let heardUpTo = 0;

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
  const voice = useVoice();
  const { take: takeVoices, hold } = voice;
  const { reached } = useJourney();
  /** I am recording: how loud, the last seconds. */
  const [levels, setLevels] = useState<number[] | null>(null);
  const [heard, setHeard] = useState(heardUpTo);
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
    takeVoices(c.voices);
    setTalking((old) => (old.join() === c.talking.join() ? old : c.talking));
    if (c.messages.length) setChat((old) => (c.messages[c.messages.length - 1].id === old[old.length - 1]?.id ? old : [...old.filter((o) => !c.messages.some((m) => m.id === o.id)), ...c.messages].sort((a, b) => a.at - b.at || a.id - b.id).slice(-80)));
  }, [takeVoices]);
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
  const newestVoice = voice.list[voice.list.length - 1]?.id ?? 0;
  useEffect(() => {
    if (radio && newestVoice) setHeard((heardUpTo = newestVoice));
  }, [radio, newestVoice]);
  // The open radio shows the question about a voice message itself.
  useEffect(() => {
    hold(radio && !home);
    return () => hold(false);
  }, [hold, radio, home]);
  const mine = useMemo(() => myStatus && { ...myStatus, reached }, [myStatus, reached]);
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
  const unread = chat.filter((m) => !m.mine && m.id > read).length + voice.list.filter((v) => !v.mine && v.id > heard).length;
  const name = (m: { mine: boolean; name: string }) => (m.mine ? "You" : m.name.split(" ")[0]);
  const lines = [
    ...chat.map((m) => ({ id: m.id, name: name(m), color: colorOf(m.username, m.gate), text: m.text, at: m.at })),
    ...voice.list.map((v) => {
      const now = voice.playing?.id === v.id;
      return { id: `v${v.id}`, name: name(v), color: colorOf(v.username, v.gate), text: "", at: v.at, voice: { peaks: v.peaks, sec: Math.max(1, Math.round(v.ms / 1000)), playing: now, part: now ? voice.playing!.part : 0, toggle: () => voice.toggle(v) } };
    }),
  ].sort((a, b) => a.at - b.at);
  // A small wave over the plane of whoever speaks: 13 bars, so it stays narrower than the name.
  const heardNow = voice.list.find((v) => v.id === voice.playing?.id);
  const speaks: Speaks | null = levels
    ? { username: me.username, live: true, part: 1, peaks: levels.slice(-13).map((l) => Math.min(9, Math.round(l * 9))).join("").padStart(13, "0") }
    : heardNow
      ? { username: heardNow.username, part: voice.playing!.part, peaks: Array.from({ length: 13 }, (_, i) => heardNow.peaks[Math.floor(((i + 0.5) / 13) * heardNow.peaks.length)] ?? "0").join("") }
      : null;
  const studying = state.members.filter((m) => (m.me ? timer.state === "running" : m.arrived && m.status.kind === "studying")).length;
  return (
    <div className={`zone${night ? " night" : ""}`}>
      {known && <ZoneCanvas state={state} night={night} landed={landed} myStatus={mine} says={says} speaks={speaks} />}
      <header className="zone-top">
        <div>
          <h1>{night ? "Campfire" : "Friends' zone"}</h1>
          <span>
            {state.gates} {night ? "stands" : "gates"} · {studying === 1 ? "1 person" : `${studying} people`} studying
          </span>
        </div>
        <div className="zone-clock" role="timer" aria-label={paused ? "Session paused" : "Session time"}>
          {fmtClock(active ? elapsed : 0)}
          <AirportSign reached={reached} />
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
          <ShowWidget />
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
            lines={lines}
            ask={voice.question}
            mic={voice.send ? <VoiceButton onError={setChatError} onTalk={setLevels} /> : undefined}
            note={voice.send || voice.list.length > 0 ? "Voice messages are erased after 24 hours." : undefined}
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
