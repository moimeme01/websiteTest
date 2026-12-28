"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CourseHoursChart, Sparkline, UsageDonut } from "@/components/Charts";
import { COURSE_COLORS } from "@/components/colors";
import { api } from "@/lib/client";
import { Count } from "@/components/Motion";

type C = { id: number; name: string; color: string; archived: number; ms: number; sessions: number };
type A = { id: number; name: string; ms: number; uses: number; spark: number[] };

export default function CoursesView({ courses, activities, totalUses }: { courses: C[]; activities: A[]; totalUses: number }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(COURSE_COLORS[courses.length % COURSE_COLORS.length]);
  const [editing, setEditing] = useState<{ id: number; name: string; color: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [newAct, setNewAct] = useState("");
  const [editAct, setEditAct] = useState<{ id: number; name: string } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const active = courses.filter((c) => !c.archived);
  const archived = courses.filter((c) => c.archived);
  const list = showArchived ? courses : active;

  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="split">
        <section className="card wide">
          <div className="between wrap">
            <h2>Courses</h2>
            {archived.length > 0 && (
              <label className="row lbl" style={{ gap: 6 }}>
                <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived ({archived.length})
              </label>
            )}
          </div>
          <form
            className="toolbar"
            style={{ marginBottom: 16 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              run(async () => {
                await api("/api/courses", "POST", { name: newName.trim(), color: newColor });
                setNewName("");
                setNewColor(COURSE_COLORS[(courses.length + 1) % COURSE_COLORS.length]);
              });
            }}
          >
            <label className="field">
              New course
              <input className="in" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Thermodynamics" />
            </label>
            <Swatches value={newColor} onChange={setNewColor} />
            <button className="btn" type="submit" disabled={busy || !newName.trim()}>
              Add course
            </button>
          </form>
          {list.length === 0 ? (
            <div className="empty">
              <b style={{ color: "var(--ink)" }}>No courses yet</b>
              <span>Add one above, or create it when you save your first session.</span>
            </div>
          ) : (
            <div className="scroll-x">
              <table className="t">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th style={{ textAlign: "right" }}>Total</th>
                    <th style={{ textAlign: "right" }}>Sessions</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) =>
                    editing?.id === c.id ? (
                      <tr key={c.id} className="sel">
                        <td colSpan={4}>
                          <div className="toolbar">
                            <label className="field">
                              Name
                              <input className="in" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                            </label>
                            <Swatches value={editing.color} onChange={(color) => setEditing({ ...editing, color })} />
                            <button className="btn sm" type="button" disabled={busy} onClick={() => run(async () => { await api(`/api/courses/${c.id}`, "PATCH", { name: editing.name, color: editing.color }); setEditing(null); })}>
                              Save
                            </button>
                            <button className="btn ghost sm" type="button" onClick={() => setEditing(null)}>
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr key={c.id} style={{ opacity: c.archived ? 0.6 : 1 }}>
                        <td>
                          <span className="row" style={{ gap: 8 }}>
                            <span className="swatch" style={{ background: c.color, width: 14, height: 14 }} />
                            {c.name}
                            {c.archived ? <span className="chip">archived</span> : null}
                          </span>
                        </td>
                        <td className="num" style={{ textAlign: "right" }}>
                          <Count value={c.ms} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Count unit="number" value={c.sessions} />
                        </td>
                        <td>
                          <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                            <button className="btn ghost sm" type="button" onClick={() => setEditing({ id: c.id, name: c.name, color: c.color })}>
                              Edit
                            </button>
                            <button className="btn ghost sm" type="button" disabled={busy} onClick={() => run(() => api(`/api/courses/${c.id}`, "PATCH", { archived: c.archived ? 0 : 1 }))}>
                              {c.archived ? "Restore" : "Archive"}
                            </button>
                            {confirmDel === `c${c.id}` ? (
                              <button className="btn danger sm" type="button" disabled={busy} onClick={() => run(async () => { await api(`/api/courses/${c.id}`, "DELETE"); setConfirmDel(null); })}>
                                Confirm
                              </button>
                            ) : (
                              <button className="btn danger-soft sm" type="button" title={c.sessions ? "Its sessions are kept, without a course" : undefined} onClick={() => setConfirmDel(`c${c.id}`)}>
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card side">
          <h2>Total hours by course</h2>
          <CourseHoursChart data={active.map((c) => ({ name: c.name, hours: Math.round((c.ms / 36e5) * 10) / 10, color: c.color }))} height={240} />
        </section>
      </div>

      <div className="split">
        <section className="card wide">
          <h2>Activities</h2>
          <form
            className="toolbar"
            style={{ marginBottom: 16 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!newAct.trim()) return;
              run(async () => {
                await api("/api/activities", "POST", { name: newAct.trim() });
                setNewAct("");
              });
            }}
          >
            <label className="field">
              New activity
              <input className="in" value={newAct} onChange={(e) => setNewAct(e.target.value)} placeholder="e.g. Exercises, Reading, Revision" />
            </label>
            <button className="btn" type="submit" disabled={busy || !newAct.trim()}>
              Add activity
            </button>
          </form>
          {activities.length === 0 ? (
            <div className="empty">
              <b style={{ color: "var(--ink)" }}>No activities yet</b>
              <span>Activities describe how you studied: reading, exercises, past exams…</span>
            </div>
          ) : (
            <div className="scroll-x">
              <table className="t">
                <thead>
                  <tr>
                    <th>Activity</th>
                    <th style={{ textAlign: "right" }}>Total</th>
                    <th style={{ textAlign: "right" }}>Uses</th>
                    <th>Last 8 weeks</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {activities.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {editAct?.id === a.id ? (
                          <input className="in" aria-label="Activity name" value={editAct.name} onChange={(e) => setEditAct({ ...editAct, name: e.target.value })} />
                        ) : (
                          a.name
                        )}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        <Count value={a.ms} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <Count unit="number" value={a.uses} />
                      </td>
                      <td style={{ width: 120 }}>
                        <Sparkline data={a.spark} />
                      </td>
                      <td>
                        <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                          {editAct?.id === a.id ? (
                            <>
                              <button className="btn sm" type="button" disabled={busy} onClick={() => run(async () => { await api(`/api/activities/${a.id}`, "PATCH", { name: editAct.name }); setEditAct(null); })}>
                                Save
                              </button>
                              <button className="btn ghost sm" type="button" onClick={() => setEditAct(null)}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button className="btn ghost sm" type="button" onClick={() => setEditAct({ id: a.id, name: a.name })}>
                              Rename
                            </button>
                          )}
                          {confirmDel === `a${a.id}` ? (
                            <button className="btn danger sm" type="button" disabled={busy} onClick={() => run(async () => { await api(`/api/activities/${a.id}`, "DELETE"); setConfirmDel(null); })}>
                              Confirm
                            </button>
                          ) : (
                            <button className="btn danger-soft sm" type="button" onClick={() => setConfirmDel(`a${a.id}`)}>
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card side">
          <h2>Activity usage</h2>
          {totalUses > 0 ? <UsageDonut data={activities.filter((a) => a.uses > 0).map((a) => ({ name: a.name, value: a.uses }))} total={totalUses} /> : <div className="empty">No activity used yet</div>}
        </section>
      </div>
    </>
  );
}

function Swatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour" className="row" style={{ gap: 4, minHeight: 44 }}>
      {COURSE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Colour ${c}`}
          onClick={() => onChange(c)}
          style={{ width: 26, height: 26, background: c, border: value === c ? "3px solid #1d1d1b" : "2px solid #fff", outline: "1px solid #d9d9d4", cursor: "pointer", padding: 0 }}
        />
      ))}
    </div>
  );
}
