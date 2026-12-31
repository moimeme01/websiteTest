"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BASE_PATH } from "@/config/base-path";
import type { SchoolYear, Settings } from "@/lib/data";
import { api } from "@/lib/client";
import Session from "./Session";
import Account, { type AccountInfo } from "./Account";
import FlagPreview, { FlagIcon } from "@/components/FlagPreview";
import PlaneThumb from "@/components/PlaneThumb";
import { HOLIDAY_MODELS, PLANE_MODELS, WAR_MODELS, type PlaneModel } from "@/config/plane-models";
import { holidayFor, seasonOf, type HolidayPeriod } from "@/lib/holiday";
import PaintShop from "@/components/PaintShop";
import { lookOf, paintOf, seedOf } from "@/lib/paint";
import { dayKey, weekStart } from "@/lib/time";
import { DEFAULT_BRANCHES, warFor, warPeriods, type BlocusPeriod } from "@/lib/war";

type Props = {
  account: AccountInfo;
  settings: Settings;
  classes: { id: string; name: string; minHours: number }[];
  terminalNames: string[];
  weekEnded: boolean;
};

const TABS = ["Profile", "Account", "Session", "Airport", "Hangar", "Data"] as const;

export default function SettingsView({ account, settings, classes, terminalNames, weekEnded }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Profile");
  // Open a tab from a link such as /settings?tab=Hangar.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && (TABS as readonly string[]).includes(t)) setTab(t as (typeof TABS)[number]);
  }, []);
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Settings sections" style={{ maxWidth: 760 }}>
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Profile" && <Profile settings={settings} />}
      {tab === "Account" && <Account account={account} settings={settings} />}
      {tab === "Session" && <Session settings={settings} />}
      {tab === "Airport" && <Airport settings={settings} classes={classes} terminalNames={terminalNames} weekEnded={weekEnded} />}
      {tab === "Hangar" && <><MyPaint settings={settings} /><Hangar classes={classes} blocus={warPeriods(settings)} /></>}
      {tab === "Data" && <Data />}
    </>
  );
}

export function useSave() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, okMsg = "Saved") => {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      await fn();
      setMsg(okMsg);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const status = (
    <span role="status" style={{ fontSize: 13 }}>
      {msg && <span style={{ color: "var(--ok)" }}>{msg}</span>}
      {error && <span className="error">{error}</span>}
    </span>
  );
  return { run, busy, status };
}

function Profile({ settings }: { settings: Settings }) {
  const [name, setName] = useState(settings.name);
  const [daily, setDaily] = useState(settings.dailyGoalMin);
  const [weekly, setWeekly] = useState(settings.weeklyGoalH);
  const { run, busy, status } = useSave();
  const h = Math.floor(daily / 60);
  const m = daily % 60;
  return (
    <section className="card col" style={{ maxWidth: 560, gap: 18 }}>
      <label className="field">
        Your name
        <span className="hint">Shown in the side menu and to your friends.</span>
        <input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Thibault" />
      </label>
      <div className="field">
        Daily goal
        <span className="hint">The dashboard gauge and the streak rings use it.</span>
        <div className="row">
          <button className="icon-btn" type="button" aria-label="Decrease daily goal by 15 minutes" onClick={() => setDaily(Math.max(15, daily - 15))}>
            −
          </button>
          <span className="big" style={{ minWidth: 110, textAlign: "center" }} aria-live="polite">
            {h}h{m ? String(m).padStart(2, "0") : ""}
          </span>
          <button className="icon-btn" type="button" aria-label="Increase daily goal by 15 minutes" onClick={() => setDaily(Math.min(24 * 60, daily + 15))}>
            +
          </button>
        </div>
      </div>
      <label className="field">
        Weekly goal (hours)
        <span className="hint">Shown on the dashboard. The monthly goal is worked out from it.</span>
        <input className="in" type="number" min={1} max={120} value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} style={{ maxWidth: 140 }} />
      </label>
      <div className="row">
        <button className="btn" type="button" disabled={busy} onClick={() => run(() => api("/api/settings", "PUT", { name: name.trim(), dailyGoalMin: daily, weeklyGoalH: Math.max(1, weekly || 1) }))}>
          Save profile
        </button>
        {status}
      </div>
      <div className="field">
        Tour of the app
        <span className="hint">The short tour new accounts see on their first visit.</span>
        <div>
          <Link className="btn ghost sm" href="/?tour=1">
            Show the tour
          </Link>
        </div>
      </div>
    </section>
  );
}

