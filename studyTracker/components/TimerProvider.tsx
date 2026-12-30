"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Status } from "@/lib/social";
import { api, isOffline } from "@/lib/client";
import { cleanJob, type Job } from "@/lib/job";

export type TimerState = {
  state: "idle" | "running" | "paused" | "stopped";
  id?: number;
  start_at?: string;
  end_at?: string | null;
  elapsed_ms?: number;
  /** Course and activity chosen on the boarding pass. */
  job?: Job | null;
  /** The timer ran this long with no page open (0 = no question to ask). */
  away_ms?: number;
};

type Action = "start" | "pause" | "resume" | "stop" | "discard" | "job";
/** An action made without connection, sent when it is back. */
type Queued = { action: Action; at: number; job?: Job | null };

/** What the boarding pass offers: courses in use and activities. */
export type JobOptions = { courses: { id: number; name: string; color: string }[]; activities: { id: number; name: string }[] };

type FlyDir = "in" | "out";

type Ctx = {
  timer: TimerState;
  elapsed: number;
  /** The timer said `ms` at the moment `at`: for a clock that counts by itself. */
  base: { ms: number; at: number };
  /** My session as my friends see it on my plane, or null without one. */
  myStatus: Status | null;
  busy: boolean;
  /** True while the zoom transition between the dashboard and focus mode plays. */
  flying: boolean;
  /** False while the server can't be reached. The session keeps running anyway. */
  online: boolean;
  /** Actions waiting for the connection. */
  waiting: number;
  /** `job` goes with "start" (optional) and "job". */
  act: (action: Action, agoMs?: number, job?: Job | null) => Promise<void>;
  options: JobOptions;
  reload: () => Promise<void>;
  /** Zoom into the construction site (in) or back out to the dashboard (out). */
  fly: (dir: FlyDir, href: string) => Promise<void>;
};

const TimerCtx = createContext<Ctx | null>(null);

export function useTimer() {
  const c = useContext(TimerCtx);
  if (!c) throw new Error("useTimer must be used inside TimerProvider");
  return c;
}

const COVER_MS = 650;
const REVEAL_MS = 750;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

type Pose = { scale: number; opacity: number };
const ease = {
  in: (t: number) => t * t * t,
  out: (t: number) => 1 - Math.pow(1 - t, 3),
};

