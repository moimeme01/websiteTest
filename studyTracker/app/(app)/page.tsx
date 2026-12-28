import { requireUser } from "@/lib/auth";
import { getAppSettings } from "@/lib/db";
import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import DashboardGate from "@/components/DashboardGate";
import { CourseHoursChart, WeekRadar } from "@/components/Charts";
import { dashboardStats } from "@/lib/stats";
import { fmtAgo, fmtDuration, fmtTime } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Calendar heat: one colour that gets stronger with the hours (relative to the daily goal), in 6 steps. */
function heat(ratio: number) {
  const step = Math.min(6, Math.max(1, Math.ceil(ratio * 5)));
  const pct = [0, 18, 34, 50, 66, 84, 100][step];
  return { background: `color-mix(in srgb, var(--accent) ${pct}%, #f6e3c8)`, color: step >= 4 ? "#fff" : "#5a2a0c" };
}

const H = 3_600_000;

export default async function DashboardPage() {
  const user = await requireUser();
  const uid = user.id;
  const s = dashboardStats(uid);
  const { announcement } = getAppSettings();
  const pct = Math.min(100, Math.round((s.todayMs / Math.max(1, s.goalMs)) * 100));
  const angle = Math.PI * (1 - pct / 100);
  const arcX = 110 + 100 * Math.cos(angle);
  const arcY = 105 - 100 * Math.sin(angle);
  const cur = s.year.current;
  const firstRun = s.recent.length === 0;
  const term = cur ? s.year.terminals[cur.terminal] : null;

  return (
    <>
      <PageHeader title="Dashboard" />
      {announcement && (
        <div className="announce" role="note">
          {announcement}
        </div>
      )}
      <div className="dash">
        {/* Left column */}
        <div className="col">
          <section className="card" style={{ textAlign: "center" }}>
            <svg width="220" height="112" viewBox="0 0 220 112" role="img" aria-label={`${pct}% of daily goal`} style={{ maxWidth: "100%" }}>
              <path d="M10 105 A100 100 0 0 1 210 105" fill="none" stroke="#eeeeea" strokeWidth="10" />
              {pct > 0 && <path d={`M10 105 A100 100 0 0 1 ${arcX.toFixed(1)} ${arcY.toFixed(1)}`} fill="none" stroke="#1d1d1b" strokeWidth="10" />}
            </svg>
            <div style={{ marginTop: -62, display: "flex", flexDirection: "column", gap: 2 }}>
              <span className="lbl">{fmtTime(new Date())}</span>
              <span style={{ font: "700 38px var(--mono)" }}>{fmtDuration(s.todayMs, { zero: "0h" })}</span>
              <span className="lbl">studied today</span>
            </div>
            <div className="bar" style={{ margin: "14px 0 6px" }}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {pct}% of {fmtDuration(s.goalMs)} daily goal
            </div>
            {s.studyDayCount > 1 && s.todayMs > 0 && (
              <div style={{ marginTop: 10, fontSize: 13, color: "var(--ink-2)" }}>
                Today is in the {s.percentile >= 50 ? `top ${100 - s.percentile}%` : `bottom ${s.percentile || 1}%`} of study days ({s.rank}/{s.studyDayCount})
              </div>
            )}
          </section>

          <section className="card">
            <h2>Calendar</h2>
            <div className="cal">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i} className="lbl">
                  {d}
                </span>
              ))}
              {s.calendar.map((c, i) =>
                c ? (
                  <div
                    key={i}
                    className={`c${c.future ? " fut" : ""}${c.today ? " today" : ""}${!c.future && c.ms > 0 ? " on" : ""}`}
                    style={!c.future && c.ms > 0 ? heat(c.ms / Math.max(1, s.goalMs)) : undefined}
                    title={c.future ? undefined : `${fmtHoursShort(c.ms)} studied`}
                  >
                    {c.day}
                    <b>{c.future ? "" : c.ms > 0 ? fmtHoursShort(c.ms) : "-"}</b>
                  </div>
                ) : (
                  <span key={i} />
                ),
              )}
            </div>
          </section>

          <section className="card">
            <div className="between">
              <h2>Sessions</h2>
              <Link href="/sessions" style={{ fontSize: 13 }}>
                See all
              </Link>
            </div>
            <div className="lbl" style={{ margin: "-6px 0 10px" }}>
              {s.todayCount} today
            </div>
            {firstRun ? (
              <div className="empty">
                <b style={{ color: "var(--ink)" }}>No sessions yet</b>
                <span>Press Start session. When you stop, you&apos;ll pick the course and add notes.</span>
              </div>
            ) : (
              s.recent.map((r) => (
                <div key={r.id} className="row" style={{ alignItems: "flex-start", padding: "10px 0", borderTop: "1px solid var(--line-soft)" }}>
                  <span className="swatch" style={{ background: r.course_color ?? "#c4c4bd", marginTop: 4 }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{r.course_name ?? "No course"}</div>
                    <div className="lbl">
                      {r.notes ? `${r.notes} · ` : ""}
                      {fmtAgo(new Date(r.end_at!))}
                    </div>
                    {r.activity_name && (
                      <span className="chip" style={{ marginTop: 4 }}>
                        {r.activity_name}
                      </span>
                    )}
                  </div>
                  <span className="num" style={{ fontSize: 15 }}>
                    {fmtDuration(r.duration_ms)}
                  </span>
                </div>
              ))
            )}
          </section>
        </div>

        {/* Center: airport */}
        <section className="dash-center">
          <div className="row wrap" style={{ justifyContent: "center", gap: 8 }}>
            {cur ? (
              <>
                <span className="chip dark">
                  Week {cur.number} · {cur.range}
                </span>
                <span className="chip">
                  {term?.name} · {cur.month} satellite · Gate {cur.code}
                </span>
                <span className="chip warm">{s.plane.className ? `Ready: ${s.plane.className}${s.plane.modelName ? ` · ${s.plane.modelName}` : ""}` : "Empty gate: study to start the plane"}</span>
              </>
            ) : (
              <span className="chip">No terminal open this week (check the dates in Settings)</span>
            )}
          </div>
          <DashboardGate
            user={user.username}
            baseMs={s.plane.hoursMs}
            classes={s.plane.classes}
            weekKey={s.plane.weekKey}
            weekStartIso={s.plane.weekStartIso}
            status={s.plane.status}
            daysLeft={s.plane.daysLeft}
            gateCode={cur?.code ?? null}
            nextCode={cur ? `${cur.satellite}${cur.gate + 1}` : null}
            war={s.plane.war}
            prev={s.plane.prev}
            departed={s.plane.departed}
          />
          <Link href="/airport" style={{ fontSize: 13 }}>
            See the whole airport
          </Link>
          {firstRun && (
            <p style={{ textAlign: "center", maxWidth: 460, margin: 0, color: "var(--ink-2)", lineHeight: 1.5 }}>
              This is gate {cur?.code ?? "A1"}. Start a session and the hangar starts assembling a plane, one piece for every hour you study. Every Monday a new gate opens.
            </p>
          )}
        </section>

        {/* Right column */}
        <div className="col">
          {firstRun && (
            <section className="card strong">
              <h2>Welcome aboard</h2>
              <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8, lineHeight: 1.4 }}>
                <li>
                  <Link href="/courses">Add your courses</Link> (or create them when you save a session)
                </li>
                <li>
                  <Link href="/settings">Set your goals and terminal dates</Link>
                </li>
                <li>Start your first session</li>
              </ol>
            </section>
          )}
          <section className="card">
            <h2>Study days</h2>
            <div className="grid2">
              <div>
                <div className="lbl">Daily average</div>
                <div className="big">{fmtDuration(s.dailyAvgMs, { zero: "–" })}</div>
              </div>
              <div>
                <div className="lbl">Session average</div>
                <div className="big">{fmtDuration(s.sessionAvgMs, { zero: "–" })}</div>
              </div>
              <div>
                <div className="lbl">Week</div>
                <div className="big">{fmtDuration(s.weekMs, { zero: "0h" })}</div>
                <div className="bar">
                  <span style={{ width: `${Math.min(100, (s.weekMs / s.weeklyGoalMs) * 100)}%` }} />
                </div>
                <div className="lbl" style={{ textAlign: "right" }}>
                  {Math.round(s.weeklyGoalMs / H)}h
                </div>
              </div>
              <div>
                <div className="lbl">Month</div>
                <div className="big">{fmtDuration(s.monthMs, { zero: "0h" })}</div>
                <div className="bar">
                  <span style={{ width: `${Math.min(100, (s.monthMs / s.monthlyGoalMs) * 100)}%` }} />
                </div>
                <div className="lbl" style={{ textAlign: "right" }}>
                  {Math.round(s.monthlyGoalMs / H)}h
                </div>
              </div>
            </div>
          </section>
          <section className="card">
            <div className="between">
              <h2>Courses (this week)</h2>
              <Link href="/courses" style={{ fontSize: 13 }}>
                Open
              </Link>
            </div>
            <CourseHoursChart data={s.courses.map((c) => ({ name: c.name, hours: c.hours, color: c.color }))} />
          </section>
          <section className="card">
            <div className="between">
              <h2>Streak</h2>
              <span className="lbl">
                {s.streak} day{s.streak === 1 ? "" : "s"} streak
              </span>
            </div>
            <div className="between" style={{ gap: 4 }}>
              {s.lastDays.map((d, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                  <span className="lbl">{d.label}</span>
                  <Ring ratio={d.ratio} label={fmtHoursShort(d.ms)} />
                </div>
              ))}
            </div>
          </section>
          <section className="card">
            <h2>Weekly activity</h2>
            <WeekRadar data={s.weekly} />
          </section>
        </div>
      </div>
    </>
  );
}

function fmtHoursShort(ms: number) {
  const h = ms / H;
  if (h <= 0) return "0h";
  if (h < 1) return `${Math.round(h * 60)}m`;
  return `${Math.round(h)}h`;
}

function Ring({ ratio, label }: { ratio: number; label: string }) {
  const r = 19;
  const c = 2 * Math.PI * r;
  return (
    <svg width="40" height="40" viewBox="0 0 48 48" role="img" aria-label={label}>
      <circle cx="24" cy="24" r={r} fill="none" stroke="#eeeeea" strokeWidth="4" />
      <circle cx="24" cy="24" r={r} fill="none" stroke={ratio >= 1 ? "#2f9e62" : "#1d1d1b"} strokeWidth="4" strokeDasharray={`${c * ratio} ${c}`} transform="rotate(-90 24 24)" />
      <text x="24" y="28" textAnchor="middle" style={{ font: "700 12px var(--mono)" }}>
        {label}
      </text>
    </svg>
  );
}
