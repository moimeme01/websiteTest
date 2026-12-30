"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import PlaneThumb from "./PlaneThumb";
import { desktopState, useSocial } from "./SocialProvider";
import { BASE_PATH } from "@/config/base-path";
import type { StudyStart } from "@/lib/social";

/** How long the pass stays (it waits while the mouse or the keyboard is on it). */
const SHOW_MS = 12_000;
/** More friends than this at once: the rest is only in the bell. */
const MAX_QUEUE = 3;
const KEY = "airport.friendstart.";

/** Newest session already announced in this browser, shared by its tabs. */
let announced = 0;
function claim(user: string, id: number) {
  try {
    announced = Math.max(announced, Number(localStorage.getItem(KEY + user)) || 0);
  } catch {
    /* private mode: remembered as long as the page */
  }
  if (id <= announced) return false;
  announced = id;
  try {
    localStorage.setItem(KEY + user, String(id));
  } catch {
    /* same */
  }
  return true;
}

/**
 * "Emma has started studying": a boarding pass in the corner of every page. In
 * a background tab it is a notification of the computer, when that is allowed.
 */
export default function FriendStarted({ user }: { user: string }) {
  const { studying } = useSocial();
  const router = useRouter();
  const path = usePathname();
  const [queue, setQueue] = useState<StudyStart[]>([]);
  const [held, setHeld] = useState(false);
  const go = useRef(router.push);
  go.current = router.push;

  useEffect(() => {
    // Oldest first, so that every new one is claimed.
    const fresh = [...studying].reverse().filter((s) => s.announce && claim(user, s.id));
    if (!fresh.length) return;
    if (document.visibilityState === "visible" || desktopState() !== "granted") {
      setQueue((q) => [...q, ...fresh].slice(0, MAX_QUEUE));
      return;
    }
    for (const s of fresh) {
      try {
        const n = new Notification(`${s.name} has started studying`, { body: s.course ? `Course: ${s.course}` : undefined, tag: `study-${s.id}`, icon: `${BASE_PATH}/icon.svg` });
        n.onclick = () => {
          window.focus();
          go.current(`/world?visit=${encodeURIComponent(s.username)}`);
          n.close();
        };
      } catch {
        /* phones refuse this: the bell still shows it */
      }
    }
  }, [studying, user]);

  const next = useCallback(() => {
    setQueue((q) => q.slice(1));
    setHeld(false);
  }, []);
  const s = queue[0];
  const id = s?.id;
  useEffect(() => {
    if (!id || held) return;
    const t = setTimeout(next, SHOW_MS);
    return () => clearTimeout(t);
  }, [id, held, next]);

  // Already at their gate: no need to fly there.
  const there = !!s && path === `/world/${encodeURIComponent(s.username)}`;
  return (
    <div className="started-spot" role="status">
      {s && (
        <section key={s.id} className="started" aria-label="A friend has started studying" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <div className="pass-head">
            <span>NOW BOARDING</span>
            <button type="button" onClick={next} aria-label="Close">
              ✕
            </button>
          </div>
          <div className="started-body">
            <div className="started-who">
              <span className="pass-lbl">Passenger</span>
              <b className="started-name">{s.name}</b>
              <span>has started studying</span>
              {s.course && (
                <>
                  <span className="pass-lbl">Course</span>
                  <span className="started-course">
                    <span className="swatch" style={{ background: s.color ?? "#c4c4bd" }} />
                    <span className="pass-name">{s.course}</span>
                  </span>
                </>
              )}
            </div>
            <div className="started-stub">
              <PlaneThumb model={s.plane.model ?? "cub"} seed={s.plane.seed} war={s.plane.paint} alt="" />
              {!there && (
                <button
                  type="button"
                  className="btn go"
                  onClick={() => {
                    next();
                    router.push(`/world?visit=${encodeURIComponent(s.username)}`);
                  }}
                >
                  Visit
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
