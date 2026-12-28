"use client";
import { useEffect, useRef, useState } from "react";
import { useTimer } from "./TimerProvider";
import { COURSE_COLORS } from "./colors";
import { cleanJob, type Job } from "@/lib/job";

export function TicketIcon() {
  return (
    <svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 1h20v4.5a2.5 2.5 0 0 0 0 5V15H1v-4.5a2.5 2.5 0 0 0 0-5z" />
      <path d="M14 2v12" strokeDasharray="2 2" />
    </svg>
  );
}

const Chevron = () => (
  <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true">
    <path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);

/** Printed on every pass. It says nothing. */
const BARS = [0, 3, 5, 9, 12, 14, 19, 21, 25, 28, 31, 36, 38, 41, 46, 49, 51, 56, 59, 63, 65, 69, 73, 76, 78, 83, 86, 90];

type Field = "course" | "activity";

/**
 * The boarding pass: where to (course) and in which class (activity). Both are
 * optional. `submit` is the word on its button: "Board" starts the session,
 * "Change" corrects the running one.
 */
export default function BoardingPass({ start, submit, onSubmit, onClose, className = "" }: { start: Job | null; submit: string; onSubmit: (job: Job | null) => void; onClose: () => void; className?: string }) {
  const { options, busy } = useTimer();
  const [job, setJob] = useState<Job>(start ?? { course: null, activity: null });
  // Nothing chosen yet: the list of courses is open at once.
  const [list, setList] = useState<Field | null>(start?.course ? null : "course");
  const [typed, setTyped] = useState<string | null>(null);
  const [color, setColor] = useState(COURSE_COLORS[options.courses.length % COURSE_COLORS.length]);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    // A click next to the pass closes it. (The button that opened it closes it itself.)
    const out = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!box.current?.contains(el) && !el.closest?.("[data-pass-toggle]")) close.current();
    };
    document.addEventListener("pointerdown", out);
    return () => {
      document.removeEventListener("pointerdown", out);
      if (!document.activeElement || document.activeElement === document.body) before?.focus?.({ preventScroll: true });
    };
  }, []);

  const show = (f: Field | null) => {
    setList(f);
    setTyped(null);
    // The clicked line is gone: keep the keyboard inside the pass.
    box.current?.focus({ preventScroll: true });
  };
  const choose = (f: Field, v: Job["course"] | Job["activity"]) => {
    setJob((j) => ({ ...j, [f]: v }));
    show(null);
  };
  const addTyped = () => {
    const name = (typed ?? "").trim();
    if (!name || !list) return;
    const known = (options[list === "course" ? "courses" : "activities"] as { id: number; name: string }[]).find((o) => o.name.toLowerCase() === name.toLowerCase());
    choose(list, known ?? (list === "course" ? { id: null, name, color } : { id: null, name }));
  };

  const label = { course: "To · course", activity: "Class · activity" };
  const line = (f: Field) => {
    const v = job[f];
    return (
      <div className="pass-field">
        <span className="pass-lbl" id={`pass-${f}`}>
          {label[f]}
        </span>
        <button type="button" className={`pass-value ${f}${v ? "" : " none"}`} aria-describedby={`pass-${f}`} onClick={() => show(f)}>
          {f === "course" && v && <span className="swatch" style={{ background: job.course!.color }} />}
          <span className="pass-name">{v ? v.name : f === "course" ? "Choose a course" : "None"}</span>
          <Chevron />
        </button>
      </div>
    );
  };

  return (
    <div
      ref={box}
      className={`pass ${className}`}
      role="dialog"
      aria-label="Boarding pass: course and activity"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation(); // in focus mode Esc leaves the page
        if (list && (start?.course || job.course)) show(null);
        else onClose();
      }}
    >
      <div className="pass-head">
        <span>BOARDING PASS</span>
        <button type="button" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {list ? (
        <>
          <div className="pass-field">
            <button type="button" className="pass-lbl back" onClick={() => show(null)} aria-expanded>
              {label[list]}
              <Chevron />
            </button>
          </div>
          <div className="pass-list">
            {(list === "course" ? options.courses : options.activities).map((o) => (
              <button key={o.id} type="button" aria-pressed={job[list]?.id === o.id} onClick={() => choose(list, o)}>
                {"color" in o && <span className="swatch" style={{ background: o.color as string }} />}
                <span className="pass-name">{o.name}</span>
              </button>
            ))}
            {job[list] && (
              <button type="button" className="muted" onClick={() => choose(list, null)}>
                {list === "course" ? "No course" : "None"}
              </button>
            )}
          </div>
          {typed === null ? (
            <button type="button" className="pass-new" onClick={() => setTyped("")}>
              + New {list}
            </button>
          ) : (
            <form
              className="pass-add"
              onSubmit={(e) => {
                e.preventDefault();
                addTyped();
              }}
            >
              <div className="row" style={{ gap: 6 }}>
                <input className="in" autoFocus maxLength={80} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={list === "course" ? "Course name" : "e.g. Past exams"} aria-label={`Name of the new ${list}`} />
                <button className="btn" disabled={!typed.trim()}>
                  Add
                </button>
              </div>
              {list === "course" && (
                <div className="row" style={{ gap: 7 }}>
                  {COURSE_COLORS.map((c) => (
                    <button key={c} type="button" className="pass-color" aria-label={`Colour ${c}`} aria-pressed={c === color} style={{ background: c }} onClick={() => setColor(c)} />
                  ))}
                </div>
              )}
            </form>
          )}
        </>
      ) : (
        <>
          {line("course")}
          {line("activity")}
          <div className="pass-cut" />
          <div className="pass-foot">
            <svg width="92" height="22" aria-hidden="true">
              {BARS.map((x, i) => (
                <rect key={x} x={x} width={1 + ((i * 5) % 3) * 0.8} height="22" fill="currentColor" />
              ))}
            </svg>
            <button type="button" className="btn" disabled={busy} onClick={() => onSubmit(cleanJob(job))}>
              {submit}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