/** Zoom the whole app (sidebar + page) between two poses, frame by frame. */
function animateShell(from: Pose, to: Pose, ms: number, curve: (t: number) => number) {
  const el = document.querySelector<HTMLElement>(".shell");
  if (!el) return sleep(ms);
  return new Promise<void>((resolve) => {
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = curve(t);
      el.style.transform = `scale(${from.scale + (to.scale - from.scale) * e})`;
      el.style.opacity = String(from.opacity + (to.opacity - from.opacity) * e);
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

function resetShell() {
  const el = document.querySelector<HTMLElement>(".shell");
  if (el) {
    el.style.transform = "";
    el.style.opacity = "";
  }
}

/** Centre of the gate picture on screen (the zoom aims there), or the screen centre. */
function zoomOrigin() {
  const el = document.getElementById("gate-hero");
  const r = el?.getBoundingClientRect();
  const x = r && r.width ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r && r.height ? r.top + r.height / 2 : window.innerHeight / 2;
  return { x, y };
}

const PING_MS = 60_000;
const RETRY_MS = 8_000;

/** What an action does to the timer, for the moments without connection. */
function applyLocally(t: TimerState, elapsed: number, action: Action, job: Job | null): TimerState {
  const now = new Date().toISOString();
  if (action === "start" && t.state === "idle") return { state: "running", start_at: now, elapsed_ms: 0, job };
  if (action === "job" && t.state !== "idle") return { ...t, elapsed_ms: elapsed, job };
  if (action === "pause" && t.state === "running") return { ...t, state: "paused", elapsed_ms: elapsed };
  if (action === "resume" && (t.state === "paused" || t.state === "stopped")) return { ...t, state: "running", end_at: null, elapsed_ms: elapsed };
  if (action === "stop" && (t.state === "running" || t.state === "paused")) return { ...t, state: "stopped", end_at: now, elapsed_ms: elapsed };
  if (action === "discard") return { state: "idle" };
  return t;
}

export default function TimerProvider({ user, options, children }: { user: string; options: JobOptions; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const [timer, setTimer] = useState<TimerState>({ state: "idle" });
  const [base, setBase] = useState({ ms: 0, at: 0 });
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [flyState, setFlyState] = useState<null | { dir: FlyDir; phase: "cover" | "reveal" }>(null);
  const flyingRef = useRef(false);
  const [online, setOnline] = useState(true);
  const [waiting, setWaiting] = useState(0);
  const queueKey = `airport.queue.${user}`;
  const queue = useRef<Queued[]>([]);
  const flushing = useRef<Promise<void> | null>(null);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const apply = useCallback((t: TimerState) => {
    setTimer(t);
    setBase({ ms: t.elapsed_ms ?? 0, at: Date.now() });
    setNow(Date.now());
  }, []);

  const keepQueue = useCallback(
    (q: Queued[]) => {
      queue.current = q;
      setWaiting(q.length);
      try {
        if (q.length) localStorage.setItem(queueKey, JSON.stringify(q));
        else localStorage.removeItem(queueKey);
      } catch {
        /* private mode: the queue lives as long as the page */
      }
    },
    [queueKey],
  );

  /** Send the actions made without connection, in order, with the time they were made. */
  const flush = useCallback(() => {
    // Nothing to send. (Without this, the block below would end before it is stored, and block every later send.)
    if (!queue.current.length && !flushing.current) return Promise.resolve();
    flushing.current ??= (async () => {
      try {
        while (queue.current.length) {
          const [q, ...rest] = queue.current;
          try {
            await api("/api/timer", "POST", { action: q.action, ago_ms: Date.now() - q.at, job: q.job });
          } catch (e) {
            const status = (e as { status?: number }).status ?? 0;
            // Refused for good (4xx, but not "log in again"): drop it. Otherwise try again later.
            if (isOffline(e) || status === 401 || status >= 500) throw e;
          }
          keepQueue(rest);
        }
      } finally {
        flushing.current = null;
      }
    })();
    return flushing.current;
  }, [keepQueue]);

  /** Get the timer from the server (it is the truth: the session lives there). */
  const reload = useCallback(async () => {
    try {
      await flush();
      const t = await api<TimerState>("/api/timer");
      setOnline(true);
      if (!queue.current.length) apply(t);
    } catch (e) {
      if (isOffline(e)) setOnline(false);
    }
  }, [apply, flush]);

  useEffect(() => {
    try {
      queue.current = JSON.parse(localStorage.getItem(queueKey) ?? "[]");
    } catch {
      queue.current = [];
    }
    setWaiting(queue.current.length);
    reload();
  }, [reload, queueKey]);

  // While a session runs: a sign of life every minute (it also keeps the login
  // fresh). Without connection: try again every few seconds.
  const live = timer.state === "running" || timer.state === "paused";
  const asking = !!timer.away_ms;
  useEffect(() => {
    const beat = async () => {
      if (queue.current.length) return reload();
      try {
        const t = await api<TimerState>("/api/timer", live && !asking ? "POST" : "GET", live && !asking ? { action: "ping" } : undefined);
        setOnline(true);
        if (!queue.current.length) apply(asking ? { ...t, away_ms: timer.away_ms } : t);
      } catch (e) {
        if (isOffline(e)) setOnline(false);
      }
    };
    const id = setInterval(beat, online ? PING_MS : RETRY_MS);
    const lost = () => setOnline(false);
    const seen = () => document.visibilityState === "visible" && beat();
    window.addEventListener("online", beat);
    window.addEventListener("offline", lost);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", beat);
      window.removeEventListener("offline", lost);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [live, asking, online, apply, reload, timer.away_ms]);

  useEffect(() => {
    if (timer.state !== "running") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer.state]);

  const fly = useCallback(
    async (dir: FlyDir, href: string) => {
      if (flyingRef.current) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce || pathRef.current === href) {
        if (pathRef.current !== href) router.push(href);
        return;
      }
      flyingRef.current = true;
      const root = document.documentElement;
      const setOrigin = () => {
        const o = zoomOrigin();
        root.style.setProperty("--fly-x", `${o.x}px`);
        root.style.setProperty("--fly-y", `${o.y}px`);
      };
      try {
        router.prefetch(href);
        // The zoom works on what is on screen: start from the top of the page.
        if (window.scrollY > 0) window.scrollTo(0, 0);
        setOrigin();
        root.dataset.fly = `${dir}-cover`;
        setFlyState({ dir, phase: "cover" });
        // In: dive toward the gate. Out: pull back from the construction site.
        await animateShell({ scale: 1, opacity: 1 }, dir === "in" ? { scale: 3.2, opacity: 0.4 } : { scale: 0.35, opacity: 0.4 }, COVER_MS, ease.in);
        router.push(href);
        // Wait for the new page, then zoom it into place.
        const t0 = Date.now();
        while (pathRef.current !== href && Date.now() - t0 < 4000) await sleep(30);
        await frame();
        await frame();
        window.scrollTo(0, 0);
        setOrigin();
        root.dataset.fly = `${dir}-reveal`;
        setFlyState({ dir, phase: "reveal" });
        await animateShell(dir === "in" ? { scale: 0.4, opacity: 0 } : { scale: 2.6, opacity: 0 }, { scale: 1, opacity: 1 }, REVEAL_MS, ease.out);
      } finally {
        resetShell();
        delete root.dataset.fly;
        setFlyState(null);
        flyingRef.current = false;
      }
    },
    [router],
  );

  const elapsed = timer.state === "running" ? base.ms + Math.max(0, now - base.at) : base.ms;
  const latest = useRef({ timer, base });
  latest.current = { timer, base };

  const act = useCallback(
    async (action: Action, agoMs = 0, chosen: Job | null = null) => {
      // Still inside the click: the widget may open its window now, and not later.
      if (action === "start" || action === "resume") window.dispatchEvent(new Event("airport:run"));
      const job = cleanJob(chosen);
      const at = Date.now() - agoMs;
      const { timer: t, base: b } = latest.current;
      setBusy(true);
      let sent = false;
      try {
        await flush();
        apply(await api<TimerState>("/api/timer", "POST", { action, ago_ms: agoMs, job }));
        setOnline(true);
        sent = true;
        // Also when a new course or activity was created: the lists on the page need it.
        if (action === "discard" || (job && (job.course?.id === null || job.activity?.id === null))) router.refresh();
      } catch (e) {
        if (!isOffline(e) && (e as { status?: number }).status !== 401) throw e;
        // No connection (or logged out): do it here, and tell the server later.
        if (isOffline(e)) setOnline(false);
        keepQueue([...queue.current, { action, at, job }]);
        apply(applyLocally(t, t.state === "running" ? b.ms + at - b.at : b.ms, action, job));
      } finally {
        setBusy(false);
      }
      // Changing page needs the server: without it, stay here.
      if (!sent) return;
      // A new session flies you into the construction site; stopping flies you back out.
      if (action === "start" && pathRef.current !== "/focus" && pathRef.current !== "/zone") fly("in", "/focus");
      if (action === "stop" && pathRef.current === "/focus") fly("out", "/");
    },
    [apply, router, fly, flush, keepQueue],
  );

  const flying = flyState !== null;
  const myStatus = useMemo<Status | null>(
    () => (timer.state === "running" || timer.state === "paused" ? { kind: timer.state === "running" ? "studying" : "break", course: timer.job?.course?.name ?? null, color: timer.job?.course?.color ?? null, activity: timer.job?.activity?.name ?? null, ms: base.ms + (timer.state === "running" ? Math.max(0, Date.now() - base.at) : 0), seen: null } : null),
    [timer.state, timer.job, base],
  );
  const value = useMemo(() => ({ timer, elapsed, base, myStatus, busy, online, waiting, act, options, reload, fly, flying }), [timer, elapsed, base, myStatus, busy, online, waiting, act, options, reload, fly, flying]);
  return (
    <TimerCtx.Provider value={value}>
      {children}
      {flyState && (
        <div className={`fly-overlay fly-${flyState.dir} fly-${flyState.phase}`} aria-hidden="true">
          <div className="fly-cloud l" />
          <div className="fly-cloud r" />
          <div className="fly-plane">
            <svg width="64" height="64" viewBox="0 0 16 16" shapeRendering="crispEdges">
              <path fill="#1d1d1b" d="M7 1h2v5l6 3v2l-6-2v4l2 1v1l-3-1-3 1v-1l2-1V9L1 11V9l6-3z" />
            </svg>
          </div>
        </div>
      )}
    </TimerCtx.Provider>
  );
}
