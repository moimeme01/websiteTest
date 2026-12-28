"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GateScene } from "@/lib/gate";
import { CRUISE, NEW_GATE, planDeparture, renderDeparture, STEPS } from "@/lib/departure";
import { textScaleFor } from "@/lib/iso";
import { DAY_PARTS, type WeekRecap } from "@/lib/recap";
import { fmtDuration, fmtTime, WEEKDAYS } from "@/lib/time";

export type Departure = {
  recap: WeekRecap;
  plane: { className: string; modelName: string; registration: string };
  /** Last week's gate with its plane, and the empty stand of the new week. */
  from: GateScene;
  to: GateScene;
};

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** Button of each step: it asks for the next one. */
const buttons = (gate: string) => ["Request push-back", "Start engines and taxi", "Line up on the runway", "Take off", "Open the logbook", `Turn to gate ${gate}`, "Start the new week"];
/** What the radio says while the plane moves, and when it waits for you. */
const radio = (reg: string, gate: string): [string, string][] => [
  ["", `${reg}, boarding completed`],
  ["Push-back approved", "Tug away, ready to start"],
  ["Taxi to the holding point", "Holding short of the runway"],
  ["Line up and wait", "Lined up, cleared for take-off"],
  ["Rolling", `${reg} is airborne`],
  ["", "Cruising above the clouds"],
  [`The ground crew moves to gate ${gate}`, `Gate ${gate} is ready`],
];

/**
 * A new week: last week's plane departs in full screen. Each step of the
 * procedure shows one number of the week and waits for the button. Pressed
 * while the plane still moves, the button hurries it to the next step.
 */
