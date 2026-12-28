import { Fragment, type ReactNode } from "react";
import { Count } from "@/components/Motion";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import { MonthBars, SimpleRadar, StackedArea } from "@/components/Charts";
import Heatmap from "@/components/Heatmap";
import { countScale, HEAT_NONE, hoursScale, type HeatScale } from "@/lib/heat";
import { analyticsStats } from "@/lib/stats";
import { fmtDuration } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const { id: uid } = await requireUser();
  const a = analyticsStats(uid);
  const L = a.lifetime;
  const empty = L.sessions === 0;
  const hours = hoursScale(a.heat.map((h) => h.ms), (ms) => fmtDuration(ms));
  const counts = countScale(a.heat.map((h) => h.count));
  const avgCount = String(Math.round(counts.average * 10) / 10);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const aboveNote = (v: number, avg: number) => (v <= 0 ? undefined : v > avg ? "More than your average" : v < avg ? "Less than your average" : "Exactly your average");
  const studied = a.heat.filter((h) => h.ms > 0).length;
  const stats: [string, ReactNode][] = [
    ["Total studied", <Count key="v" value={L.totalMs} />],
    ["Sessions", <Count key="v" unit="number" value={L.sessions} />],
    ["Study days", <Count key="v" unit="number" value={L.days} />],
    ["Planes departed", <Count key="v" unit="number" value={L.planes} />],
    ["Wrecks", <Count key="v" unit="number" value={L.wrecks} />],
    ["Longest session", <Count key="v" value={L.longest} zero="–" />],
    ["Best day", <Count key="v" value={L.maxDay} zero="–" />],
    ["Best 7 days", <Count key="v" value={L.max7} zero="–" />],
    ["Best 30 days", <Count key="v" value={L.max30} zero="–" />],
    ["Biggest week", L.biggestWeek ? <Fragment key="v"><Count value={L.biggestWeek.ms} /> ({L.biggestWeek.label})</Fragment> : "–"],
  ];

  return (
    <>
      <PageHeader title="Analytics" />
      {empty && (
        <div className="empty">
          <b style={{ color: "var(--ink)" }}>Nothing to analyse yet</b>
          <span>Charts fill in as you save sessions.</span>
        </div>
      )}
      <section className="card">
        <h2>Lifetime &amp; records</h2>
        <div className="stat-grid">
          {stats.map(([k, v]) => (
            <div key={k}>
              <div className="lbl">{k}</div>
              <div className="big" style={{ fontSize: 20 }}>
                {v}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="between wrap">
          <h2>Study time by course · last 60 days</h2>
          <div className="legend">
            {a.courseKeys.map((c) => (
              <span key={c.key}>
                <i style={{ background: c.color }} />
                {c.name}
              </span>
            ))}
          </div>
        </div>
        <StackedArea data={a.area} keys={a.courseKeys} />
      </section>

      <Heatmap
        title="Study hours · last 12 months"
        months={a.heatMonths}
        summary={hours.average > 0 && <>Your average: <b>{fmtDuration(hours.average)}</b> per study day · more on {a.heat.filter((h) => h.ms > hours.average).length} of {plural(studied, "day")}</>}
        cells={a.heat.map((h) => ({ key: h.key, date: h.date, future: h.future, today: h.today, bg: hours.colorOf(h.ms), value: h.ms > 0 ? fmtDuration(h.ms) : "No study", note: aboveNote(h.ms, hours.average) }))}
        legend={<ScaleLegend scale={hours} average={fmtDuration(hours.average)} />}
      />
      <Heatmap
        title="Sessions per day · last 12 months"
        months={a.heatMonths}
        summary={counts.average > 0 && <>Your average: <b>{avgCount}</b> {avgCount === "1" ? "session" : "sessions"} per study day · more on {a.heat.filter((h) => h.count > counts.average).length} of {plural(a.heat.filter((h) => h.count > 0).length, "day")}</>}
        cells={a.heat.map((h) => ({ key: h.key, date: h.date, future: h.future, today: h.today, bg: counts.colorOf(h.count), value: h.count > 0 ? plural(h.count, "session") : "No session", note: aboveNote(h.count, counts.average) }))}
        legend={<ScaleLegend scale={counts} average={avgCount} />}
      />
      <Heatmap
        title="Main course of each day · last 12 months"
        months={a.heatMonths}
        summary="The course you studied the longest that day"
        cells={a.heat.map((h) => ({ key: h.key, date: h.date, future: h.future, today: h.today, bg: h.main?.color ?? HEAT_NONE, value: h.main?.name ?? "No study", note: h.main ? `${fmtDuration(h.main.ms)} of ${fmtDuration(h.ms)}` : undefined }))}
        legend={
          <div className="legend heat-courses">
            <span>
              <i style={{ background: HEAT_NONE }} />
              No study
            </span>
            {a.mainCourses.map((c, i) => (
              <span key={i}>
                <i style={{ background: c.color }} />
                {c.name} <small>{plural(c.days, "day")}</small>
              </span>
            ))}
          </div>
        }
      />

      <div className="grid3">
        <section className="card">
          <h2>Last 12 months</h2>
          <MonthBars data={a.months} />
        </section>
        <section className="card">
          <h2>Average by weekday</h2>
          <SimpleRadar data={a.byWeekday} dataKey="hours" nameKey="day" unit="h" />
        </section>
        <section className="card">
          <h2>Average session by course</h2>
          {a.avgByCourse.length ? <SimpleRadar data={a.avgByCourse} dataKey="minutes" nameKey="course" unit=" min" /> : <div className="empty">No course data yet</div>}
        </section>
      </div>
    </>
  );
}

/** Shades with their values, split at the average: "Less" on the left, "More" on the right. */
function ScaleLegend({ scale, average }: { scale: HeatScale; average: string }) {
  if (!scale.steps.length) return <div className="lbl heat-scale">The colour scale appears after your first session.</div>;
  const group = (above: boolean, title: string) => (
    <div className={`heat-group${above ? " above" : ""}`}>
      <span>{title}</span>
      <div className="heat-steps">
        {scale.steps
          .filter((s) => s.above === above)
          .map((s) => (
            <span key={s.color}>
              <i style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
      </div>
    </div>
  );
  return (
    <div className="heat-scale">
      <div className="heat-group">
        <span>None</span>
        <div className="heat-steps">
          <span>
            <i style={{ background: HEAT_NONE }} />0
          </span>
        </div>
      </div>
      {group(false, `Less · up to your average (${average})`)}
      {group(true, `More · above your average (${average})`)}
    </div>
  );
}
