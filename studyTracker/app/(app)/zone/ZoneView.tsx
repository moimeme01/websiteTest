"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import WorldMap from "@/components/WorldMap";
import TowerRadio from "@/components/TowerRadio";
import ZoneCanvas, { type Speaks } from "@/components/ZoneCanvas";
import LoungeCanvas, { resting } from "@/components/LoungeCanvas";
import { askBreak } from "@/components/AfterStudy";
import Padlock from "@/components/Padlock";
import WalkieTalkie from "@/components/WalkieTalkie";
import InviteFriends from "@/components/InviteFriends";
import IslandPeople from "@/components/IslandPeople";
import Logbook from "@/components/Logbook";
import BookButton from "@/components/BookButton";
import BoardingPass from "@/components/BoardingPass";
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
import { islandKey } from "@/lib/zone";
import { cssAt } from "@/lib/people-colors";
import type { ZoneChat, ZoneMessage } from "@/lib/zone-chat";
import type { ZoneMember, ZoneState } from "@/lib/friends-zone";
import type { WorldAirport } from "@/lib/social";
import { BREAK_MORE } from "@/config/lounge";
import { endOf, fmtLeft, hearRest } from "@/lib/rest";
import { fmtClock, fmtShortDate, parseDay } from "@/lib/time";

const EVERY_MS = 2500;
/** Planes are in the air: look more often. */
const SOON_MS = 1500;

/** What somebody said stays over their plane this long. */
const BUBBLE_MS = 25_000;

/** The newest message seen on the radio, kept while you look at the dashboard. */
let readUpTo = 0;
/** The same for voice messages. */
let heardUpTo = 0;
/** Both, for the next visit in this browser: what was read does not count as new again. */
const SEEN = "airport.radio.";
const keepSeen = (user: string) => {
  try {
    localStorage.setItem(SEEN + user, JSON.stringify([readUpTo, heardUpTo]));
  } catch {
    /* private mode: at worst it counts them again */
  }
};

/** The countdown of my break, over the lounge. */
function Countdown({ end }: { end: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      {fmtLeft(end - now)}
      <small>{end > now ? "before departure" : "now boarding"}</small>
    </>
  );
}

/** In the lounge: what everybody does. */
const doing = (m: ZoneMember) => (m.rest ? (endOf(m.rest) > Date.now() ? `Break, ${m.rest.min} ${m.rest.min === 1 ? "minute" : "minutes"}` : "Now boarding") : m.status.kind === "studying" ? `Studying at gate ${m.gate + 1}` : `At gate ${m.gate + 1}`);

