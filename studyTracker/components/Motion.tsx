"use client";
/**
 * THE MOVING NUMBERS AND GRAPHS
 * -----------------------------
 * Everything that shows hours glides to its new value instead of jumping.
 * Opening a page draws it once, quickly; after a save the changes play one
 * after the other (the `delay` of each part). With "reduce motion" on, the new
 * value shows at once. The bars move in CSS (see "3.9" in app/v3.css).
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { fmtDuration } from "@/lib/time";

const OPEN_MS = 900;
const CHANGE_MS = 1600;

type Glide = { delay?: number; ms?: number; openDelay?: number; /** Show the first value at once, and only move when it changes. */ still?: boolean };

/** A number on its way to `target`. `opening` is true during the first drawing of the page. */
export function useGlide(target: number, { delay = 0, ms = CHANGE_MS, openDelay = 0, still = false }: Glide = {}) {
  const [value, setValue] = useState(still ? target : 0);
  const [opening, setOpening] = useState(!still);
  const shown = useRef(value);
  const first = useRef(!still);
  useEffect(() => {
    const from = shown.current;
    const show = (v: number) => setValue((shown.current = v));
    const done = () => {
      first.current = false;
      setOpening(false);
    };
    if (from === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(target);
      done();
      return;
    }
    if (!first.current) setOpening(false);
    const wait = first.current ? openDelay : delay;
    const length = first.current ? OPEN_MS : ms;
    let start = 0;
    let id = requestAnimationFrame(function step(now) {
      start ||= now;
      const t = Math.min(1, Math.max(0, (now - start - wait) / length));
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      show(t === 1 ? target : from + (target - from) * eased);
      if (t < 1) id = requestAnimationFrame(step);
      else done();
    });
    return () => cancelAnimationFrame(id);
    // The timings belong to the moment the value changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return { value, opening };
}

/** A duration (in ms) or a whole number that counts to its new value. The invisible final value keeps its place and is what screen readers get. */
export function Count({ value, unit = "time", zero = "0h", ...glide }: { value: number; unit?: "time" | "number"; zero?: string } & Glide) {
  const target = unit === "time" ? Math.round(value / 60_000) * 60_000 : value;
  const { value: v } = useGlide(target, glide);
  const text = (n: number) => (unit === "time" ? fmtDuration(n, { zero }) : String(Math.round(n)));
  return (
    <span className="count">
      <span className="count-end">{text(target)}</span>
      <span aria-hidden="true">{text(v)}</span>
    </span>
  );
}

/** The hours of today: dial, number and bar move together, and turn green at the goal. */
export function TodayDial({ ms, goalMs, time, children }: { ms: number; goalMs: number; time: string; children?: ReactNode }) {
  const goal = Math.max(1, goalMs);
  const target = Math.round(ms / 60_000) * 60_000;
  const { value, opening } = useGlide(target, { ms: 2000 });
  const [added, setAdded] = useState({ n: 0, ms: 0 });
  const before = useRef(target);
  useEffect(() => {
    const more = target - before.current;
    before.current = target;
    if (more > 0) setAdded((a) => ({ n: a.n + 1, ms: more }));
  }, [target]);
  const part = Math.min(1, value / goal);
  const full = part >= 1;
  const color = full ? "var(--goal)" : "var(--ink)";
  const pct = Math.min(100, Math.round((target / goal) * 100));
  return (
    <section className="card today-dial">
      <svg className={full && !opening ? "reached" : undefined} width="220" height="112" viewBox="0 0 220 112" role="img" aria-label={`${pct}% of daily goal`}>
        <path d="M10 105 A100 100 0 0 1 210 105" fill="none" stroke="#eeeeea" strokeWidth="10" />
        {part > 0 && <path className="arc" d="M10 105 A100 100 0 0 1 210 105" pathLength={100} fill="none" stroke={color} strokeWidth="10" strokeDasharray={`${part * 100} 200`} />}
      </svg>
      <div className="today-hours">
        <span className="lbl today-clock">
          {time}
          {added.n > 0 && (
            <b key={added.n} className="added" aria-hidden="true">
              +{fmtDuration(added.ms)}
            </b>
          )}
        </span>
        <span className="today-total">
          <span className="sr-only">{fmtDuration(target, { zero: "0h" })}</span>
          <span aria-hidden="true">{fmtDuration(value, { zero: "0h" })}</span>
        </span>
        <span className="lbl">studied today</span>
      </div>
      <div className="bar live">
        <span style={{ width: `${part * 100}%`, background: color }} />
      </div>
      <div className="today-goal">
        {Math.round(part * 100)}% of {fmtDuration(goalMs)} daily goal
      </div>
      {children}
    </section>
  );
}

/** One day of the streak. The ring closes, then turns green. */
export function Ring({ ratio, label, index }: { ratio: number; label: string; index: number }) {
  const r = 19;
  const c = 2 * Math.PI * r;
  const { value, opening } = useGlide(Math.min(1, ratio), { ms: 1300, delay: 1000, openDelay: index * 70 });
  const full = value >= 1;
  return (
    <svg className={full && !opening ? "ring reached" : "ring"} width="40" height="40" viewBox="0 0 48 48" role="img" aria-label={label}>
      <circle cx="24" cy="24" r={r} fill="none" stroke="#eeeeea" strokeWidth="4" />
      <circle cx="24" cy="24" r={r} fill="none" stroke={full ? "var(--goal)" : "var(--ink)"} strokeWidth="4" strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 24 24)" />
      <text key={label} className="swap" x="24" y="28" textAnchor="middle" style={{ font: "700 12px var(--mono)" }}>
        {label}
      </text>
    </svg>
  );
}

/** The pieces of the plane in the hangar. They fill one after the other. */
export function Pieces({ total, done, className = "", ...glide }: { total: number; /** Pieces finished, with the part of the next one: 2.4 */ done: number; className?: string } & Glide) {
  const { value } = useGlide(Math.round(done * 600) / 600, { ms: 2200, ...glide });
  return (
    <div className={`pieces ${className}`} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => {
        const f = Math.min(1, Math.max(0, value - i));
        return <span key={i} className={f >= 1 ? "done" : f > 0 || i === Math.floor(value) ? "now" : ""} style={f < 1 ? { ["--f" as string]: `${f * 100}%` } : undefined} />;
      })}
    </div>
  );
}

const Arriving = createContext<{ current: boolean } | null>(null);

/** A list whose new rows slide in. The rows of the first drawing are simply there. */
export function Arrivals({ children }: { children: ReactNode }) {
  const ready = useRef(false);
  useEffect(() => {
    // After the rows have mounted; also right in development, where effects run twice.
    const id = setTimeout(() => (ready.current = true));
    return () => clearTimeout(id);
  }, []);
  return <Arriving.Provider value={ready}>{children}</Arriving.Provider>;
}

export function Arrival({ children }: { children: ReactNode }) {
  const ready = useContext(Arriving);
  const [isNew] = useState(() => !!ready?.current);
  return (
    <div className={isNew ? "arrival new" : "arrival"}>
      <div>{children}</div>
    </div>
  );
}

/** True from the moment the element is on the screen, so a graph draws itself when you reach it. */
export function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || seen) return;
    const eye = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.2 });
    eye.observe(ref.current);
    return () => eye.disconnect();
  }, [seen]);
  return { ref, seen };
}