export default function WeekDeparture({ departure, onClose }: { departure: Departure; onClose: () => void }) {
  const { recap: r, plane, from, to } = departure;
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [[width, height], setSize] = useState([0, 0]);
  const [step, setStep] = useState(0);
  const [moving, setMoving] = useState(false);
  const [hurry, setHurry] = useState(false);
  /** Read by the drawing loop. */
  const now = useRef({ step: 0, t: 0, clock: 0, moving: false, hurry: false });
  const gate = to.code ?? "";

  const go = useCallback((n: number) => {
    const s = now.current;
    s.step = n;
    s.hurry = false;
    s.moving = n !== CRUISE;
    if (n === NEW_GATE) s.t = 0;
    setStep(n);
    setHurry(false);
    setMoving(s.moving);
  }, []);

  const press = () => {
    if (step === NEW_GATE) return onClose();
    if (!moving) return go(step + 1);
    now.current.hurry = true;
    setHurry(true);
  };

  useEffect(() => {
    next.current?.focus({ preventScroll: true });
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize([Math.round(el.clientWidth), Math.round(el.clientHeight)]));
    ro.observe(el);
    const scroll = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      ro.disconnect();
      document.documentElement.style.overflow = scroll;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const scenes = JSON.stringify([from, to]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !width) return;
    const [a, b] = JSON.parse(scenes) as [GateScene, GateScene];
    const plan = planDeparture(a, b);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      if (ms - last < 30) return;
      const dt = last ? Math.min(0.12, (ms - last) / 1000) : 0;
      last = ms;
      const s = now.current;
      if (!reduce) s.clock += dt;
      if (s.moving) {
        const end = s.step === NEW_GATE ? plan.parked : plan.ends[s.step];
        s.t = reduce ? end : Math.min(end, s.t + dt * (s.hurry ? 5 : 1));
        if (s.t >= end) {
          if (s.hurry) go(s.step + 1);
          else {
            s.moving = false;
            setMoving(false);
          }
        }
      }
      renderDeparture(c, plan, s.step, s.t, s.clock, width, textScaleFor(), height / width);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [scenes, width, height, go]);

  // On <body>: the page area would keep a fixed box inside itself.
  return createPortal(
    <div className="departure">
      <div className="departure-box" role="dialog" aria-modal="true" aria-labelledby="departure-title">
        <div className="departure-view" ref={box}>
          <canvas ref={canvas} role="img" aria-label={`Your ${plane.className} leaves gate ${from.code ?? ""}`} />
          <div className="gate-caption" role="status">
            {radio(plane.registration, gate)[step][moving ? 0 : 1]}
          </div>
          <button type="button" className="btn ghost gate-skip" onClick={onClose}>
            {step === NEW_GATE ? "Close" : "Skip"}
          </button>
        </div>
        <div className="departure-panel">
          <ol className="departure-steps">
            {STEPS.map((name, i) => (
              <li key={name} className={i < step ? "done" : i === step ? "now" : undefined} aria-current={i === step ? "step" : undefined}>
                {name}
              </li>
            ))}
          </ol>
          <div className="departure-stat" key={step} aria-live="polite">
            <Stat step={step} r={r} plane={plane} gate={gate} />
          </div>
          <button ref={next} type="button" className="btn go departure-next" onClick={press} disabled={hurry || (step === NEW_GATE && moving)}>
            {buttons(gate)[step]}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Stat({ step, r, plane, gate }: { step: number; r: WeekRecap; plane: Departure["plane"]; gate: string }) {
  if (step === 0) {
    const pct = Math.round((r.totalMs / Math.max(1, r.goalMs)) * 100);
    const diff = r.beforeMs === null ? 0 : r.totalMs - r.beforeMs;
    return (
      <>
        <Head label={`Hours worked, ${r.range}`} value={fmtDuration(r.totalMs)}>
          {r.beforeMs === null ? "Your first week of study." : Math.abs(diff) < 60_000 ? "The same as the week before." : `${fmtDuration(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than the week before.`} They built this {plane.className.toLowerCase()}, the {plane.modelName.split(" (")[0]}.
        </Head>
        <div className="departure-side">
          <div className="between">
            <b>{pct}% of your weekly goal</b>
            <span className="num">{fmtDuration(r.goalMs)}</span>
          </div>
          <div className="bar">
            <span style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        </div>
      </>
    );
  }
  if (step === 1)
    return (
      <>
        <Head label="Study sessions" value={String(r.sessions)}>
          {r.busiest.count > 1 ? `Your busiest day was ${DAYS[r.busiest.day]}, with ${r.busiest.count} sessions.` : "Never more than one in a day."}
        </Head>
        <Tiles list={[["Average session", fmtDuration(r.averageMs)], ["Most in one day", String(r.busiest.count)], ["Study days", `${r.studyDays} of 7`]]} />
      </>
    );
  if (step === 2)
    return (
      <>
        <Head label="Best day" value={DAYS[r.bestDay]}>
          You studied {fmtDuration(r.days[r.bestDay])} that day{r.studyDays > 1 ? `, ${Math.round((r.days[r.bestDay] / r.totalMs) * 100)}% of the whole week` : ""}.
        </Head>
        <Columns names={WEEKDAYS} values={r.days} best={r.bestDay} />
      </>
    );
  if (step === 3) {
    const at = new Date(r.longest.startAt);
    const part = r.parts.indexOf(Math.max(...r.parts));
    return (
      <>
        <Head label="Longest session" value={fmtDuration(r.longest.ms)}>
          {r.longest.course ? `${r.longest.course}, ` : ""}
          {DAYS[(at.getDay() + 6) % 7]} at {fmtTime(at)}. You studied most in the {DAY_PARTS[part].toLowerCase()}.
        </Head>
        <Columns names={DAY_PARTS} values={r.parts} best={part} />
      </>
    );
  }
  if (step === 4) {
    const [main] = r.courses;
    const shown = r.courses.slice(0, r.courses.length > 4 ? 3 : 4);
    const rest = r.courses.slice(shown.length).reduce((a, c) => a + c.ms, 0);
    const list = rest ? [...shown, { name: "Other courses", color: "#c4c4bd", ms: rest }] : shown;
    return (
      <>
        <Head label="Main course" value={main.name}>
          {fmtDuration(main.ms)}, {Math.round((main.ms / r.totalMs) * 100)}% of your week{r.courses.length > 1 ? `. You worked on ${r.courses.length} courses.` : "."}
        </Head>
        <div className="departure-side">
          <div className="departure-share" aria-hidden="true">
            {list.map((c) => (
              <span key={c.name} style={{ flexGrow: c.ms, background: c.color }} />
            ))}
          </div>
          <ul className="departure-courses">
            {list.map((c) => (
              <li key={c.name}>
                <span className="swatch" style={{ background: c.color }} />
                <span className="grow">{c.name}</span>
                <span className="num">{fmtDuration(c.ms)}</span>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }
  if (step === CRUISE)
    return (
      <>
        <Head label="Logbook of the week" value={r.weeks === 1 ? "First flight" : r.rank === 1 ? "New record" : `${nth(r.rank)} best week`}>
          {r.weeks === 1 ? "This is the week to beat." : r.rank === 1 ? `Your best week out of ${r.weeks}.` : `Out of ${r.weeks} weeks with study.`} You have {fmtDuration(r.lifetimeMs)} in your logbook since the start.
        </Head>
        <Tiles
          list={[
            ["Hours", fmtDuration(r.totalMs)],
            ["Sessions", String(r.sessions)],
            [`Best day (${WEEKDAYS[r.bestDay]})`, fmtDuration(r.days[r.bestDay])],
            ["Longest", fmtDuration(r.longest.ms)],
            ["Study days", `${r.studyDays} of 7`],
            ["Days in a row", String(r.streak)],
          ]}
        />
      </>
    );
  return (
    <Head label="New week" value={`Gate ${gate}`}>
      The stand is empty. Save your first session and a new plane taxis in.
    </Head>
  );
}

function Head({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="departure-head">
      <div className="lbl">{label}</div>
      <h2 id="departure-title" className={value.length > 20 ? "long" : undefined}>{value}</h2>
      <p>{children}</p>
    </div>
  );
}

function Tiles({ list }: { list: [string, string][] }) {
  return (
    <dl className="departure-side departure-tiles">
      {list.map(([name, value]) => (
        <div key={name}>
          <dt className="lbl">{name}</dt>
          <dd className="num">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Columns({ names, values, best }: { names: string[]; values: number[]; best: number }) {
  const max = Math.max(1, ...values);
  return (
    <ul className="departure-side departure-cols">
      {names.map((n, i) => (
        <li key={n} className={i === best ? "best" : undefined}>
          <span className="num">{values[i] > 0 ? fmtDuration(values[i]) : "–"}</span>
          <i style={{ height: `${Math.max(3, (values[i] / max) * 56)}px` }} />
          <span className="lbl">{n}</span>
        </li>
      ))}
    </ul>
  );
}
