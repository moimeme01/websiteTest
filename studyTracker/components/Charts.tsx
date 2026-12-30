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

const cut = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name);

/**
 * Short names for a graph. Courses that would read the same keep the part that
 * tells them apart: their end ("Mathema…sis II"), or else the word where they
 * start to differ ("…macroeconom…" and "…microeconom…").
 */
function shortNames(names: string[], max: number) {
  const all = [...new Set(names)];
  const out = new Map(all.map((n) => [n, cut(n, max)]));
  for (const label of new Set(out.values())) {
    const group = all.filter((n) => cut(n, max) === label);
    if (group.length < 2) continue;
    let same = 0;
    while (group.every((n) => n[same] !== undefined && n[same] === group[0][same])) same++;
    const word = group[0].lastIndexOf(" ", same - 1) + 1;
    const from = (at: number) => (n: string) => cut(`…${n.slice(at)}`, max);
    const ways = [(n: string) => (n.length > max ? `${n.slice(0, max - 7).trimEnd()}…${n.slice(-6).trimStart()}` : n), from(word), from(Math.max(0, same - 2))];
    const way = ways.find((w) => new Set(group.map(w)).size === group.length) ?? ways[2];
    for (const n of group) out.set(n, way(n));
  }
  return out;
}

export function CourseHoursChart({ data, height = 170 }: { data: { name: string; hours: number; color?: string }[]; height?: number }) {
  const move = useMove(800);
  if (!data.length) return <div className="empty">No courses yet</div>;
  // Names that do not fit under their own bar are slanted, and shortened when very long.
  const longest = Math.max(...data.map((d) => d.name.length));
  const slant = longest * 6.4 > 215 / data.length;
  const short = shortNames(data.map((d) => d.name), 14);
  const room = slant ? Math.min(longest, 14) * 4.2 + 24 : 30;
  return (
    <Drawn height={height + room - 30}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: slant ? -12 : -18, bottom: 0 }}>
        <CartesianGrid stroke={SOFT} vertical={false} />
        <XAxis dataKey="name" tick={axis} interval={0} height={room} tickFormatter={(v: string) => short.get(v) ?? v} {...(slant ? { angle: -45, textAnchor: "end", dx: -3, dy: 2 } : {})} />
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

type NameTick = { x: number | string; y: number | string; cy?: number | string; textAnchor?: string; payload: { value: string | number } };

/** The name at a corner of a radar, on two lines when it is long. */
function NameAtCorner({ x, y, cy, textAnchor, name }: NameTick & { name: string }) {
  let lines = [name];
  if (name.length > 11) {
    // Break at the space closest to the middle; a first word that is too long is shortened.
    const spaces = [...name.matchAll(/ /g)].map((m) => m.index);
    const near = spaces.filter((i) => i <= 12);
    const at = near.length ? near.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a)) : (spaces[0] ?? name.length);
    lines = [cut(name.slice(0, at), 11), cut(name.slice(at).trim(), 11)].filter(Boolean);
  }
  const up = Number(y) < Number(cy ?? 0) - 40 ? 1 : Number(y) > Number(cy ?? 0) + 40 ? 0 : 0.5;
  return (
    <text x={Number(x)} y={Number(y)} textAnchor={textAnchor as "start"} {...axis}>
      {lines.map((l, i) => (
        <tspan key={i} x={Number(x)} dy={i ? 12 : 4 - (lines.length - 1) * 12 * up}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

export function SimpleRadar({ data, dataKey, nameKey, unit }: { data: Record<string, number | string>[]; dataKey: string; nameKey: string; unit: string }) {
  const move = useMove();
  const short = shortNames(data.map((d) => String(d[nameKey])), 40);
  if (data.length < 3) return <div className="empty">Needs data for at least 3 {nameKey === "day" ? "days" : "items"}</div>;
  return (
    <Drawn height={240}>
      <RadarChart data={data} outerRadius={nameKey === "day" ? "70%" : "62%"}>
        <PolarGrid stroke="#d9d9d4" />
        <PolarAngleAxis dataKey={nameKey} tick={(p: NameTick) => <NameAtCorner {...p} name={short.get(String(p.payload.value)) ?? ""} />} />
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
