"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PlaneThumb from "./PlaneThumb";
import { useTimer } from "./TimerProvider";
import { TOUR } from "@/config/tour";
import { api } from "@/lib/client";

const K_SEEN = "airport.tour.seen.";
/** Space around the lit part, and between it and the card. */
const PAD = 8;
const GAP = 16;
const EDGE = 12;

type Box = { left: number; top: number; width: number; height: number };

/** Accounts whose tour was closed since the page was loaded (works even without localStorage). */
const closedNow = new Set<string>();

function closedHere(user: string) {
  if (closedNow.has(user)) return true;
  try {
    return localStorage.getItem(K_SEEN + user) === "1";
  } catch {
    return false; // private mode
  }
}

/** Next to the lit part, on the first side with enough room; over it when there is none. */
function place(hole: Box | null, w: number, h: number) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const fit = (v: number, size: number, max: number) => Math.max(EDGE, Math.min(v, max - size - EDGE));
  if (!hole) return { left: fit((W - w) / 2, w, W), top: fit((H - h) / 2, h, H) };
  const right = hole.left + hole.width;
  const bottom = hole.top + hole.height;
  const midX = fit(hole.left + hole.width / 2 - w / 2, w, W);
  const midY = fit(hole.top + hole.height / 2 - h / 2, h, H);
  if (right + GAP + w + EDGE <= W) return { left: right + GAP, top: midY };
  if (bottom + GAP + h + EDGE <= H) return { left: midX, top: bottom + GAP };
  if (hole.left - GAP - w >= EDGE) return { left: hole.left - GAP - w, top: midY };
  if (hole.top - GAP - h >= EDGE) return { left: midX, top: hole.top - GAP - h };
  return { left: fit(W, w, W), top: fit(H, h, H) };
}

/**
 * The tour of the first visit. It opens by itself on the dashboard of a new
 * account, once: closing it is remembered in the settings (tourSeen) and in
 * the browser. /?tour=1 plays it again for anyone.
 */
export default function Tour({ user, seen, fresh }: { user: string; seen: boolean; fresh: boolean }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const path = usePathname();
  const again = useSearchParams().get("tour") === "1";
  const { timer } = useTimer();
  const idle = timer.state === "idle";

  const remember = useCallback(() => {
    closedNow.add(user);
    try {
      localStorage.setItem(K_SEEN + user, "1");
    } catch {
      /* private mode: the settings still remember it */
    }
    api("/api/settings", "PUT", { tourSeen: true }).catch(() => {});
  }, [user]);

  // Closed here without a connection: tell the server now, for the other devices.
  useEffect(() => {
    if (!seen && !closedNow.has(user) && closedHere(user)) remember();
  }, [seen, user, remember]);

  useEffect(() => {
    if (path !== "/") return setOpen(false);
    if (!again && !(fresh && !seen && idle && !closedHere(user))) return;
    // Last week's departure or an open dialog comes first.
    const start = () => {
      if (document.querySelector(".overlay, .departure")) return;
      clearInterval(id);
      setI(0);
      setOpen(true);
    };
    const id = setInterval(start, 300);
    return () => clearInterval(id);
  }, [path, again, fresh, seen, idle, user]);

  const close = useCallback(() => {
    setOpen(false);
    remember();
    if (again) router.replace("/", { scroll: false });
    back.current?.focus({ preventScroll: true });
  }, [remember, again, router]);

  const stop = TOUR[i];
  const last = i === TOUR.length - 1;

  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key !== "Tab" || !card.current) return;
      // Tab stays on the card.
      const all = [...card.current.querySelectorAll<HTMLElement>("button")];
      const at = all.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, close]);

  // Bring the part into view, and follow it: the menu opens, the page scrolls, the window changes size.
  useLayoutEffect(() => {
    if (!open) return;
    document.body.classList.toggle("tour-menu", !!stop.menu);
    const find = () => (stop.target ? document.querySelector<HTMLElement>(stop.target) : null);
    find()?.scrollIntoView({ block: "center" });
    card.current?.focus({ preventScroll: true });
    let frame = 0;
    const follow = () => {
      const c = card.current;
      const l = light.current;
      if (c && l) {
        const r = find()?.getBoundingClientRect();
        const hole = r && r.width > 0 ? { left: r.left - PAD, top: r.top - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD } : null;
        const at = place(hole, c.offsetWidth, c.offsetHeight);
        c.style.transform = `translate(${Math.round(at.left)}px, ${Math.round(at.top)}px)`;
        l.className = hole ? "tour-light" : "tour-light none";
        l.style.transform = hole ? `translate(${hole.left}px, ${hole.top}px)` : "";
        l.style.width = hole ? `${hole.width}px` : "";
        l.style.height = hole ? `${hole.height}px` : "";
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      cancelAnimationFrame(frame);
      document.body.classList.remove("tour-menu");
    };
  }, [open, stop]);

  if (!open) return null;
  return (
    <div className="tour" role="presentation">
      <div className="tour-light none" ref={light} />
      <div className="tour-card" ref={card} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
        {i === 0 && (
          <div className="tour-plane">
            <PlaneThumb model="747-400" seed="tour" alt="" />
          </div>
        )}
        <div aria-live="polite">
          <h2 id="tour-title">{stop.title}</h2>
          <p id="tour-text">{stop.text}</p>
        </div>
        <div className="tour-foot">
          <span className="lbl num">
            {i + 1} / {TOUR.length}
          </span>
          <span className="grow" />
          {!last && (
            <button type="button" className="link" onClick={close}>
              Skip
            </button>
          )}
          {i > 0 && (
            <button type="button" className="btn ghost sm" onClick={() => setI(i - 1)}>
              Back
            </button>
          )}
          <button type="button" className="btn sm" onClick={() => (last ? close() : setI(i + 1))}>
            {last ? "Let's go" : i === 0 ? "Show me" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