function Airport({ settings, classes, terminalNames, weekEnded }: Omit<Props, "settings" | "account"> & { settings: Settings }) {
  const [years, setYears] = useState<SchoolYear[]>(settings.schoolYears);
  const [thr, setThr] = useState<Record<string, number>>(Object.fromEntries(classes.map((c) => [c.id, settings.planeThresholds[c.id] ?? c.minHours])));
  const [confirmEnd, setConfirmEnd] = useState(false);
  const years$ = useSave();
  const thr$ = useSave();
  const end$ = useSave();

  const setDate = (yi: number, ti: number, k: "start" | "end", v: string) => {
    const n = years.map((y) => ({ ...y, terminals: y.terminals.map((t) => ({ ...t })) }));
    n[yi].terminals[ti][k] = v;
    setYears(n);
  };
  const addYear = () => {
    const last = years[years.length - 1];
    const startY = Number(last.id.slice(0, 4)) + 1;
    const shift = (d: string) => `${Number(d.slice(0, 4)) + 1}${d.slice(4)}`;
    setYears([...years, { id: `${startY}-${String((startY + 1) % 100).padStart(2, "0")}`, label: `${startY}–${String((startY + 1) % 100).padStart(2, "0")}`, terminals: last.terminals.map((t) => ({ start: shift(t.start), end: shift(t.end) })) }]);
  };
  const thrValid = classes.every((c, i) => i === 0 || thr[c.id] > thr[classes[i - 1].id]);

  return (
    <div className="col">
      <section className="card">
        <h2>School years &amp; terminals</h2>
        <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
          One island per school year. Each terminal covers a period, each month becomes a satellite, and each week (Monday 00:00 to Sunday 23:59) becomes a gate. A week belongs to the terminal and month of its Monday.
        </p>
        <div className="scroll-x">
          <table className="t">
            <thead>
              <tr>
                <th>Year</th>
                {terminalNames.map((n) => (
                  <th key={n}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {years.map((y, yi) => (
                <tr key={y.id}>
                  <th scope="row" className="num">
                    {y.label}
                  </th>
                  {y.terminals.map((t, ti) => (
                    <td key={ti}>
                      <div className="row" style={{ gap: 4 }}>
                        <input className="in" type="date" aria-label={`${y.label} ${terminalNames[ti]} start`} value={t.start} onChange={(e) => setDate(yi, ti, "start", e.target.value)} style={{ minWidth: 140 }} />
                        <span aria-hidden="true">→</span>
                        <input className="in" type="date" aria-label={`${y.label} ${terminalNames[ti]} end`} value={t.end} onChange={(e) => setDate(yi, ti, "end", e.target.value)} style={{ minWidth: 140 }} />
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row wrap" style={{ marginTop: 14 }}>
          <button className="btn ghost" type="button" onClick={addYear}>
            + Add next school year
          </button>
          <button
            className="btn"
            type="button"
            disabled={years$.busy}
            onClick={() =>
              years$.run(async () => {
                for (const y of years) for (const t of y.terminals) if (!t.start || !t.end || t.end < t.start) throw new Error(`Check the dates of ${y.label}: each end must be after its start.`);
                await api("/api/settings", "PUT", { schoolYears: years });
              })
            }
          >
            Save dates
          </button>
          {years$.status}
        </div>
      </section>

      <section className="card">
        <h2>Plane classes</h2>
        <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
          Hours needed in a week to reach each plane. The defaults live in <code>config/planes.ts</code>; values here override them.
        </p>
        <div className="stat-grid">
          {classes.map((c, i) => (
            <label key={c.id} className="field">
              {c.name}
              <span className="hint">default {c.minHours}h</span>
              <input className="in" type="number" min={0} step={0.5} disabled={i === 0} value={thr[c.id]} onChange={(e) => setThr({ ...thr, [c.id]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        {!thrValid && <p className="error">Each class must need more hours than the one before.</p>}
        <div className="row wrap" style={{ marginTop: 14 }}>
          <button className="btn" type="button" disabled={thr$.busy || !thrValid} onClick={() => thr$.run(() => api("/api/settings", "PUT", { planeThresholds: Object.fromEntries(classes.filter((c) => thr[c.id] !== c.minHours).map((c) => [c.id, thr[c.id]])) }))}>
            Save thresholds
          </button>
          <button className="btn ghost" type="button" onClick={() => setThr(Object.fromEntries(classes.map((c) => [c.id, c.minHours])))}>
            Reset to defaults
          </button>
          {thr$.status}
        </div>
      </section>

      <Holidays settings={settings} />

      <Blocus settings={settings} />

      <section className="card">
        <h2>End this week early</h2>
        <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
          The plane at this week&apos;s gate takes off now, at its current size. Sessions saved later this week no longer count for it. This cannot be undone.
        </p>
        <div className="row wrap">
          {weekEnded ? (
            <span className="chip ok">This week already ended early</span>
          ) : confirmEnd ? (
            <>
              <button className="btn danger" type="button" disabled={end$.busy} onClick={() => end$.run(() => api("/api/end-week", "POST"), "Week closed. Your plane has departed.")}>
                Yes, end the week now
              </button>
              <button className="btn ghost" type="button" onClick={() => setConfirmEnd(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button className="btn danger-soft" type="button" onClick={() => setConfirmEnd(true)}>
              End week early
            </button>
          )}
          {end$.status}
        </div>
      </section>
    </div>
  );
}

function Data() {
  const [confirm, setConfirm] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const restore$ = useSave();
  const wipe$ = useSave();
  return (
    <div className="col" style={{ maxWidth: 720 }}>
      <section className="card">
        <h2>Export</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          Download all your sessions. JSON is a full backup you can restore later.
        </p>
        <div className="row wrap">
          <a className="btn ghost" href={`${BASE_PATH}/api/export?format=csv`} download>
            Export sessions (CSV)
          </a>
          <a className="btn ghost" href={`${BASE_PATH}/api/export?format=json`} download>
            Full backup (JSON)
          </a>
        </div>
      </section>
      <section className="card">
        <h2>Restore a backup</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          Replaces everything in your account with the contents of a JSON backup.
        </p>
        <div className="row wrap">
          <input className="in" type="file" accept="application/json,.json" aria-label="Backup file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ maxWidth: 340 }} />
          <button className="btn" type="button" disabled={!file || restore$.busy} onClick={() => restore$.run(async () => api("/api/import", "POST", JSON.parse(await file!.text())), "Backup restored")}>
            Restore
          </button>
          {restore$.status}
        </div>
      </section>
      <section className="card" style={{ borderColor: "var(--danger)" }}>
        <h2 style={{ color: "var(--danger)" }}>Delete all my data</h2>
        <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
          Deletes every session, course, activity and setting of your account. Your account and your friends stay. Your island goes back to empty foundations. Export a backup first. Type <b>DELETE</b> to confirm.
        </p>
        <div className="row wrap">
          <input className="in" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type DELETE to confirm" placeholder="DELETE" style={{ maxWidth: 200 }} />
          <button className="btn danger" type="button" disabled={confirm !== "DELETE" || wipe$.busy} onClick={() => wipe$.run(async () => { await api("/api/wipe", "POST", { confirm }); setConfirm(""); }, "All data deleted")}>
            Delete everything
          </button>
          {wipe$.status}
        </div>
      </section>
    </div>
  );
}

const ENGINE_TEXT: Record<PlaneModel["engines"]["kind"], string> = {
  "nose-prop": "single propeller",
  "wing-prop": "twin turboprop",
  "wing-jet": "wing jets",
  "rear-jet": "rear jets",
  internal: "jet in the body",
};

/** The paint of my planes. */
function MyPaint({ settings }: { settings: Settings }) {
  const [open, setOpen] = useState(false);
  const week = dayKey(weekStart(new Date()));
  const paint = paintOf(week, settings.paints);
  const war = warFor(week, warPeriods(settings));
  return (
    <section className="card">
      <div className="between wrap" style={{ alignItems: "center" }}>
        <div className="row" style={{ gap: 18 }}>
          <div style={{ width: 170 }}>
            <PlaneThumb close model="a320" seed={seedOf(week, paint)} alt="" />
          </div>
          <div>
            <h2 style={{ marginBottom: 4 }}>Your paint</h2>
            <span className="lbl">{paint ? lookOf(paint).name : "A random airline every week"}</span>
          </div>
        </div>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          Paint your plane
        </button>
      </div>
      {open && <PaintShop paint={paint} model={null} note={war ? "Your airport is at war: this week's plane keeps its army paint. Your colours come back after it." : null} onClose={() => setOpen(false)} />}
    </section>
  );
}

/** Every plane model in the game, by class, so you can see what each level brings. */
function Hangar({ classes, blocus }: { classes: { id: string; name: string; minHours: number }[]; blocus: BlocusPeriod[] }) {
  const total = classes.reduce((n, c) => n + (PLANE_MODELS[c.id]?.length ?? 0), 0);
  const warTotal = classes.reduce((n, c) => n + (WAR_MODELS[c.id]?.length ?? 0), 0);
  // Cycle the branches so every paint scheme shows.
  const branchList = blocus[0]?.branches.length ? blocus[0].branches : DEFAULT_BRANCHES;
  const war = blocus[0] ? { period: blocus[0].name, country: blocus[0].country, branch: blocus[0].branches[0] ?? "Air Force", week: 1, colors: blocus[0].colors, stripes: blocus[0].stripes } : null;
  return (
    <section className="card">
      <div className="between wrap">
        <h2>Hangar</h2>
        <span className="lbl">All {total} plane models</span>
      </div>
      <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
        Each week you get one of the models of the class you reach, in the colours you chose, or in a random airline livery. The Airport page shows the ones you already have.
      </p>
      <div className="col" style={{ gap: 14 }}>
        {classes.map((c, ci) => (
          <div key={c.id}>
            <div className="row" style={{ marginBottom: 6 }}>
              <b className="num">Level {ci + 1}</b>
              <span className="lbl">
                {c.name} · {c.minHours > 0 ? `${c.minHours}h+` : "> 0h"} · {PLANE_MODELS[c.id]?.length ?? 0} models
              </span>
            </div>
            <div className="hangar">
              {(PLANE_MODELS[c.id] ?? []).map((m) => (
                <figure key={m.id} className="hangar-slot got">
                  <PlaneThumb model={m.id} seed={`settings-${m.id}`} alt={m.name} />
                  <figcaption>
                    {m.name}
                    <span className="lbl">
                      {m.engines.count} × {ENGINE_TEXT[m.engines.kind]}
                      {m.doubleDeck ? " · double deck" : m.hump ? " · upper deck" : ""}
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="between wrap war-head">
        <h2>
          War mode hangar <span className="chip war">War mode</span>
        </h2>
        <span className="lbl">All {warTotal} military models</span>
      </div>
      <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
        During a blocus (Settings → Airport), each week gets a military plane of the level you reach instead, painted for that week&apos;s army branch.
      </p>
      <div className="col" style={{ gap: 14 }}>
        {classes.map((c, ci) => (
          <div key={c.id}>
            <div className="row" style={{ marginBottom: 6 }}>
              <b className="num">Level {ci + 1}</b>
              <span className="lbl">
                {c.name} level · {c.minHours > 0 ? `${c.minHours}h+` : "> 0h"} · {WAR_MODELS[c.id]?.length ?? 0} models
              </span>
            </div>
            <div className="hangar">
              {(WAR_MODELS[c.id] ?? []).map((m, mi) => (
                <figure key={m.id} className="hangar-slot got war">
                  <span className="chip war tag">War mode</span>
                  <PlaneThumb model={m.id} seed={`settings-${m.id}`} alt={`${m.name} (war mode)`} war={war && { ...war, branch: branchList[mi % branchList.length] }} />
                  <figcaption>
                    {m.name}
                    <span className="lbl">
                      {m.engines.count} × {ENGINE_TEXT[m.engines.kind]}
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Mondays (yyyy-mm-dd) of the weeks touched by a period. */
function periodWeeks(p: { start: string; end: string }) {
  if (!p.start || !p.end || p.end < p.start) return [];
  const d = new Date(`${p.start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const out: string[] = [];
  while (d.toISOString().slice(0, 10) <= p.end && out.length < 30) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 7);
  }
  return out;
}

const fmtDay = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function Holidays({ settings }: { settings: Settings }) {
  const [list, setList] = useState<HolidayPeriod[]>(settings.holidays ?? []);
  const save$ = useSave();
  const upd = (i: number, patch: Partial<HolidayPeriod>) => setList(list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const add = () => {
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const start = iso(new Date());
    setList([...list, { id: `h${Date.now()}`, name: seasonOf(start) === "summer" ? "Summer holidays" : "Winter holidays", start, end: iso(new Date(Date.now() + 13 * 86_400_000)) }]);
  };
  return (
    <section className="card">
      <h2>Holiday periods</h2>
      <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
        Holiday weeks are normal weeks: same gate, and your hours count as always. Only when you don&apos;t study at all during one, a plane made for the holidays takes the gate instead of a wreck.
      </p>
      <div className="row wrap holiday-planes">
        {(["winter", "summer"] as const).map((k) => (
          <figure key={k} className="hangar-slot got">
            <PlaneThumb model={HOLIDAY_MODELS[k].id} seed="settings" alt={HOLIDAY_MODELS[k].name} />
            <figcaption>
              {HOLIDAY_MODELS[k].name}
              <span className="lbl">{k === "winter" ? "October to March" : "April to September"}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {list.length === 0 && <p className="lbl">No holidays yet.</p>}
      <div className="col" style={{ gap: 12 }}>
        {list.map((p, i) => {
          const weeks = periodWeeks(p);
          const planes = [...new Set(weeks.map((w) => HOLIDAY_MODELS[holidayFor(w, [p])?.season ?? "winter"].name))];
          return (
            <div key={p.id} className="blocus-card">
              <div className="row wrap" style={{ gap: 10 }}>
                <label className="field" style={{ flex: "1 1 180px" }}>
                  Name
                  <input className="in" value={p.name} maxLength={60} onChange={(e) => upd(i, { name: e.target.value })} />
                </label>
                <label className="field">
                  From
                  <input className="in" type="date" value={p.start} onChange={(e) => upd(i, { start: e.target.value })} />
                </label>
                <label className="field">
                  To
                  <input className="in" type="date" value={p.end} onChange={(e) => upd(i, { end: e.target.value })} />
                </label>
              </div>
              <div className="between wrap" style={{ marginTop: 8, alignItems: "center" }}>
                <span className="lbl">
                  {weeks.length > 0 && (
                    <>
                      {weeks.length} {weeks.length === 1 ? "week" : "weeks"}, from Monday {fmtDay(weeks[0])} · {planes.join(", then ")}
                    </>
                  )}
                </span>
                <button className="btn ghost sm" type="button" onClick={() => setList(list.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="row wrap" style={{ marginTop: 14 }}>
        <button className="btn ghost" type="button" onClick={add} disabled={list.length >= 20}>
          + Add holidays
        </button>
        <button
          className="btn"
          type="button"
          disabled={save$.busy}
          onClick={() =>
            save$.run(async () => {
              for (const p of list) if (!p.start || !p.end || p.end < p.start) throw new Error(`Check the dates of "${p.name}": the end must be after the start.`);
              const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
              for (let j = 1; j < sorted.length; j++) if (sorted[j].start <= sorted[j - 1].end) throw new Error(`"${sorted[j - 1].name}" and "${sorted[j].name}" overlap.`);
              await api("/api/settings", "PUT", { holidays: sorted });
            })
          }
        >
          Save holidays
        </button>
        {save$.status}
      </div>
    </section>
  );
}

function Blocus({ settings }: { settings: Settings }) {
  const [list, setList] = useState<BlocusPeriod[]>(settings.blocus ?? []);
  const save$ = useSave();
  const past$ = useSave();
  const past = settings.blocusPast ?? [];
  const upd = (i: number, patch: Partial<BlocusPeriod>) => setList(list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const add = () => {
    const today = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const end = new Date(today.getTime() + 27 * 86_400_000);
    setList([...list, { id: `b${Date.now()}`, name: `Blocus ${list.length + 1}`, start: iso(today), end: iso(end), country: list[0]?.country ?? "Belgium", colors: list[0]?.colors ?? ["#1d1d1b", "#f4c430", "#c8372d"], stripes: list[0]?.stripes ?? "v", branches: [...DEFAULT_BRANCHES] }]);
  };
  const fmt = (k: string) => new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <section className="card war-settings">
      <h2>Blocus periods (war mode)</h2>
      <p className="muted" style={{ marginTop: -4, lineHeight: 1.5 }}>
        During a blocus the airport goes to war: planes become military planes of your level, the crews wear uniforms, and each week flies for a different branch of your army. Pick the branches now, one per week, in order. After the blocus, the planes and gates of those weeks stay military.
      </p>
      {list.length === 0 && <p className="lbl">No blocus yet.</p>}
      <div className="col" style={{ gap: 16 }}>
        {list.map((p, i) => {
          const weeks = periodWeeks(p);
          const branches = p.branches.map((b) => b.trim()).filter(Boolean);
          return (
            <div key={p.id} className="blocus-card">
              <div className="row wrap" style={{ gap: 10 }}>
                <label className="field" style={{ flex: "1 1 180px" }}>
                  Name
                  <input className="in" value={p.name} onChange={(e) => upd(i, { name: e.target.value })} />
                </label>
                <label className="field">
                  From
                  <input className="in" type="date" value={p.start} onChange={(e) => upd(i, { start: e.target.value })} />
                </label>
                <label className="field">
                  To
                  <input className="in" type="date" value={p.end} onChange={(e) => upd(i, { end: e.target.value })} />
                </label>
              </div>
              <div className="row wrap" style={{ gap: 10, marginTop: 8 }}>
                <label className="field" style={{ flex: "1 1 180px" }}>
                  Country
                  <input className="in" value={p.country} onChange={(e) => upd(i, { country: e.target.value })} />
                </label>
              </div>
              <div className="flag-edit">
                <div className="col" style={{ gap: 12 }}>
                  <div className="field">
                    {p.stripes === "h" ? "Flag colours, from the top" : "Flag colours, from the pole"}
                    <span className="row" style={{ gap: 10 }}>
                      {p.colors.map((c, ci) => (
                        <label key={ci} className="flag-colour">
                          <input type="color" className="color-pick" aria-label={`Flag colour ${ci + 1}`} value={c} onChange={(e) => upd(i, { colors: p.colors.map((x, xi) => (xi === ci ? e.target.value : x)) as BlocusPeriod["colors"] })} />
                          {ci + 1}
                        </label>
                      ))}
                    </span>
                  </div>
                  <div className="field" role="group" aria-label="Stripes of the flag">
                    Stripes
                    <span className="row" style={{ gap: 8 }}>
                      {(["v", "h"] as const).map((v) => (
                        <button key={v} type="button" className={`btn sm${(p.stripes ?? "v") === v ? "" : " ghost"}`} aria-pressed={(p.stripes ?? "v") === v} onClick={() => upd(i, { stripes: v })}>
                          <FlagIcon colors={p.colors} stripes={v} />
                          {v === "v" ? "Vertical" : "Horizontal"}
                        </button>
                      ))}
                    </span>
                  </div>
                </div>
                <FlagPreview period={p} branch={branches[0] ?? "Air Force"} />
              </div>
              <label className="field" style={{ marginTop: 8 }}>
                Army branches, one per line (week 1, week 2, …)
                <textarea className="in" rows={Math.max(3, p.branches.length)} value={p.branches.join("\n")} onChange={(e) => upd(i, { branches: e.target.value.split("\n") })} />
              </label>
              {weeks.length > 0 && (
                <div className="week-branches" aria-label="Branch of each week">
                  {weeks.map((w, wi) => (
                    <span key={w} className="chip">
                      W{wi + 1} · {fmt(w)} · {branches.length ? branches[wi % branches.length] : "Armed Forces"}
                    </span>
                  ))}
                </div>
              )}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn ghost" type="button" onClick={() => setList(list.filter((_, j) => j !== i))}>
                  Remove this blocus
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="row wrap" style={{ marginTop: 14 }}>
        <button className="btn ghost" type="button" onClick={add} disabled={list.length >= 6}>
          + Add a blocus
        </button>
        <button
          className="btn"
          type="button"
          disabled={save$.busy}
          onClick={() =>
            save$.run(async () => {
              for (const p of list) {
                if (!p.start || !p.end || p.end < p.start) throw new Error(`Check the dates of "${p.name}": the end must be after the start.`);
                if (!p.branches.some((b) => b.trim())) throw new Error(`Add at least one army branch to "${p.name}".`);
              }
              const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
              for (let j = 1; j < sorted.length; j++) if (sorted[j].start <= sorted[j - 1].end) throw new Error(`"${sorted[j - 1].name}" and "${sorted[j].name}" overlap.`);
              await api("/api/settings", "PUT", { blocus: list.map((p) => ({ ...p, branches: p.branches.map((b) => b.trim()).filter(Boolean) })) });
            })
          }
        >
          Save blocus periods
        </button>
        {save$.status}
      </div>
      {past.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <h3 style={{ fontSize: 14, margin: "0 0 4px" }}>Removed, but still military</h3>
          <p className="lbl" style={{ margin: "0 0 8px" }}>
            These periods had already started when you removed them, so their planes and gates stay military.
          </p>
          {past.map((p) => (
            <div key={p.id} className="row wrap" style={{ gap: 10, marginBottom: 6 }}>
              <span className="chip war">{p.name}</span>
              <span className="lbl">
                {fmt(p.start)} – {fmt(p.end)}
              </span>
              <button className="btn ghost sm" type="button" disabled={past$.busy} onClick={() => past$.run(() => api("/api/settings", "PUT", { blocusPast: past.filter((x) => x.id !== p.id) }))}>
                Back to civilian planes
              </button>
            </div>
          ))}
        </div>
      )}
      {past$.status}
    </section>
  );
}
