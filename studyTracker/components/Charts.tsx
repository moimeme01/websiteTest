"use client";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useEffect, useRef, type ReactElement } from "react";
import { Count, useSeen } from "./Motion";

const INK = "#1d1d1b";
const SOFT = "#eeeeea";
const axis = { fontSize: 11, fill: "#55554f" };

/** Keeps the place of a graph and draws it when it comes on the screen. */
function Drawn({ height, children }: { height: number; children: ReactElement }) {
  const { ref, seen } = useSeen<HTMLDivElement>();
  return (
    <div ref={ref} style={{ height }}>
      {seen && (
        <ResponsiveContainer width="100%" height={height}>
          {children}
        </ResponsiveContainer>
      )}
    </div>
  );
}

/**
 * The movement of a graph: at once when it is first drawn, after `delay` when
 * its data changes. (Recharts itself stands still with "reduce motion" on.)
 */
function useMove(delay = 0) {
  const drawn = useRef(false);
  useEffect(() => {
    const id = setTimeout(() => (drawn.current = true), 1300);
    return () => clearTimeout(id);
  }, []);
  return { animationBegin: drawn.current ? delay : 0, animationDuration: 1100, animationEasing: "ease-in-out" as const };
}

export function CourseHoursChart({ data, height = 150 }: { data: { name: string; hours: number; color?: string }[]; height?: number }) {
  const move = useMove(800);
  if (!data.length) return <div className="empty">No courses yet</div>;
  return (
    <Drawn height={height}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={SOFT} vertical={false} />
        <XAxis dataKey="name" tick={axis} interval={0} tickFormatter={(v: string) => (v.length > 8 ? v.slice(0, 7) + "…" : v)} />
        <YAxis tick={axis} allowDecimals={false} />
        <Tooltip formatter={(v) => [`${v} h`, "Hours"]} cursor={{ fill: SOFT }} />
        <Bar {...move} dataKey="hours" radius={[3, 3, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color ?? INK} />
          ))}
        </Bar>
      </BarChart>
    </Drawn>
  );
}

export function WeekRadar({ data }: { data: { day: string; thisWeek: number; average: number }[] }) {
  const move = useMove(1200);
  return (
    <Drawn height={230}>
      <RadarChart data={data} outerRadius="72%">
        <PolarGrid stroke="#d9d9d4" />
        <PolarAngleAxis dataKey="day" tick={axis} />
        <Radar {...move} name="Last 4 weeks (avg)" dataKey="average" stroke="#77776f" fill={SOFT} fillOpacity={0.9} />
        <Radar {...move} name="This week" dataKey="thisWeek" stroke="#b4531f" fill="none" strokeWidth={2.5} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Tooltip formatter={(v) => `${v} h`} />
      </RadarChart>
    </Drawn>
  );
}

export function StackedArea({ data, keys }: { data: Record<string, number | string>[]; keys: { key: string; name: string; color: string }[] }) {
  const move = useMove();
  return (
    <Drawn height={280}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={SOFT} vertical={false} />
        <XAxis dataKey="day" tick={axis} interval={6} />
        <YAxis tick={axis} />
        <Tooltip formatter={(v, n) => [`${v} h`, n]} />
        {keys.map((k) => (
          <Area {...move} key={k.key} type="monotone" dataKey={k.key} name={k.name} stackId="1" stroke={k.color} fill={k.color} fillOpacity={0.55} />
        ))}
      </AreaChart>
    </Drawn>
  );
}

export function MonthBars({ data }: { data: { month: string; hours: number }[] }) {
  const move = useMove();
  return (
    <Drawn height={260}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: -10, bottom: 0 }}>
        <XAxis type="number" tick={axis} />
        <YAxis type="category" dataKey="month" tick={axis} width={40} />
        <Tooltip formatter={(v) => [`${v} h`, "Hours"]} />
        <Bar {...move} dataKey="hours" fill={INK} />
      </BarChart>
    </Drawn>
  );
}

export function SimpleRadar({ data, dataKey, nameKey, unit }: { data: Record<string, number | string>[]; dataKey: string; nameKey: string; unit: string }) {
  const move = useMove();
  if (data.length < 3) return <div className="empty">Needs data for at least 3 {nameKey === "day" ? "days" : "items"}</div>;
  return (
    <Drawn height={240}>
      <RadarChart data={data} outerRadius="70%">
        <PolarGrid stroke="#d9d9d4" />
        <PolarAngleAxis dataKey={nameKey} tick={axis} />
        <Radar {...move} dataKey={dataKey} stroke={INK} fill={SOFT} fillOpacity={0.9} strokeWidth={2} />
        <Tooltip formatter={(v) => `${v} ${unit}`} />
      </RadarChart>
    </Drawn>
  );
}

const DONUT = ["#1d1d1b", "#77776f", "#a9a9a2", "#c4c4bd", "#b4531f", "#e0c55a", "#8fa9bf", "#9bd3a4"];

export function UsageDonut({ data, total }: { data: { name: string; value: number }[]; total: number }) {
  const move = useMove();
  if (!total) return <div className="empty">No activities used yet</div>;
  return (
    <div style={{ position: "relative" }}>
      <Drawn height={170}>
        <PieChart>
          <Pie {...move} data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" stroke="#fff">
            {data.map((_, i) => (
              <Cell key={i} fill={DONUT[i % DONUT.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </Drawn>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
        <span className="big">
          <Count unit="number" value={total} />
        </span>
        <span className="lbl">uses</span>
      </div>
    </div>
  );
}

export function Sparkline({ data }: { data: number[] }) {
  const move = useMove();
  return (
    <div style={{ width: 90 }}>
      <Drawn height={28}>
        <LineChart data={data.map((v, i) => ({ i, v }))}>
          <Line {...move} type="monotone" dataKey="v" stroke="#2f9e62" strokeWidth={2} dot={false} />
        </LineChart>
      </Drawn>
    </div>
  );
}
