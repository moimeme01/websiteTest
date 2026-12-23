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

const INK = "#1d1d1b";
const SOFT = "#eeeeea";
const axis = { fontSize: 11, fill: "#55554f" };

export function CourseHoursChart({ data, height = 150 }: { data: { name: string; hours: number; color?: string }[]; height?: number }) {
  if (!data.length) return <div className="empty">No courses yet</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={SOFT} vertical={false} />
        <XAxis dataKey="name" tick={axis} interval={0} tickFormatter={(v: string) => (v.length > 8 ? v.slice(0, 7) + "…" : v)} />
        <YAxis tick={axis} allowDecimals={false} />
        <Tooltip formatter={(v) => [`${v} h`, "Hours"]} cursor={{ fill: SOFT }} />
        <Bar isAnimationActive={false} dataKey="hours" radius={[3, 3, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color ?? INK} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WeekRadar({ data }: { data: { day: string; thisWeek: number; average: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <RadarChart data={data} outerRadius="72%">
        <PolarGrid stroke="#d9d9d4" />
        <PolarAngleAxis dataKey="day" tick={axis} />
        <Radar isAnimationActive={false} name="Last 4 weeks (avg)" dataKey="average" stroke="#77776f" fill={SOFT} fillOpacity={0.9} />
        <Radar isAnimationActive={false} name="This week" dataKey="thisWeek" stroke="#b4531f" fill="none" strokeWidth={2.5} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Tooltip formatter={(v) => `${v} h`} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function StackedArea({ data, keys }: { data: Record<string, number | string>[]; keys: { key: string; name: string; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={SOFT} vertical={false} />
        <XAxis dataKey="day" tick={axis} interval={6} />
        <YAxis tick={axis} />
        <Tooltip formatter={(v, n) => [`${v} h`, n]} />
        {keys.map((k) => (
          <Area isAnimationActive={false} key={k.key} type="monotone" dataKey={k.key} name={k.name} stackId="1" stroke={k.color} fill={k.color} fillOpacity={0.55} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function MonthBars({ data }: { data: { month: string; hours: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: -10, bottom: 0 }}>
        <XAxis type="number" tick={axis} />
        <YAxis type="category" dataKey="month" tick={axis} width={40} />
        <Tooltip formatter={(v) => [`${v} h`, "Hours"]} />
        <Bar isAnimationActive={false} dataKey="hours" fill={INK} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SimpleRadar({ data, dataKey, nameKey, unit }: { data: Record<string, number | string>[]; dataKey: string; nameKey: string; unit: string }) {
  if (data.length < 3) return <div className="empty">Needs data for at least 3 {nameKey === "day" ? "days" : "items"}</div>;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <RadarChart data={data} outerRadius="70%">
        <PolarGrid stroke="#d9d9d4" />
        <PolarAngleAxis dataKey={nameKey} tick={axis} />
        <Radar isAnimationActive={false} dataKey={dataKey} stroke={INK} fill={SOFT} fillOpacity={0.9} strokeWidth={2} />
        <Tooltip formatter={(v) => `${v} ${unit}`} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

const DONUT = ["#1d1d1b", "#77776f", "#a9a9a2", "#c4c4bd", "#b4531f", "#e0c55a", "#8fa9bf", "#9bd3a4"];

export function UsageDonut({ data, total }: { data: { name: string; value: number }[]; total: number }) {
  if (!total) return <div className="empty">No activities used yet</div>;
  return (
    <div style={{ position: "relative" }}>
      <ResponsiveContainer width="100%" height={170}>
        <PieChart>
          <Pie isAnimationActive={false} data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" stroke="#fff">
            {data.map((_, i) => (
              <Cell key={i} fill={DONUT[i % DONUT.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
        <span className="big">{total}</span>
        <span className="lbl">uses</span>
      </div>
    </div>
  );
}

export function Sparkline({ data }: { data: number[] }) {
  return (
    <div style={{ width: 90, height: 28 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data.map((v, i) => ({ i, v }))}>
          <Line isAnimationActive={false} type="monotone" dataKey="v" stroke="#2f9e62" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
