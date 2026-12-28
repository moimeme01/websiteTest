"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BASE_PATH } from "@/config/base-path";
import WeekDeparture, { type Departure } from "@/components/WeekDeparture";
import { PLANE_CLASSES } from "@/config/planes";
import { api } from "@/lib/client";
import { demoDeparture } from "@/lib/recap-demo";
import type { adminOverview, AdminUser } from "@/lib/admin";
import type { AppSettings } from "@/lib/db";
import { fmtAgo, fmtDate, fmtDuration, fmtTime, parseDay, fmtShortDate } from "@/lib/time";

type Props = { me: number; users: AdminUser[]; overview: ReturnType<typeof adminOverview>; app: AppSettings; version: string; now: number };

const LONG_MS = 8 * 3_600_000;
const SIGNUP: Record<AppSettings["signup"], string> = { open: "Anyone", code: "With an invite code", closed: "Nobody" };

export default function AdminView({ me, users, overview, app, version, now }: Props) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [signup, setSignup] = useState(app.signup);
  const [code, setCode] = useState(app.inviteCode);
  const [note, setNote] = useState(app.announcement);
  const [examples, setExamples] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [sure, setSure] = useState("");
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);

  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && router.refresh(), 30_000);
    return () => clearInterval(id);
  }, [router]);

  const real = users.filter((u) => !u.is_demo);
  const demo = users.filter((u) => u.is_demo);
  const list = examples ? users : real;
  const seen = (u: AdminUser, ms: number) => !!u.last_seen_at && now - Date.parse(u.last_seen_at) < ms;
  const running = list.filter((u) => u.running);
  const run = async (fn: () => Promise<string>) => {
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const act = (u: AdminUser, action: string, text: string) =>
    run(async () => {
      const r = await api<{ password?: string }>(`/api/admin/users/${u.id}`, "POST", { action });
      if (r.password) setTemp({ name: u.name, password: r.password });
      setSure("");
      return text;
    });
  /** Actions that hurt need a second click. */
  const twice = (key: string, label: string, fn: () => void) => (
    <button type="button" className={`btn sm ${sure === key ? "danger" : "danger-soft"}`} onClick={() => (sure === key ? fn() : setSure(key))}>
      {sure === key ? "Click again to confirm" : label}
    </button>
  );

  const tiles: [string, string, string][] = [
    ["Accounts", String(real.length), `${real.filter((u) => now - Date.parse(u.created_at) < 7 * 86_400_000).length} new in 7 days`],
    ["Active today", String(real.filter((u) => seen(u, 86_400_000)).length), `${real.filter((u) => seen(u, 7 * 86_400_000)).length} in the last 7 days`],
    ["Studying now", String(real.filter((u) => u.running).length), demo.length ? `plus ${demo.filter((u) => u.running).length} example friends` : "timers running"],
    ["Hours this week", fmtDuration(real.reduce((a, u) => a + u.weekMs, 0), { zero: "0h" }), `${fmtDuration(real.reduce((a, u) => a + u.totalMs, 0), { zero: "0h" })} in total`],
    ["Database", `${overview.sizeMb} MB`, `v${version}, up ${fmtDuration(overview.upMs, { zero: "just now" })}`],
  ];

  return (
    <>
      {msg && (
        <div className={`announce${msg.ok ? "" : " error"}`} role="status">
          {msg.text}
        </div>
      )}
      <div className="tiles">
        {tiles.map(([a, b, c]) => (
          <section key={a} className="card">
            <div className="lbl">{a}</div>
            <div className="big">{b}</div>
            <div className="lbl">{c}</div>
          </section>
        ))}
      </div>

      <div className="split">
        <div className="wide col">
          <section className="card">
            <div className="between wrap">
              <h2>Study hours per day, all accounts</h2>
              <label className="check lbl">
                <input type="checkbox" checked={examples} onChange={(e) => setExamples(e.target.checked)} />
                Include example friends
              </label>
            </div>
            <div style={{ height: 210 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.days.map((d) => ({ ...d, label: fmtShortDate(parseDay(d.key)), hours: Math.round((d.users + (examples ? d.examples : 0)) * 10) / 10 }))} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#eeeeea" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#55554f" }} tickLine={false} axisLine={{ stroke: "#d9d9d4" }} minTickGap={24} />
                  <YAxis tick={{ fontSize: 11, fill: "#55554f" }} tickLine={false} axisLine={false} unit="h" />
                  <Tooltip cursor={{ fill: "#f6efe4" }} formatter={(v) => [`${v}h`, "Studied"]} contentStyle={{ border: "2px solid #1d1d1b", borderRadius: 6, fontSize: 13 }} />
                  <Bar dataKey="hours" fill="#1d1d1b" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="card">
            <h2>Accounts</h2>
            <div className="scroll-x">
              <table className="t">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Last seen</th>
                    <th style={{ textAlign: "right" }}>Week</th>
                    <th style={{ textAlign: "right" }}>Total</th>
                    <th style={{ textAlign: "right" }}>Sessions</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((u) => [
                    <tr key={u.id}>
                      <td>
                        <b>{u.name}</b> {u.role === "admin" && <span className="chip dark">Admin</span>} {!!u.disabled && <span className="chip">Switched off</span>} {!!u.is_demo && <span className="chip">Example</span>}
                        <div className="lbl">
                          @{u.username} · joined {fmtDate(new Date(u.created_at))}
                        </div>
                      </td>
                      <td>{u.running ? <span className="st studying">Timer running</span> : u.last_seen_at ? fmtAgo(new Date(u.last_seen_at)) : "never"}</td>
                      <td className="num" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{fmtDuration(u.weekMs, { zero: "0h" })}</td>
                      <td className="num" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{fmtDuration(u.totalMs, { zero: "0h" })}</td>
                      <td className="num" style={{ textAlign: "right" }}>{u.sessions}</td>
                      <td style={{ textAlign: "right" }}>
                        {u.id === me ? (
                          <span className="lbl">You</span>
                        ) : (
                          <button type="button" className="btn ghost sm" aria-expanded={open === u.id} onClick={() => { setOpen(open === u.id ? null : u.id); setSure(""); }}>
                            Manage
                          </button>
                        )}
                      </td>
                    </tr>,
                    open === u.id && (
                      <tr key={`${u.id}m`} className="sel">
                        <td colSpan={6}>
                          <div className="row wrap" style={{ gap: 8 }}>
                            <span className="lbl">
                              {u.friends} friend{u.friends === 1 ? "" : "s"} · {u.devices} device{u.devices === 1 ? "" : "s"}
                            </span>
                            {!u.is_demo && (
                              <>
                                <button type="button" className="btn ghost sm" onClick={() => act(u, "reset-password", "New temporary password made.")}>Reset password</button>
                                <button type="button" className="btn ghost sm" onClick={() => act(u, "logout", `${u.name} is logged out everywhere.`)}>Log out everywhere</button>
                                {u.running && <button type="button" className="btn ghost sm" onClick={() => act(u, "stop-timer", `Session stopped. ${u.name} can still fill in the details.`)}>Stop timer</button>}
                                <button type="button" className="btn ghost sm" onClick={() => act(u, u.role === "admin" ? "make-user" : "make-admin", u.role === "admin" ? `${u.name} is no longer admin.` : `${u.name} is now admin.`)}>{u.role === "admin" ? "Remove admin" : "Make admin"}</button>
                                {u.disabled ? (
                                  <button type="button" className="btn ghost sm" onClick={() => act(u, "enable", `${u.name} can log in again.`)}>Switch on</button>
                                ) : (
                                  twice(`off${u.id}`, "Switch off", () => act(u, "disable", `${u.name} can no longer log in. Their data is kept.`))
                                )}
                              </>
                            )}
                            {twice(`del${u.id}`, "Delete", () => act(u, "delete", `${u.name} is deleted.`))}
                          </div>
                        </td>
                      </tr>
                    ),
                  ])}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Activity log</h2>
            <div className="log">
              {overview.events.map((e) => (
                <div key={e.id}>
                  <time className="lbl">
                    {fmtShortDate(new Date(e.at))} {fmtTime(new Date(e.at))}
                  </time>
                  <span className={e.kind === "failed login" ? "error" : undefined}>
                    <b>{e.who}</b> {e.detail || (e.kind === "login" ? "logged in" : e.kind)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="side col">
          <section className="card">
            <h2>Running sessions</h2>
            {running.length === 0 ? (
              <p className="lbl" style={{ margin: 0 }}>
                Nobody is studying right now.
              </p>
            ) : (
              running.map((u) => {
                const ms = now - Date.parse(u.running!);
                return (
                  <div key={u.id} className="between req">
                    <span>
                      <b>{u.name}</b>
                      <span className="lbl" style={ms > LONG_MS ? { color: "var(--danger)" } : undefined}>
                        {" "}
                        since {fmtTime(new Date(u.running!))} ({fmtDuration(ms, { zero: "now" })}){ms > LONG_MS && ", maybe forgotten"}
                      </span>
                    </span>
                  </div>
                );
              })
            )}
          </section>

          <form
            className="card col"
            style={{ gap: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => (await api("/api/admin/app", "PUT", { signup, inviteCode: code }), "Saved."));
            }}
          >
            <h2 style={{ margin: 0 }}>New accounts</h2>
            <label className="field">
              Who can create an account
              <select className="in" value={signup} onChange={(e) => setSignup(e.target.value as AppSettings["signup"])}>
                {Object.entries(SIGNUP).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {signup === "code" && (
              <label className="field">
                Invite code
                <input className="in" value={code} maxLength={40} required onChange={(e) => setCode(e.target.value)} />
              </label>
            )}
            <button className="btn" style={{ alignSelf: "flex-start" }}>
              Save
            </button>
          </form>

          <form
            className="card col"
            style={{ gap: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => (await api("/api/admin/app", "PUT", { announcement: note }), note.trim() ? "Everybody sees it on their dashboard." : "Announcement removed."));
            }}
          >
            <h2 style={{ margin: 0 }}>Announcement</h2>
            <label className="field">
              <span className="hint">Shown at the top of everybody&apos;s dashboard. Leave empty for none.</span>
              <textarea className="in" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button className="btn" style={{ alignSelf: "flex-start" }}>
              Publish
            </button>
          </form>

          <DepartureExample />

          <section className="card col" style={{ gap: 10 }}>
            <h2 style={{ margin: 0 }}>Example friends</h2>
            <p className="lbl" style={{ margin: 0 }}>
              {demo.length ? `${demo.length} invented students. They study by themselves and answer in the chat.` : "None at the moment."}
            </p>
            <div className="row wrap" style={{ gap: 8 }}>
              {demo.length ? (
                <>
                  <button type="button" className="btn ghost sm" onClick={() => run(async () => `${(await api<{ name: string }>("/api/admin/demo", "POST", { action: "visit" })).name} is landing at your gate: open your dashboard.`)}>
                    Send one to my gate
                  </button>
                  {twice("demo", "Remove them all", () => run(async () => (await api("/api/admin/demo", "POST", { action: "remove" }), setSure(""), "Example friends removed.")))}
                </>
              ) : (
                <button type="button" className="btn ghost sm" onClick={() => run(async () => (await api("/api/admin/demo", "POST", { action: "add" }), "Example friends are back."))}>
                  Bring them back
                </button>
              )}
            </div>
          </section>

          <section className="card col" style={{ gap: 10 }}>
            <h2 style={{ margin: 0 }}>Backup</h2>
            <p className="lbl" style={{ margin: 0 }}>
              One file with every account. Keep it private: put it back as data/airport.db to restore.
            </p>
            <a className="btn ghost" href={`${BASE_PATH}/api/admin/backup`} style={{ alignSelf: "flex-start" }}>
              Download the database
            </a>
          </section>
        </aside>
      </div>

      {temp && (
        <div className="overlay">
          <div className="dialog small" role="dialog" aria-modal="true" aria-labelledby="temp">
            <h2 id="temp">Temporary password for {temp.name}</h2>
            <code className="temp">{temp.password}</code>
            <p style={{ margin: 0, lineHeight: 1.5 }}>Give it to them yourself. It is shown only once, and they choose their own password when they log in.</p>
            <button type="button" className="btn" onClick={() => setTemp(null)}>
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** The film and recap that open a new week, with invented sessions. */
function DepartureExample() {
  const [level, setLevel] = useState("airliner");
  const [war, setWar] = useState(false);
  const [play, setPlay] = useState<Departure | null>(null);
  const close = useCallback(() => setPlay(null), []);
  return (
    <section className="card col" style={{ gap: 12 }}>
      <h2 style={{ margin: 0 }}>New week departure</h2>
      <p className="lbl" style={{ margin: 0 }}>
        What everybody sees on Monday: last week&apos;s plane leaves and shows the recap. This example uses junk data, new each time, and saves nothing.
      </p>
      <label className="field">
        Plane
        <select className="in" value={level} onChange={(e) => setLevel(e.target.value)}>
          {PLANE_CLASSES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={war} onChange={(e) => setWar(e.target.checked)} />
        Blocus week
      </label>
      <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setPlay(demoDeparture(level, war))}>
        Play the example
      </button>
      {play && <WeekDeparture departure={play} onClose={close} />}
    </section>
  );
}
