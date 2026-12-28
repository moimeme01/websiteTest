"use client";
import { useState, type PointerEvent, type ReactNode } from "react";
import { useSeen } from "./Motion";

export type HeatCell = { key: string; date: string; future: boolean; today: boolean; bg: string; value: string; note?: string };
export type HeatMonth = { col: number; label: string };

const ROWS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

/** Year calendar: one column per week (Monday on top), one square per day. */
export default function Heatmap({ title, summary, cells, months, legend }: { title: string; summary?: ReactNode; cells: HeatCell[]; months: HeatMonth[]; legend: ReactNode }) {
  const { ref: box, seen } = useSeen<HTMLDivElement>();
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);

  const point = (e: PointerEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (!el || !box.current) return setTip(null);
    const i = Number(el.dataset.i);
    if (tip?.i === i) return;
    const r = el.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    // Keep the bubble inside the card.
    const x = Math.max(85, Math.min(b.width - 85, r.left + r.width / 2 - b.left));
    setTip({ i, x, y: r.top - b.top });
  };
  const c = tip ? cells[tip.i] : null;

  return (
    <section className="card">
      <div className="between wrap heat-head">
        <h2>{title}</h2>
        {summary && <div className="lbl">{summary}</div>}
      </div>
      <div className="heat-box" ref={box} onPointerOver={point} onPointerDown={point} onPointerLeave={() => setTip(null)}>
        {/* rtl so the scroll starts on the most recent weeks */}
        <div className="scroll-x" style={{ direction: "rtl" }} onScroll={() => setTip(null)}>
          <div className={seen ? "heat" : "heat wait"} role="img" aria-label={title} style={{ direction: "ltr", gridTemplateColumns: `28px repeat(${cells.length / 7}, minmax(12px, 1fr))` }}>
            {months.map((m) => (
              <span key={m.col} className="heat-month" style={{ gridColumn: `${m.col + 2} / span 3` }}>
                {m.label}
              </span>
            ))}
            {ROWS.map((d, i) => (
              <span key={i} className="heat-day" style={{ gridRow: i + 2 }}>
                {d}
              </span>
            ))}
            {cells.map((x, i) =>
              x.future ? null : (
                <i key={x.key} data-i={i} className={x.today ? "today" : undefined} style={{ gridColumn: Math.floor(i / 7) + 2, gridRow: (i % 7) + 2, background: x.bg, ["--c" as string]: Math.floor(i / 7) }} />
              ),
            )}
          </div>
        </div>
        {tip && c && (
          <div className="heat-tip" style={{ left: tip.x, top: tip.y }}>
            <b>{c.value}</b>
            <span>{c.date}</span>
            {c.note && <span>{c.note}</span>}
          </div>
        )}
      </div>
      {legend}
    </section>
  );
}
