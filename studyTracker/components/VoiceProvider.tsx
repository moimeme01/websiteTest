"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSocial } from "./SocialProvider";
import { BASE_PATH } from "@/config/base-path";
import { VOICE_START, VOICE_VOLUME } from "@/config/voice";
import { api } from "@/lib/client";
import { cssAt } from "@/lib/people-colors";
import { playEnd } from "@/lib/radio-voice";
import type { VoiceMessage } from "@/lib/voice";

type Playing = { id: number; username: string; /** 0–1. */ part: number };
type Voice = {
  /** I may send (Settings). */
  send: boolean;
  /** Messages of the last day, the oldest first. */
  list: VoiceMessage[];
  /** The page of the zone asks more often than the others: it hands over what it got. */
  take: (list: VoiceMessage[]) => void;
  playing: Playing | null;
  /** Play this message now, or stop it. */
  toggle: (v: VoiceMessage) => void;
  /** Silent while I talk myself. */
  hush: (on: boolean) => void;
  /** The question about a message that did not play, or null. */
  question: React.ReactNode;
  /** The radio is open and shows the question itself. */
  hold: (on: boolean) => void;
};
const Ctx = createContext<Voice | null>(null);
export function useVoice() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useVoice must be used inside VoiceProvider");
  return v;
}

/** Older than this, a message no longer plays by itself. It waits in the radio. */
const FRESH_MS = 10 * 60_000;
const K_DONE = "airport.voice.done.";

/**
 * Voice messages on every page, while my plane is on an island. At the gates of
 * the friends' zone they wait silently in the radio until I press play. On a
 * private island and in the lounge, with "play" on in Settings, they play one
 * after the other: the start sound, the message, the end sound. With "play" off
 * a silent question asks if I want to hear it.
 */
