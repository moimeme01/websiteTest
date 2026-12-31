"use client";
import { useState } from "react";
import Link from "next/link";
import Island from "@/components/Island";
import PlaneThumb from "@/components/PlaneThumb";
import { HOLIDAY_MODELS, PLANE_MODELS, WAR_MODELS } from "@/config/plane-models";
import type { WarTag } from "@/lib/war";
import { HOLIDAY_KIT } from "@/lib/gate";
import type { AirportWeek, AirportYear } from "@/lib/airport";
import type { IsoModel } from "@/lib/iso";
import { fmtDuration, WEEKDAYS } from "@/lib/time";

type Props = {
  year: AirportYear;
  model: IsoModel;
  /** Name of your island. */
  island: string;
  years: { id: string; label: string }[];
  classes: { id: string; name: string; minHours: number; size: number }[];
};

const STATUS_TEXT: Record<AirportWeek["status"], string> = {
  future: "Gate not built yet",
  unopened: "Before the airport opened",
  building: "At the gate (this week)",
  parked: "Parked",
  wreck: "Wreck",
};

export default function AirportView({ year, model, island, years, classes }: Props) {
  const initial = year.current ?? [...year.weeks].reverse().find((w) => w.status === "parked" || w.status === "wreck") ?? null;
  const [selKey, setSelKey] = useState<string | null>(initial?.key ?? null);
  const [term, setTerm] = useState<number>(initial?.terminal ?? 0);
  // Only what has been built: weeks since the airport opened, up to this week.
  const shown = year.weeks.filter((w) => w.status !== "future" && w.status !== "unopened");
  const terms = year.terminals.filter((x) => x.built);
  const sel = shown.find((w) => w.key === selKey) ?? null;
  const idx = sel ? shown.indexOf(sel) : -1;
  const nextGate = year.weeks.find((w) => w.status === "future");

  const select = (key: string) => {
    setSelKey(key);
    const w = year.weeks.find((x) => x.key === key);
    if (w) setTerm(w.terminal);
  };

  const t = year.terminals[term];
  const anyWar = year.weeks.some((w) => w.war);
  const guests = Object.values(HOLIDAY_MODELS).filter((m) => year.weeks.some((w) => w.modelId === m.id));
  const allModels = guests.length + classes.reduce((n, c) => n + (PLANE_MODELS[c.id]?.length ?? 0) + (anyWar ? WAR_MODELS[c.id]?.length ?? 0 : 0), 0);
  const collected = new Map<string, number>();
  const lastWeek = new Map<string, string>();
  const lastWar = new Map<string, WarTag | null>();
  for (const w of year.weeks)
    if (w.modelId && (w.status === "parked" || w.status === "building")) {
      collected.set(w.modelId, (collected.get(w.modelId) ?? 0) + 1);
      lastWeek.set(w.modelId, w.seed);
      lastWar.set(w.modelId, w.war ?? null);
    }
  // The current week is on the board too, at the top, still boarding.
  const departures = year.weeks.filter((w) => w.status === "parked" || w.status === "wreck" || w.status === "building").reverse();

  return (
    <>
      <div className="row wrap">
        <nav className="seg" aria-label="School year">
          {years.map((y) => (
            <Link key={y.id} href={`/airport?year=${y.id}`} aria-current={y.id === year.id ? "true" : undefined}>
              {y.label}
            </Link>
          ))}
        </nav>
        <span className="chip">
          {island} · {year.totals.gates} gates · {year.totals.satellites} satellites · {fmtDuration(year.totals.hoursMs, { zero: "0h" })}
        </span>
      </div>

      <div className="split">
        <div className="wide col">
          <section className="card" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <Island model={model} selected={selKey} onSelect={select} alt={`Airport island for ${year.label}. Click a plane to open it.`} />
            <div className="legend">
              <span>
                <i style={{ background: "#1d1d1b" }} />
                Parked plane
              </span>
              <span>
                <i style={{ background: "#b4531f" }} />
                This week (plane reached so far)
              </span>
              <span>
                <i style={{ background: "#a3281c" }} />
                Wreck (week with no study)
              </span>
              {shown.some((w) => w.war) && (
                <span>
                  <i style={{ background: "#4b5a2e" }} />
                  Blocus week (military gate)
                </span>
              )}
              <span>+ / − or Ctrl + scroll to zoom, drag to move</span>
            </div>
          </section>

          <section className="card">
            <div className="tabs" role="tablist" aria-label="Terminals" style={{ marginBottom: 14, gridTemplateColumns: `repeat(${Math.max(1, terms.length)}, minmax(0, 1fr))` }}>
              {terms.map((x) => (
                <button key={x.index} type="button" role="tab" aria-selected={x.index === term} onClick={() => setTerm(x.index)}>
                  {x.name} <span className="lbl">· {x.state}</span>
                </button>
              ))}
            </div>
            {t && (
              <div className="sat-list">
                {t.satellites.filter((x) => x.built).length === 0 && <div className="empty">Nothing built in this terminal yet.</div>}
                {t.satellites.filter((x) => x.built).map((s) => (
                  <div key={s.letter}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <b className="num">Satellite {s.letter}</b>
                      <span className="lbl">{s.month}</span>
                    </div>
                    <div className="gates">
                      {s.weeks.filter((w) => w.status !== "future" && w.status !== "unopened").map((w) => (
                        <button key={w.key} type="button" className={`gate ${w.status}${w.war ? " war" : ""}${w.holiday ? " holiday" : ""}`} aria-pressed={w.key === selKey} onClick={() => select(w.key)}>
                          {w.code}
                          <small>{w.status === "future" || w.status === "unopened" ? w.range.split(" – ")[0] : fmtDuration(w.hoursMs, { zero: "0h" })}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                {nextGate && (
                  <div className="lbl">
                    Next gate opens on Monday {nextGate.range.split("–")[0]}. The airport grows by one gate every week.
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="board">
            <h2>Departures</h2>
            {departures.length === 0 ? (
              <p style={{ color: "#b9b6ad", fontFamily: "var(--mono)", fontSize: 13 }}>No departures yet. Your first plane takes off on Sunday at 23:59.</p>
            ) : (
              <table className="t">
                <thead>
                  <tr>
                    <th>Gate</th>
                    <th>Week</th>
                    <th>Aircraft</th>
                    <th>Hours</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {departures.map((w) => (
                    <tr key={w.key} className="click" onClick={() => select(w.key)}>
                      <th scope="row">{w.code}</th>
                      <td>
                        W{String(w.number).padStart(2, "0")} · {w.range}
                      </td>
                      <td>
                        {w.war && <span className="chip war" style={{ marginRight: 6 }}>{w.war.branch}</span>}
                        {w.planeName ?? "No plane yet"}
                        {w.registration ? ` · ${w.registration}` : ""}
                      </td>
                      <td>{fmtDuration(w.hoursMs, { zero: "0h" })}</td>
                      <td style={{ color: w.status === "wreck" ? "#ff8a7a" : w.status === "building" ? "#ffd166" : "#7fe0a6" }}>
                        {w.status === "building" ? <span className="boarding">{w.holiday ? "HOLIDAYS" : w.war ? "SCRAMBLE" : "BOARDING"}</span> : w.status === "wreck" ? (w.war ? "GROUNDED" : "CANCELLED") : w.holiday ? "ON HOLIDAY" : w.war ? "ON MISSION" : w.closedEarly ? "DEPARTED EARLY" : "DEPARTED"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card">
            <div className="between wrap">
              <h2>Hangar</h2>
              <span className="lbl">
                Your planes: {collected.size} of {allModels} models collected this year
              </span>
            </div>
            <div className="col" style={{ gap: 14 }}>
              {classes.map((c, ci) => {
                const owned = [...(PLANE_MODELS[c.id] ?? []), ...(WAR_MODELS[c.id] ?? [])].filter((m) => collected.has(m.id));
                return (
                  <div key={c.id}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <b className="num">Level {ci + 1}</b>
                      <span className="lbl">
                        {c.name} · {c.minHours > 0 ? `${c.minHours}h+` : "> 0h"} · {owned.length}/{(PLANE_MODELS[c.id]?.length ?? 0) + (anyWar ? WAR_MODELS[c.id]?.length ?? 0 : 0)}
                      </span>
                    </div>
                    {owned.length ? (
                      <div className="hangar">
                        {owned.map((m) => {
                          const n = collected.get(m.id) ?? 0;
                          return (
                            <figure key={m.id} className={`hangar-slot got${m.military ? " war" : ""}`}>
                              <PlaneThumb model={m.id} seed={lastWeek.get(m.id)} alt={m.name} war={m.military ? lastWar.get(m.id) ?? null : null} />
                              <figcaption>
                                {m.military && <span className="chip war tag">War mode</span>}
                                {m.name}
                                <span className="lbl">× {n} this year</span>
                              </figcaption>
                            </figure>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="lbl" style={{ margin: 0 }}>
                        None yet. Study {c.minHours > 0 ? `${c.minHours}h` : "any time"} in a week to get your first {c.name.toLowerCase()}.
                      </p>
                    )}
                  </div>
                );
              })}
              {guests.length > 0 && (
                <div>
                  <div className="row" style={{ marginBottom: 6 }}>
                    <b className="num">Holidays</b>
                    <span className="lbl">Only in a holiday week without study</span>
                  </div>
                  <div className="hangar">
                    {guests.map((m) => (
                      <figure key={m.id} className="hangar-slot got">
                        <PlaneThumb model={m.id} seed={lastWeek.get(m.id)} alt={m.name} />
                        <figcaption>
                          {m.name}
                          <span className="lbl">× {collected.get(m.id) ?? 0} this year</span>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className="side col">
          {sel ? <PlaneCard w={sel} classes={classes} /> : <section className="card">Select a gate.</section>}
          {sel && (
            <div className="row">
              <button className="btn ghost sm grow" type="button" disabled={idx <= 0} onClick={() => select(shown[idx - 1].key)}>
                ← Previous week
              </button>
              <button className="btn ghost sm grow" type="button" disabled={idx < 0 || idx >= shown.length - 1} onClick={() => select(shown[idx + 1].key)}>
                Next week →
              </button>
            </div>
          )}
          <section className="card">
            <h2>Plane classes</h2>
            <table className="t">
              <tbody>
                {classes.map((c) => (
                  <tr key={c.name}>
                    <td>
                      <PlaneGlyph size={c.size} />
                    </td>
                    <td>{c.name}</td>
                    <td className="num" style={{ textAlign: "right" }}>
                      {c.minHours > 0 ? `${c.minHours}h+` : "> 0h"}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <span className="num" style={{ fontSize: 18 }}>
                      ?
                    </span>
                  </td>
                  <td colSpan={2} className="muted">
                    A week with no study leaves a surprise at its gate…
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        </aside>
      </div>
    </>
  );
}

function PlaneGlyph({ size, color = "#1d1d1b" }: { size: number; color?: string }) {
  const s = 8 + size * 5;
  return (
    <svg width={34} height={34} viewBox="-17 -17 34 34" aria-hidden="true" shapeRendering="crispEdges">
      <rect x={-s / 2} y={-1.5} width={s} height={3} fill={color} />
      <rect x={-1.5} y={-s / 2.6} width={4} height={(s / 2.6) * 2} fill={color} />
      <rect x={-s / 2} y={-s / 6} width={2.5} height={s / 3} fill={color} />
    </svg>
  );
}

function PlaneCard({ w, classes }: { w: AirportWeek; classes: Props["classes"] }) {
  const maxDay = Math.max(3_600_000, ...w.dayLog);
  const total = Math.max(1, w.hoursMs);
  const next = classes.find((c) => c.minHours * 3_600_000 > w.hoursMs && c.minHours > 0);
  return (
    <section className="card strong col" style={{ gap: 14 }}>
      <div className="between">
        <h2 style={{ margin: 0 }}>
          Gate {w.code} · W{String(w.number).padStart(2, "0")}
        </h2>
        <span className={`chip${w.status === "building" ? " warm" : w.status === "parked" ? " dark" : ""}`}>{STATUS_TEXT[w.status]}</span>
      </div>
      <div className="lbl">
        {w.range} · {w.month} satellite
      </div>
      {w.war && (
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="chip war">{w.war.branch}</span>
          <span className="lbl">{w.war.period}</span>
        </div>
      )}
      {w.holiday && (
        <div className="row wrap" style={{ gap: 6 }}>
          <span className={`chip holiday ${w.holiday.season}`}>{w.holiday.period}</span>
          <span className="lbl">{HOLIDAY_KIT[w.holiday.season]}</span>
        </div>
      )}
      <div className="row wrap" style={{ gap: 14 }}>
        {w.status === "wreck" ? (
          <span style={{ fontSize: 30 }} aria-hidden="true">
            💥
          </span>
        ) : (
          w.modelId ? <PlaneThumb model={w.modelId} seed={w.seed} alt={w.modelName ?? "Plane"} war={w.war} /> : <PlaneGlyph size={0} color="#c4c4bd" />
        )}
        <div style={{ minWidth: 0, flex: "1 1 140px" }}>
          <div className="big" style={{ overflowWrap: "anywhere" }}>{w.planeName ?? "Empty gate"}</div>
          {w.modelName && <div style={{ fontSize: 13 }}>{w.modelName}</div>}
          {w.airline && (
            <div className="lbl">
              {w.airline} · <span className="num">{w.registration}</span>
            </div>
          )}
          <div className="lbl">
            {fmtDuration(w.hoursMs, { zero: "0h" })} · {w.sessions} session{w.sessions === 1 ? "" : "s"}
            {w.closedEarly ? " · week ended early" : ""}
          </div>
        </div>
      </div>
      {w.status === "wreck" && <p style={{ margin: 0, lineHeight: 1.5 }}>No study this week. The plane never left the hangar in one piece. Cones are up and the smoke is still clearing.</p>}
      {w.holiday && <p style={{ margin: 0, lineHeight: 1.5 }}>Holidays without study: the {w.modelName?.toLowerCase()} took this gate.</p>}
      {w.status === "building" && next && (
        <p style={{ margin: 0 }} className="muted">
          {fmtDuration(next.minHours * 3_600_000 - w.hoursMs)} more this week to upgrade to {next.name}.
        </p>
      )}
      {w.courses.length > 0 && (
        <div>
          <div className="lbl" style={{ marginBottom: 6 }}>
            Cargo by course
          </div>
          {w.courses.map((c) => (
            <div key={c.name} style={{ marginBottom: 8 }}>
              <div className="between" style={{ fontSize: 13 }}>
                <span className="row" style={{ gap: 6 }}>
                  <span className="swatch" style={{ background: c.color }} />
                  {c.name}
                </span>
                <span className="num">{fmtDuration(c.ms)}</span>
              </div>
              <div className="bar">
                <span style={{ width: `${(c.ms / total) * 100}%`, background: c.color }} />
              </div>
            </div>
          ))}
        </div>
      )}
      {w.hoursMs > 0 && (
        <div>
          <div className="between" style={{ marginBottom: 6 }}>
            <span className="lbl">Build log (hours per day)</span>
            <span className="lbl num">total {fmtDuration(w.hoursMs)}</span>
          </div>
          <div className="daylog">
            {w.dayLog.map((ms, i) => {
              const future = w.todayIndex >= 0 && i > w.todayIndex;
              return (
                <div key={i} className={`day${future ? " fut" : ""}${i === w.todayIndex ? " today" : ""}`} title={future ? "Not yet" : `${WEEKDAYS[i]}: ${fmtDuration(ms, { zero: "no study" })}`}>
                  <span className="v num">{future ? "" : ms > 0 ? fmtHoursShortLocal(ms) : "–"}</span>
                  <div className="bar-v">
                    <span style={{ ["--c" as string]: i, height: `${(ms / maxDay) * 100}%`, background: w.status === "building" ? "#b4531f" : "#1d1d1b" }} />
                  </div>
                  <span className="lbl">{WEEKDAYS[i][0]}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

/** 2h, 1h30, 40m: short labels for the build log bars. */
function fmtHoursShortLocal(ms: number) {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min}m`;
  const m = min % 60;
  return `${Math.floor(min / 60)}h${m ? String(m).padStart(2, "0") : ""}`;
}
