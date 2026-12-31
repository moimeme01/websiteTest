"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import PlaneThumb from "./PlaneThumb";
import { desktopState, useSocial } from "./SocialProvider";
import { BASE_PATH } from "@/config/base-path";
import type { Visit } from "@/lib/social";

/** The pass stays this long after the landing (longer while the mouse or the keyboard is on it). */
const AFTER_MS = 12_000;
/** A visitor whose page sleeps drops out and comes back: the same visit, so no second pass. */
const SAME_MS = 10 * 60_000;
const KEY = "airport.visits.";

/** Per visitor: the take-off already announced, and when I last saw them. Shared by the tabs of this browser. */
type Seen = Record<string, { since: number; at: number }>;
let memory: Seen = {};
function fresh(user: string, visits: Visit[]) {
  try {
    memory = JSON.parse(localStorage.getItem(KEY + user) ?? "null") ?? memory;
  } catch {
    /* private mode: remembered as long as the page */
  }
  const now = Date.now();
  const out = visits.filter((v) => {
    const old = memory[v.username];
    return !old || (old.since !== v.since && (!v.arrived || now - old.at > SAME_MS));
  });
  memory = Object.fromEntries([...Object.entries(memory).filter(([, s]) => now - s.at < SAME_MS), ...visits.map((v) => [v.username, { since: v.since, at: now }] as const)]);
  try {
    localStorage.setItem(KEY + user, JSON.stringify(memory));
  } catch {
    /* same */
  }
  return out;
}

const clock = (ms: number) => `0:${String(Math.ceil(ms / 1000)).padStart(2, "0")}`;

/**
 * "Emma is flying to your airport": a boarding pass in the corner of every page,
 * from the take-off on. In a background tab it is a notification of the
 * computer, when that is allowed.
 */
export default function FriendVisits({ user }: { user: string }) {
  const { visits } = useSocial();
  const router = useRouter();
  /** Usernames, oldest first. */
  const [queue, setQueue] = useState<string[]>([]);
  const [held, setHeld] = useState(false);
  const [now, setNow] = useState(0);
  /** When the answer with these visits came in. */
  const at = useRef(0);

  const meet = useCallback(
    (who: string) => {
      if (window.location.pathname.replace(/\/$/, "") === BASE_PATH) window.dispatchEvent(new CustomEvent("airport:guest", { detail: who }));
      else router.push(`/?guest=${encodeURIComponent(who)}`);
    },
    [router],
  );

  useEffect(() => {
    at.current = Date.now();
    setNow(at.current);
    if (!visits.length) return;
    const news = fresh(user, visits);
    if (!news.length) return;
    if (document.visibilityState === "visible" || desktopState() !== "granted") {
      setQueue((q) => [...q.filter((u) => !news.some((v) => v.username === u)), ...news.map((v) => v.username)]);
      return;
    }
    for (const v of news) {
      try {
        const n = new Notification(v.arrived ? `${v.name} has landed at your airport` : `${v.name} is flying to your airport`, { body: v.gate ? `Gate ${v.gate}` : undefined, tag: `visit-${v.username}`, icon: `${BASE_PATH}/icon.svg` });
        n.onclick = () => {
          window.focus();
          meet(v.username);
          n.close();
        };
      } catch {
        /* phones refuse this: the dashboard still shows the plane */
      }
    }
  }, [visits, user, meet]);

  // Whoever has left again needs no pass any more.
  const v = queue.map((u) => visits.find((x) => x.username === u)).find(Boolean);
  const next = useCallback((who: string) => {
    setQueue((q) => q.filter((u) => u !== who));
    setHeld(false);
  }, []);
  const who = v?.username;
  const flying = !!v && !v.arrived;
  useEffect(() => {
    if (!flying) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [who, flying]);
  useEffect(() => {
    if (!who || flying || held) return;
    const t = setTimeout(() => next(who), AFTER_MS);
    return () => clearTimeout(t);
  }, [who, flying, held, next]);

  const left = v ? v.landsIn - Math.max(0, now - at.current) : 0;
  return (
    <div role="status">
      {v && (
        <section key={`${v.username}-${v.since}`} className="started" aria-label="A friend visits you" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <div className="pass-head">
            <span>{flying ? "NOW ARRIVING" : "LANDED"}</span>
            <button type="button" onClick={() => next(v.username)} aria-label="Close">
              ✕
            </button>
          </div>
          <div className="started-body">
            <div className="started-who">
              <span className="pass-lbl">Visitor</span>
              <b className="started-name">{v.name}</b>
              <span>{flying ? "is flying to your airport" : "is at your airport"}</span>
              {(v.gate || flying) && (
                <>
                  <span className="pass-lbl">{v.gate ? "Gate" : "Landing"}</span>
                  <b>
                    {v.gate}
                    {v.gate && flying && " · "}
                    {/* The seconds are not read aloud. */}
                    {flying && <span aria-live="off">{left > 0 ? `lands in ${clock(left)}` : "landing now"}</span>}
                  </b>
                </>
              )}
            </div>
            <div className="started-stub">
              <PlaneThumb model={v.plane.model ?? "cub"} seed={v.plane.seed} war={v.plane.paint} alt="" />
              <button
                type="button"
                className="btn go"
                onClick={() => {
                  next(v.username);
                  meet(v.username);
                }}
              >
                Meet
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
