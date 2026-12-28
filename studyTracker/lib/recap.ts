/**
 * WEEK RECAP
 * ----------
 * The numbers of one finished week, shown step by step during its departure
 * (components/WeekDeparture.tsx). Pure code: the server uses it with the real
 * sessions, the Admin page with invented ones.
 */
import type { Session } from "./data";
import { addDays, dayKey, parseDay, weekStart } from "./time";

export type RecapSession = Pick<Session, "start_at" | "duration_ms" | "course_name" | "course_color">;

export type WeekRecap = {
  range: string;
  totalMs: number;
  goalMs: number;
  /** Hours of the week before; null when this was the first one. */
  beforeMs: number | null;
  sessions: number;
  averageMs: number;
  /** Day with the most sessions. */
  busiest: { day: number; count: number };
  /** Study time per day, Monday to Sunday. */
  days: number[];
  bestDay: number;
  studyDays: number;
  /** Longest run of study days in a row that reaches into this week. */
  streak: number;
  longest: { ms: number; startAt: string; course: string | null };
  /** Study time by the hour the session started: night, morning, afternoon, evening. */
  parts: number[];
  courses: { name: string; color: string; ms: number }[];
  /** Place of this week among all weeks with study so far (1 = the best one). */
  rank: number;
  weeks: number;
  /** All hours since the first session, this week included. */
  lifetimeMs: number;
};

export const DAY_PARTS = ["Night", "Morning", "Afternoon", "Evening"];
const partOf = (h: number) => (h < 6 ? 0 : h < 12 ? 1 : h < 18 ? 2 : 3);
const top = (list: number[]) => list.indexOf(Math.max(...list));

/**
 * `sessions`: every finished session, in any order. `closedAt`: the week was
 * ended early at this time (later sessions don't count for its plane).
 */
export function weekRecap(o: { weekKey: string; range: string; goalMs: number; sessions: RecapSession[]; closedAt?: string }): WeekRecap | null {
  const monday = parseDay(o.weekKey);
  const weekOf = (s: RecapSession) => dayKey(weekStart(new Date(s.start_at)));
  // Nothing after this week: a recap stays the same when it is played again later.
  const past = o.sessions.filter((s) => weekOf(s) < o.weekKey || (weekOf(s) === o.weekKey && (!o.closedAt || s.start_at <= o.closedAt)));
  const week = past.filter((s) => weekOf(s) === o.weekKey && s.duration_ms > 0);
  if (!week.length) return null;

  const daily = new Map<string, number>();
  const weekly = new Map<string, number>();
  for (const s of past) {
    const d = dayKey(new Date(s.start_at));
    daily.set(d, (daily.get(d) ?? 0) + s.duration_ms);
    weekly.set(weekOf(s), (weekly.get(weekOf(s)) ?? 0) + s.duration_ms);
  }
  const totalMs = weekly.get(o.weekKey)!;
  const studied = (d: Date) => (daily.get(dayKey(d)) ?? 0) > 0;

  const days = Array.from({ length: 7 }, (_, i) => daily.get(dayKey(addDays(monday, i))) ?? 0);
  const counts = Array(7).fill(0) as number[];
  const parts = [0, 0, 0, 0];
  const courses = new Map<string, WeekRecap["courses"][number]>();
  for (const s of week) {
    const at = new Date(s.start_at);
    counts[(at.getDay() + 6) % 7]++;
    parts[partOf(at.getHours())] += s.duration_ms;
    const name = s.course_name ?? "No course";
    const c = courses.get(name) ?? { name, color: s.course_color ?? "#c4c4bd", ms: 0 };
    c.ms += s.duration_ms;
    courses.set(name, c);
  }
  const streaks = days.map((ms, i) => {
    let n = 0;
    if (ms > 0) for (let d = addDays(monday, i); studied(d); d = addDays(d, -1)) n++;
    return n;
  });
  const longest = week.reduce((a, s) => (s.duration_ms > a.duration_ms ? s : a));
  const totals = [...weekly.values()].filter((ms) => ms > 0);

  return {
    range: o.range,
    totalMs,
    goalMs: o.goalMs,
    beforeMs: totals.length > 1 ? (weekly.get(dayKey(addDays(monday, -7))) ?? 0) : null,
    sessions: week.length,
    averageMs: totalMs / week.length,
    busiest: { day: top(counts), count: Math.max(...counts) },
    days,
    bestDay: top(days),
    studyDays: days.filter((ms) => ms > 0).length,
    streak: Math.max(...streaks),
    longest: { ms: longest.duration_ms, startAt: longest.start_at, course: longest.course_name },
    parts,
    courses: [...courses.values()].sort((a, b) => b.ms - a.ms),
    rank: totals.filter((ms) => ms > totalMs).length + 1,
    weeks: totals.length,
    lifetimeMs: totals.reduce((a, ms) => a + ms, 0),
  };
}
