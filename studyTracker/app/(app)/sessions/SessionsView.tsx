"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BASE_PATH } from "@/config/base-path";
import type { Session } from "@/lib/data";
import { api, fromLocalInput, toLocalInput } from "@/lib/client";
import { fmtDate, fmtDuration, fmtTime } from "@/lib/time";

type Option = { id: number; name: string; color?: string };
type Filter = { q: string; course: string; from: string; to: string };
type Draft = { id: number | null; course_id: string; activity_id: string; notes: string; start: string; end: string };

const PAGE = 25;

export default function SessionsView({ sessions, courses, activities, filter, page }: { sessions: Session[]; courses: Option[]; activities: Option[]; filter: Filter; page: number }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState(false);

  const pages = Math.max(1, Math.ceil(sessions.length / PAGE));
  const cur = Math.min(page, pages);
  const rows = sessions.slice((cur - 1) * PAGE, cur * PAGE);
  const totalMs = useMemo(() => sessions.reduce((a, s) => a + s.duration_ms, 0), [sessions]);
  const filtered = !!(filter.q || filter.course || filter.from || filter.to);

  const qs = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(filter)) if (v) u.set(k, v);
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return s ? `/sessions?${s}` : "/sessions";
  };

  const toggle = (id: number) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSelected(n);
    setConfirmBulk(false);
  };
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));

  function openEdit(s: Session) {
    setError("");
    setDraft({ id: s.id, course_id: s.course_id ? String(s.course_id) : "", activity_id: s.activity_id ? String(s.activity_id) : "", notes: s.notes, start: toLocalInput(s.start_at), end: toLocalInput(s.end_at!) });
  }
  function openNew() {
    setError("");
    const end = new Date();
    const start = new Date(end.getTime() - 3_600_000);
    setDraft({ id: null, course_id: courses[0] ? String(courses[0].id) : "", activity_id: "", notes: "", start: toLocalInput(start), end: toLocalInput(end) });
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const body = {
        course_id: draft.course_id ? Number(draft.course_id) : null,
        activity_id: draft.activity_id ? Number(draft.activity_id) : null,
        notes: draft.notes,
        start_at: fromLocalInput(draft.start),
        end_at: fromLocalInput(draft.end),
      };
      if (draft.id) await api(`/api/sessions/${draft.id}`, "PATCH", body);
      else await api("/api/sessions", "POST", body);
      setDraft(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(ids: number[]) {
    setBusy(true);
    try {
      await api("/api/sessions", "DELETE", { ids });
      setSelected(new Set());
      setConfirmBulk(false);
      if (draft?.id && ids.includes(draft.id)) setDraft(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="split">
      <div className="wide col">
        <form className="card toolbar" action={`${BASE_PATH}/sessions`} method="get">
          <label className="field">
            Search
            <input className="in" name="q" defaultValue={filter.q} placeholder="Notes, course, activity" />
          </label>
          <label className="field">
            Course
            <select className="in" name="course" defaultValue={filter.course}>
              <option value="">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            From
            <input className="in" type="date" name="from" defaultValue={filter.from} />
          </label>
          <label className="field">
            To
            <input className="in" type="date" name="to" defaultValue={filter.to} />
          </label>
          <button className="btn" type="submit">
            Filter
          </button>
          {filtered && (
            <Link className="btn ghost" href="/sessions">
              Clear
            </Link>
          )}
        </form>

        <section className="card">
          <div className="between wrap" style={{ marginBottom: 12 }}>
            <div className="row wrap">
              <h2 style={{ margin: 0 }}>
                {sessions.length} session{sessions.length === 1 ? "" : "s"}
              </h2>
              <span className="chip">{fmtDuration(totalMs, { zero: "0h" })} total</span>
            </div>
            <div className="row wrap">
              {selected.size > 0 &&
                (confirmBulk ? (
                  <button className="btn danger sm" type="button" disabled={busy} onClick={() => remove([...selected])}>
                    Confirm: delete {selected.size}
                  </button>
                ) : (
                  <button className="btn danger-soft sm" type="button" onClick={() => setConfirmBulk(true)}>
                    Delete {selected.size} selected
                  </button>
                ))}
              <button className="btn ghost sm" type="button" onClick={openNew}>
                + Add session
              </button>
            </div>
          </div>
          {sessions.length === 0 ? (
            <div className="empty">
              <b style={{ color: "var(--ink)" }}>{filtered ? "No session matches these filters" : "No sessions yet"}</b>
              <span>{filtered ? "Try another search or clear the filters." : "Start a session from the top bar, or add a past one by hand."}</span>
            </div>
          ) : (
            <div className="scroll-x">
              <table className="t">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        aria-label="Select all sessions on this page"
                        checked={allOnPage}
                        onChange={() => {
                          const n = new Set(selected);
                          rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id)));
                          setSelected(n);
                        }}
                      />
                    </th>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Course</th>
                    <th>Activity</th>
                    <th>Notes</th>
                    <th style={{ textAlign: "right" }}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className={`click${draft?.id === s.id ? " sel" : ""}`} onClick={() => openEdit(s)}>
                      <td onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select session of ${fmtDate(new Date(s.start_at))}`} checked={selected.has(s.id)} onChange={() => toggle(s.id)} />
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{fmtDate(new Date(s.start_at))}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {fmtTime(new Date(s.start_at))}–{fmtTime(new Date(s.end_at!))}
                      </td>
                      <td>
                        <span className="row" style={{ gap: 6 }}>
                          <span className="swatch" style={{ background: s.course_color ?? "#c4c4bd" }} />
                          {s.course_name ?? "No course"}
                        </span>
                      </td>
                      <td>{s.activity_name ? <span className="chip">{s.activity_name}</span> : <span className="muted">–</span>}</td>
                      <td style={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.notes || <span className="muted">–</span>}</td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {fmtDuration(s.duration_ms)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 && (
            <nav className="pager" aria-label="Pages">
              {cur > 1 && (
                <Link className="btn ghost sm" href={qs(cur - 1)}>
                  Previous
                </Link>
              )}
              <span className="lbl">
                Page {cur} of {pages}
              </span>
              {cur < pages && (
                <Link className="btn ghost sm" href={qs(cur + 1)}>
                  Next
                </Link>
              )}
            </nav>
          )}
        </section>
      </div>

      <aside className="side">
        {draft ? (
          <section className="card strong col" style={{ gap: 14 }}>
            <div className="between">
              <h2 style={{ margin: 0 }}>{draft.id ? "Edit session" : "Add a session"}</h2>
              <button className="btn ghost sm" type="button" onClick={() => setDraft(null)}>
                Close
              </button>
            </div>
            <label className="field">
              Course
              <select className="in" value={draft.course_id} onChange={(e) => setDraft({ ...draft, course_id: e.target.value })}>
                <option value="">No course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Activity
              <select className="in" value={draft.activity_id} onChange={(e) => setDraft({ ...draft, activity_id: e.target.value })}>
                <option value="">No activity</option>
                {activities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Notes
              <textarea className="in" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </label>
            <div className="grid2">
              <label className="field">
                Start
                <input className="in" type="datetime-local" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
              </label>
              <label className="field">
                End
                <input className="in" type="datetime-local" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
              </label>
            </div>
            {draft.start && draft.end && (
              <div className="lbl">Duration: {fmtDuration(Math.max(0, Date.parse(draft.end) - Date.parse(draft.start)), { zero: "0m" })}</div>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="row wrap">
              <button className="btn" type="button" disabled={busy} onClick={save}>
                {draft.id ? "Save changes" : "Add session"}
              </button>
              {draft.id && (
                <button className="btn danger-soft" type="button" disabled={busy} onClick={() => remove([draft.id!])}>
                  Delete
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="card">
            <h2>Session details</h2>
            <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
              Click a row to edit its course, activity, notes or times. Use <b>+ Add session</b> to log time you forgot to track.
            </p>
          </section>
        )}
      </aside>
    </div>
  );
}