export default function VoiceProvider({ user, send, hear, children }: { user: string; send: boolean; hear: boolean; children: React.ReactNode }) {
  const social = useSocial();
  const router = useRouter();
  const [list, setList] = useState<VoiceMessage[]>([]);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [asking, setAsking] = useState<{ v: VoiceMessage; /** The browser wants a click before any sound. */ blocked: boolean } | null>(null);
  const [error, setError] = useState("");
  const [held, hold] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const start = useRef<Promise<AudioBuffer | null> | null>(null);
  const queue = useRef<VoiceMessage[]>([]);
  const stop = useRef<(() => void) | null>(null);
  /** The message that plays. */
  const now = useRef<number | null>(null);
  const quiet = useRef(false);
  /** Messages up to this number were played or asked about. Null: nothing came from the server yet. */
  const done = useRef<number | null>(null);
  const hears = useRef(hear);
  hears.current = hear;

  const audio = useCallback(() => {
    ctx.current ??= new AudioContext();
    return ctx.current;
  }, []);

  // A browser only plays sound after a click or a key. Any one will do.
  useEffect(() => {
    if (!hear) return;
    const wake = () => {
      audio().resume().catch(() => {});
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [hear, audio]);
  useEffect(
    () => () => {
      stop.current?.();
      ctx.current?.close().catch(() => {});
      ctx.current = null;
    },
    [],
  );

  /** Start sound, message, end sound. Resolves when it is over or stopped; false when the browser refuses sound. */
  const playOne = useCallback(
    async (v: VoiceMessage) => {
      const c = audio();
      await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
      if (c.state !== "running") return false;
      let ended = false;
      let finish = () => {};
      const over = new Promise<void>((r) => (finish = r));
      const out = c.createGain();
      out.connect(c.destination);
      stop.current = () => {
        ended = true;
        out.disconnect();
        finish();
      };
      now.current = v.id;
      setPlaying({ id: v.id, username: v.username, part: 0 });
      let timer = 0;
      try {
        start.current ??= fetch(BASE_PATH + VOICE_START).then(async (r) => (r.ok ? c.decodeAudioData(await r.arrayBuffer()) : null)).catch(() => null);
        const [beep, sound] = await Promise.all([
          start.current,
          fetch(`${BASE_PATH}/api/zone/voice/${v.id}`, { cache: "no-store" }).then(async (r) => {
            if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "This voice message could not be played.");
            return c.decodeAudioData(await r.arrayBuffer());
          }),
        ]);
        if (ended) return true;
        const put = (b: AudioBuffer, at: number, volume: number) => {
          const s = c.createBufferSource();
          const g = c.createGain();
          g.gain.value = volume;
          s.buffer = b;
          s.connect(g).connect(out);
          s.start(at);
        };
        const t0 = c.currentTime + 0.05;
        if (beep) put(beep, t0, VOICE_VOLUME.start);
        const t1 = t0 + (beep ? beep.duration + 0.1 : 0);
        put(sound, t1, VOICE_VOLUME.message);
        const last = c.createGain();
        last.gain.value = VOICE_VOLUME.end;
        last.connect(out);
        const t2 = t1 + sound.duration + 0.06;
        const t3 = t2 + playEnd(c, last, t2);
        timer = window.setInterval(() => {
          setPlaying({ id: v.id, username: v.username, part: Math.min(1, Math.max(0, (c.currentTime - t1) / sound.duration)) });
          if (c.currentTime >= t3) finish();
        }, 100);
        await over;
      } finally {
        clearInterval(timer);
        out.disconnect();
        stop.current = null;
        now.current = null;
        setPlaying(null);
      }
      return true;
    },
    [audio],
  );

  const busy = useRef(false);
  const work = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length && !quiet.current) {
        const v = queue.current.shift()!;
        try {
          if (!(await playOne(v))) {
            queue.current = [];
            setAsking({ v, blocked: true });
          }
        } catch (e) {
          setError((e as Error).message);
        }
      }
    } finally {
      busy.current = false;
    }
  }, [playOne]);

  /** Another tab of mine did it already? Then this one stays silent. */
  const mark = useCallback(
    (id: number) => {
      const before = done.current ?? 0;
      let other = 0;
      try {
        other = Number(localStorage.getItem(K_DONE + user)) || 0;
        localStorage.setItem(K_DONE + user, String(Math.max(id, other)));
      } catch {
        /* private mode: only this tab knows */
      }
      done.current = Math.max(id, before);
      return other >= id;
    },
    [user],
  );

  const take = useCallback(
    (next: VoiceMessage[]) => {
      setList((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      // Out of the lounge, or into it: the messages of the other place are no longer for me.
      const has = (id: number) => next.some((v) => v.id === id);
      queue.current = queue.current.filter((v) => has(v.id));
      setAsking((a) => (a && !has(a.v.id) ? null : a));
      if (now.current !== null && !has(now.current)) stop.current?.();
      const newest = next[next.length - 1]?.id ?? 0;
      // What was there when the page opened waits in the radio.
      if (done.current === null) {
        done.current = newest;
        return;
      }
      for (const v of next) {
        if (v.id <= done.current || v.mine) continue;
        if (mark(v.id) || v.quiet || Date.now() - v.at > FRESH_MS) continue;
        if (!hears.current) setAsking({ v, blocked: false });
        else {
          queue.current.push(v);
          work();
        }
      }
    },
    [mark, work],
  );
  const { inZone, voices } = social;
  useEffect(() => {
    if (social.friends !== null && inZone) take(voices);
  }, [social.friends, inZone, voices, take]);

  const listen = useCallback(
    (v: VoiceMessage) => {
      setAsking(null);
      setError("");
      queue.current = [v, ...queue.current.filter((q) => q.id !== v.id)];
      work();
    },
    [work],
  );
  const toggle = useCallback(
    (v: VoiceMessage) => {
      const same = playing?.id === v.id;
      stop.current?.();
      if (same) queue.current = [];
      else listen(v);
    },
    [playing?.id, listen],
  );
  // One message was stopped for another one: go on with that one.
  useEffect(() => {
    if (!playing) work();
  }, [playing, work]);
  const hush = useCallback(
    (on: boolean) => {
      quiet.current = on;
      if (on) stop.current?.();
      else work();
    },
    [work],
  );

  const question = useMemo(() => {
    if (!asking && !error) return null;
    const v = asking?.v;
    return (
      <div className="voice-ask" role="status">
        {v ? (
          <>
            <p>
              <b style={{ background: cssAt(v.gate) }}>{v.name.split(" ")[0]}</b>
              sent a voice message.
              <span>{asking.blocked ? "Your browser needs a click before it plays sound." : "Do you want to accept it?"}</span>
            </p>
            <div className="row wrap">
              <button type="button" className="btn sm yes" onClick={() => listen(v)}>
                Listen
              </button>
              {!asking.blocked && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    listen(v);
                    api("/api/settings", "PUT", { voiceHear: true }).then(() => router.refresh(), (e) => setError((e as Error).message));
                  }}
                >
                  Always accept
                </button>
              )}
              <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                Not now
              </button>
            </div>
          </>
        ) : (
          <div className="between">
            <span>{error}</span>
            <button type="button" className="btn ghost sm" onClick={() => setError("")}>
              OK
            </button>
          </div>
        )}
      </div>
    );
  }, [asking, error, listen, router]);

  const value = useMemo(() => ({ send, list, take, playing, toggle, hush, question, hold }), [send, list, take, playing, toggle, hush, question]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {question && !held && <aside className="voice-float">{question}</aside>}
    </Ctx.Provider>
  );
}

/** The shape of a message: the part that was played is bright. */
export function Wave({ peaks, part = 0 }: { peaks: string; part?: number }) {
  return (
    <span className="wave" aria-hidden="true">
      {[...peaks].map((p, i) => (
        <i key={i} className={i < part * peaks.length ? "on" : undefined} style={{ height: `${14 + Number(p) * 9.5}%` }} />
      ))}
    </span>
  );
}