/** Under the scene: who is here, and how you know them. */
function Who({ m, lounge, onAsk }: { m: ZoneMember; lounge: boolean; onAsk: (m: ZoneMember) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <li style={{ borderLeft: `10px solid ${cssAt(m.gate)}` }}>
      <span>
        <b>{m.me ? "You" : m.name}</b>
        <span className="lbl">{m.air ? (m.air === "waiting" ? `In the sky, number ${m.line} to land` : m.air === "landing" ? "Landing now" : "On the way") : lounge ? doing(m) : m.me ? "Your plane" : m.demo ? "Example friend" : m.friend ? "Your friend" : m.via ? `Friend of ${m.via.split(" ")[0]}` : "Friend of a friend"}</span>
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
  // The first answer of the server, before anything of it is drawn.
  useState(() => first.members.forEach((m) => hearRest(m.rest)));
  /** On a break, but looking at the planes. */
  const [outside, setOutside] = useState(false);
  const [home, setHome] = useState(false);
  const [error, setError] = useState("");
  /** The boarding pass over my plane. */
  const [pass, setPass] = useState(false);
  const [inviting, setInviting] = useState(false);
  /** The recap of the last day in the lounge, over its radio. */
  const [before, setBefore] = useState<ZoneChat["before"]>(null);
  /** The logbook is open, or has a page I have not read. */
  const [book, setBook] = useState(false);
  const [fresh, setFresh] = useState(false);
  /** The start of today, by the server: a new page is written then. */
  const [today, setToday] = useState(0);
  const [chat, setChat] = useState<ZoneMessage[]>([]);
  const [talking, setTalking] = useState<string[]>([]);
  /** Open. It starts as the small walkie-talkie. */
  const [radio, setRadio] = useState(false);
  const [wide, setWide] = useState(false);
  /** The newest message seen while the radio was open. */
  const [read, setRead] = useState(readUpTo);
  const [chatError, setChatError] = useState("");
  const gone = useRef(false);
  const active = timer.state === "running" || timer.state === "paused";
  const paused = timer.state === "paused";
  const rest = active ? null : (state.members.find((m) => m.me)?.rest ?? null);
  const lounge = !!rest && !outside;
  const onBreak = useRef(false);
  onBreak.current = !!rest;

  useEffect(() => {
    if (!active) setPass(false);
    setOutside(false);
  }, [active]);

  useEffect(() => {
    const look = () => setWide(window.innerWidth >= 1100);
    look();
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, []);

  /** Whose radio the chat is: of the lounge or of the gates. */
  const room = useRef<boolean | null>(null);
  const take = useCallback((c: ZoneChat) => {
    takeVoices(c.voices);
    // The lounge and the gates each have their own radio: start again with an empty screen.
    if (room.current !== c.lounge) {
      room.current = c.lounge;
      setChat([]);
    }
    setBefore((old) => (JSON.stringify(old) === JSON.stringify(c.before) ? old : c.before));
    setToday(c.from);
    setTalking((old) => (old.join() === c.talking.join() ? old : c.talking));
    // Midnight: a new day, an empty radio.
    setChat((old) => (old.length && old[0].at < c.from ? old.filter((m) => m.at >= c.from) : old));
    if (c.messages.length) setChat((old) => (c.messages[c.messages.length - 1].id === old[old.length - 1]?.id ? old : [...old.filter((o) => !c.messages.some((m) => m.id === o.id)), ...c.messages].sort((a, b) => a.at - b.at || a.id - b.id).slice(-200)));
  }, [takeVoices]);
  const call = useCallback(
    async (body: Record<string, boolean | number | null>) => {
      try {
        const s = await api<ZoneState & { chat: ZoneChat }>("/api/zone", "POST", body);
        if (gone.current) return;
        setError("");
        take(s.chat);
        s.members.forEach((m) => hearRest(m.rest));
        if (s.joined) setState(s);
        else if (onBreak.current) {
          // The break ended without an answer: my plane flies home.
          gone.current = true;
          setHome(true);
          reloadSocial();
        } else router.replace("/world");
      } catch (e) {
        if (!gone.current) setError((e as Error).message);
      }
    },
    [router, take, reloadSocial],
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
  /** Of the friends' zone (0) or of an island that stays. An island without a name disappears: it has no logbook. */
  const logbook = !state.island ? 0 : state.name ? state.island : null;
  useEffect(() => {
    if (logbook === null || !today) return;
    api<{ unread: boolean }>(`/api/diary?new=1&place=${logbook}`).then((r) => setFresh(r.unread), () => {});
  }, [logbook, today]);
  const newest = chat[chat.length - 1]?.id ?? 0;
  useEffect(() => {
    if (!radio || !newest) return;
    setRead((readUpTo = Math.max(readUpTo, newest)));
    keepSeen(me.username);
  }, [radio, newest, me.username]);
  useEffect(() => {
    try {
      const [r, h] = JSON.parse(localStorage.getItem(SEEN + me.username) ?? "[0,0]").map(Number);
      setRead((readUpTo = Math.max(readUpTo, r || 0)));
      setHeard((heardUpTo = Math.max(heardUpTo, h || 0)));
    } catch {
      /* private mode */
    }
  }, [me.username]);
  const newestVoice = voice.list[voice.list.length - 1]?.id ?? 0;
  useEffect(() => {
    if (!radio || !newestVoice) return;
    setHeard((heardUpTo = Math.max(heardUpTo, newestVoice)));
    keepSeen(me.username);
  }, [radio, newestVoice, me.username]);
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
      if (landed) await call({ parked: true, island: first.island });
      if (start) await act("start", 0, takeZoneJob());
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  // Asked in a window over this page (AfterStudy, BreakAlert).
  const homeNow = useRef(flyHome);
  homeNow.current = flyHome;
  useEffect(() => {
    const hear = (e: Event) => {
      if ((e as CustomEvent).detail === "home") return void homeNow.current();
      setOutside(false);
      call({ stay: true });
    };
    window.addEventListener("airport:zone", hear);
    return () => window.removeEventListener("airport:zone", hear);
  }, [call]);
  const longer = async () => {
    await call({ longer: BREAK_MORE });
    reloadSocial();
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
        <WorldMap full airports={[me]} plane={me.plane} zones={[state]} flight={{ from: islandKey(state.island), to: me.username }} onArrived={() => router.push(active ? "/focus" : "/world")} />
        {active && (
          <div className="zone-clock flight-clock" role="timer" aria-label="Session time">
            {fmtClock(elapsed)}
          </div>
        )}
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
  const edit = active
    ? {
        open: pass,
        toggle: () => setPass(!pass),
        pass: (
          <BoardingPass
            start={timer.job ?? null}
            submit={timer.job ? "Change" : "Show"}
            onClose={() => setPass(false)}
            onSubmit={(j) => {
              setPass(false);
              act("job", 0, j);
            }}
          />
        ),
      }
    : undefined;
  const place = state.name ?? "the friends' zone";
  const studying = state.members.filter((m) => (m.me ? timer.state === "running" : m.arrived && m.status.kind === "studying")).length;
  return (
    <div className={`zone${night ? " night" : ""}`}>
      {known && lounge && <LoungeCanvas state={state} night={night} side={radio && wide ? 370 : 0} says={says} speaks={speaks} />}
      {known && !lounge && <ZoneCanvas state={state} night={night} landed={landed && !rest} myStatus={mine} says={says} speaks={speaks} edit={edit} />}
      <header className="zone-top">
        <div>
          <h1>{lounge ? "Lounge" : state.island ? <><Padlock />{state.name ?? "Private island"}</> : night ? "Campfire" : "Friends' zone"}</h1>
          <span>
            {lounge ? `${resting(state).length === 1 ? "1 person" : `${resting(state).length} people`} on a break · ${studying} studying` : `${state.gates} ${night ? "stands" : "gates"} · ${studying === 1 ? "1 person" : `${studying} people`} studying`}
          </span>
        </div>
        <div className="zone-clock" role="timer" aria-label={rest ? "Rest of your break" : paused ? "Session paused" : "Session time"}>
          {rest ? <Countdown end={endOf(rest)} /> : fmtClock(active ? elapsed : 0)}
          <AirportSign reached={reached} />
        </div>
        <div className="row wrap zone-actions">
          <button type="button" className="btn ghost" onClick={flyHome} title={active ? "Back to the hangar. The timer keeps running." : undefined}>
            {active ? "Fly to hangar" : "Fly home"}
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
            <>
              <button type="button" className="btn ghost" onClick={rest ? longer : askBreak}>
                {rest ? `+ ${BREAK_MORE} min` : "Lounge"}
              </button>
              <StartButton here />
            </>
          )}
          {rest && (
            <button type="button" className="btn ghost sm" onClick={() => setOutside(!outside)}>
              {outside ? "Back to the lounge" : "See the island"}
            </button>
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
        {logbook !== null && !lounge && <BookButton fresh={fresh} name={place} onOpen={() => setBook(true)} />}
        {radio ? (
          <TowerRadio
            key={rest ? "lounge" : "gates"}
            title={rest ? "Lounge radio" : undefined}
            label={rest ? "Chat of the lounge" : state.island ? "Chat of the private island" : "Chat of the friends' zone"}
            channel={rest ? "121.7 MHz" : "118.4 MHz"}
            lines={lines}
            ask={voice.question}
            mic={voice.send ? <VoiceButton onError={setChatError} onTalk={setLevels} /> : undefined}
            note={[rest ? "Only people in the lounge hear you." : resting(state).length ? "People in the lounge do not hear you." : "", rest ? "Erased at midnight. A short recap stays on this radio." : logbook === null ? "Erased at midnight." : "Erased at midnight. The logbook keeps a recap."].filter(Boolean).join(" ") || undefined}
            before={rest && before ? <><b>{fmtShortDate(parseDay(before.day))}</b> {before.text}</> : undefined}
            talking={talker ? { name: talker.name.split(" ")[0], color: cssAt(talker.gate) } : null}
            empty={rest ? "This radio stays in the lounge. Say hello!" : "Everybody at the gates hears you here. Say hello!"}
            error={chatError}
            placeholder="Write a message"
            send={say}
            onClose={() => setRadio(false)}
          />
        ) : (
          <WalkieTalkie unread={unread} onOpen={() => setRadio(true)} />
        )}
      </div>
      <ul className="zone-who" aria-label="People at the zone">
        {state.members.map((m) => (
          <Who key={m.username} m={m} lounge={lounge} onAsk={ask} />
        ))}
        <li className="zone-invite">
          <button type="button" onClick={() => setInviting(true)}>
            {!state.name ? "+ Invite friends" : state.mine ? "+ Invite and manage" : "People of this island"}
          </button>
        </li>
      </ul>
      {book && logbook !== null && <Logbook key={logbook} place={logbook} name={place} onRead={() => setFresh(false)} onClose={() => setBook(false)} />}
      {inviting && state.name && <IslandPeople id={state.island!} onChange={() => call({ stay: true })} onGone={() => setInviting(false)} onClose={() => setInviting(false)} />}
      {inviting && !state.name && <InviteFriends night={night} secret={!!state.island} onClose={() => setInviting(false)} />}
    </div>
  );
}
