"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTimer } from "./TimerProvider";
import { api, fromLocalInput, toLocalInput } from "@/lib/client";
import { fmtDuration, fmtTime } from "@/lib/time";
import { askWhere } from "./AfterStudy";
import { COURSE_COLORS } from "./colors";

export type Option = { id: number; name: string; color?: string };
export type PlaneStep = { name: string; minHours: number };

type Props = {
  courses: Option[];
  activities: Option[];
  weekMs: number;
  weekStartIso: string;
  planeSteps: PlaneStep[];
};

function className(ms: number, steps: PlaneStep[]) {
  const h = ms / 3_600_000;
  if (h <= 0) return "no plane yet";
  let n = steps[0]?.name ?? "";
  for (const s of steps) if (h >= s.minHours) n = s.name;
  return n;
}

/** The list, plus the chosen one when it is not in it (archived, or created a moment ago). */
const withChosen = <T extends Option>(list: T[], chosen: { id: number | null; name: string } | null | undefined): Option[] =>
  chosen?.id != null && !list.some((x) => x.id === chosen.id) ? [...list, chosen as Option] : list;

export default function EndSessionDialog({ courses: allCourses, activities: allActivities, weekMs, weekStartIso, planeSteps }: Props) {
  const router = useRouter();
  const { timer, act, reload, flying, online, waiting } = useTimer();
  // Wait for the zoom back to the dashboard before asking for the details.
  const open = timer.state === "stopped" && !flying;
  // Chosen on the boarding pass (null when nothing was chosen).
  const job = timer.job ?? null;
  const courses = withChosen(allCourses, job?.course);
  const activities = withChosen(allActivities, job?.activity);

  const [courseId, setCourseId] = useState<number | null>(null);
  const [activityId, setActivityId] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [newCourse, setNewCourse] = useState<string | null>(null);
  const [newColor, setNewColor] = useState(COURSE_COLORS[0]);
  const [newActivity, setNewActivity] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && timer.start_at && timer.end_at) {
      setStart(toLocalInput(timer.start_at));
      setEnd(toLocalInput(timer.end_at));
      setNotes("");
      setActivityId(job?.activity?.id ?? null);
      setNewActivity(null);
      setCourseId(job?.course?.id ?? courses[0]?.id ?? null);
      setNewCourse(courses.length ? null : "");
      setConfirmDiscard(false);
      setError("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // The ids of a new course arrive a little later when the session stopped without connection.
  }, [open, job?.course?.id, job?.activity?.id]);

  const durationMs = timer.elapsed_ms ?? 0;
  const inThisWeek = timer.start_at ? new Date(timer.start_at) >= new Date(weekStartIso) : false;
  const before = weekMs;
  const after = inThisWeek ? weekMs + durationMs : weekMs;
  // The first five courses, with the one from the boarding pass always among them.
  const pills = [...courses].sort((a, b) => Number(b.id === job?.course?.id) - Number(a.id === job?.course?.id)).slice(0, 5);

  if (!open) return null;

  async function save() {
    setError("");
    setSaving(true);
    try {
      let cid = courseId;
      if (newCourse !== null) {
        if (!newCourse.trim()) throw new Error("Give the new course a name, or pick an existing one.");
        cid = (await api<{ id: number }>("/api/courses", "POST", { name: newCourse, color: newColor })).id;
      }
      if (!cid) throw new Error("Pick a course.");
      let aid = activityId;
      if (newActivity !== null && newActivity.trim()) aid = (await api<{ id: number }>("/api/activities", "POST", { name: newActivity })).id;
      await api(`/api/sessions/${timer.id}`, "PATCH", {
        course_id: cid,
        activity_id: aid,
        notes,
        start_at: start ? fromLocalInput(start) : undefined,
        end_at: end ? fromLocalInput(end) : undefined,
        save: true,
      });
      // The times on the form can be changed by hand.
      const moved = (now: string, was: string | null | undefined) => (was && now && now !== toLocalInput(was) ? Date.parse(fromLocalInput(now)) - Date.parse(was) : 0);
      const ms = Math.max(0, durationMs + moved(end, timer.end_at) - moved(start, timer.start_at));
      await reload();
      router.refresh();
      askWhere(ms);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="end-title">
        <div className="between" style={{ alignItems: "flex-start" }}>
          <div>
            <div className="lbl" style={{ color: "var(--accent)", letterSpacing: ".08em", textTransform: "uppercase", fontWeight: 600 }}>
              Session finished
            </div>
            <h2 id="end-title" style={{ font: "700 28px var(--mono)", margin: "4px 0 0" }}>
              {fmtDuration(durationMs)}
            </h2>
            {timer.start_at && timer.end_at && (
              <div className="lbl">
                {fmtTime(new Date(timer.start_at))} → {fmtTime(new Date(timer.end_at))}
              </div>
            )}
          </div>
          {inThisWeek && (
            <div style={{ padding: "10px 12px", background: "#f6efe4", borderRadius: 6, fontSize: 12, lineHeight: 1.5, color: "#5a2c0e" }}>
              This week&apos;s plane grows
              <br />
              <b>
                {fmtDuration(before, { zero: "0h" })} → {fmtDuration(after)}
              </b>
              <br />
              {className(before, planeSteps) !== className(after, planeSteps) ? `Now a ${className(after, planeSteps)}!` : className(after, planeSteps)}
            </div>
          )}
        </div>

        <div className="field">
          Course
          {newCourse === null ? (
            <select className="in" value={courseId ?? ""} onChange={(e) => setCourseId(Number(e.target.value) || null)}>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="row">
              <input className="in" autoFocus placeholder="New course name" value={newCourse} onChange={(e) => setNewCourse(e.target.value)} />
              <div className="row" style={{ gap: 4 }}>
                {COURSE_COLORS.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    onClick={() => setNewColor(c)}
                    style={{ width: 24, height: 24, background: c, border: 0, outline: newColor === c ? "2px solid #1d1d1b" : "none", outlineOffset: 2, cursor: "pointer" }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="pills" style={{ marginTop: -8 }}>
          {pills.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`pill${newCourse === null && courseId === c.id ? " on" : ""}`}
              onClick={() => {
                setNewCourse(null);
                setCourseId(c.id);
              }}
            >
              <span className="swatch" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
          <button type="button" className="pill add" onClick={() => setNewCourse(newCourse === null ? "" : null)}>
            {newCourse === null ? "+ New course" : courses.length ? "Pick existing" : "+ New course"}
          </button>
        </div>

        <div className="field">
          <span>
            Activity <span className="hint">(optional)</span>
          </span>
          {newActivity === null ? (
            <div className="row">
              <select className="in" value={activityId ?? ""} onChange={(e) => setActivityId(Number(e.target.value) || null)}>
                <option value="">None</option>
                {activities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <button type="button" className="btn ghost sm" onClick={() => setNewActivity("")}>
                + New
              </button>
            </div>
          ) : (
            <div className="row">
              <input className="in" placeholder="e.g. Past exams, Theory, Labs" value={newActivity} onChange={(e) => setNewActivity(e.target.value)} />
              <button type="button" className="btn ghost sm" onClick={() => setNewActivity(null)}>
                Cancel
              </button>
            </div>
          )}
        </div>

        <label className="field">
          Notes
          <textarea className="in" placeholder="What did you work on?" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        <div className="grid2">
          <label className="field">
            Start
            <input className="in" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="field">
            End
            <input className="in" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>

        {error && <div className="error">{error}</div>}
        {(!online || waiting > 0) && <div className="lbl">No connection right now. Your hours are safe: you can save as soon as it is back.</div>}

        <div className="between wrap" style={{ alignItems: "center" }}>
          <button
            type="button"
            className="btn ghost"
            style={{ color: "var(--danger)", borderColor: confirmDiscard ? "var(--danger)" : "transparent" }}
            onClick={() => (confirmDiscard ? act("discard").then(() => askWhere(null)) : setConfirmDiscard(true))}
          >
            {confirmDiscard ? "Click again to discard" : "Discard session"}
          </button>
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => act("resume")}>
              Resume timer
            </button>
            <button type="button" className="btn" onClick={save} disabled={saving || waiting > 0 || !timer.id}>
              {saving ? "Saving…" : "Save session"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
