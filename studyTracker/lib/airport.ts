import { EMPTY_WEEK } from "@/config/planes";
import { HOLIDAY_MODELS, HOLIDAY_PLANE, modelFor } from "@/config/plane-models";
import { liveryFor } from "@/config/airlines";
import { DEFAULT_TERMINALS } from "@/config/airport";
import { finishedSessions, getSettings, planeClasses, type SchoolYear, type Session, type Settings } from "./data";
import { holidayFor, type HolidayTag } from "./holiday";
import { paintOf, seedOf } from "./paint";
import { warFor, warPeriods, type WarTag } from "./war";
import { addDays, dayKey, fmtWeekRange, MONTH_NAMES, parseDay, weekStart } from "./time";

export type WeekStatus = "future" | "unopened" | "building" | "parked" | "wreck";

export type AirportWeek = {
  key: string; // Monday yyyy-mm-dd
  /** The key with the paint its owner chose for that week, see lib/paint.ts. */
  seed: string;
  number: number; // week number inside the school year (1 = first week of Terminal 1)
  range: string;
  terminal: number;
  satellite: string; // letter
  month: string;
  gate: number;
  code: string; // e.g. "C4"
  status: WeekStatus;
  hoursMs: number;
  sessions: number;
  planeId: string | null;
  planeName: string | null;
  size: number; // 0 = no plane
  /** Plane model (see config/plane-models.ts), picked from the class for this week. */
  modelId: string | null;
  modelName: string | null;
  /** Operator and registration painted on the plane. */
  airline: string | null;
  registration: string | null;
  closedEarly: boolean;
  courses: { name: string; color: string; ms: number }[];
  /** Cumulative hours at the end of each day, Monday → Sunday. */
  /** Hours studied each day of the week (Mon → Sun), in ms. */
  dayLog: number[];
  /** Index of today in this week (0 = Monday), -1 if the week is not the current one. */
  todayIndex: number;
  /** Blocus week: the army branch it flies for (null in peace time). */
  war: WarTag | null;
  /** Holiday week without study: the holiday plane stands at the gate. */
  holiday: HolidayTag | null;
};

export type AirportSatellite = { letter: string; month: string; monthIndex: number; terminal: number; built: boolean; weeks: AirportWeek[] };
export type AirportTerminal = { index: number; name: string; start: string; end: string; state: string; built: boolean; satellites: AirportSatellite[] };
export type AirportYear = {
  id: string;
  label: string;
  terminals: AirportTerminal[];
  weeks: AirportWeek[];
  current: AirportWeek | null;
  totals: { gates: number; satellites: number; sessions: number; hoursMs: number };
};

export function classFor(hoursMs: number, s: Settings) {
  const h = hoursMs / 3_600_000;
  if (h <= 0) return null;
  const cls = planeClasses(s);
  let found = cls[0];
  for (const c of cls) if (h >= c.minHours) found = c;
  return found;
}

export function nextClass(hoursMs: number, s: Settings) {
  const h = hoursMs / 3_600_000;
  return planeClasses(s).find((c) => c.minHours > h && c.minHours > 0) ?? null;
}

export function buildYear(year: SchoolYear, opts: { sessions: Session[]; settings: Settings; now?: Date }): AirportYear {
  const settings = opts.settings;
  const sessions = opts.sessions;
  const now = opts.now ?? new Date();
  const thisMonday = dayKey(weekStart(now));

  // Group sessions by week.
  const byWeek = new Map<string, Session[]>();
  for (const s of sessions) {
    const k = dayKey(weekStart(new Date(s.start_at)));
    if (!byWeek.has(k)) byWeek.set(k, []);
    byWeek.get(k)!.push(s);
  }

  const terminals: AirportTerminal[] = year.terminals.map((t, i) => {
    const startD = parseDay(t.start);
    const state = dayKey(now) < t.start ? `opens ${startD.getDate()} ${MONTH_NAMES[startD.getMonth()].slice(0, 3)}` : dayKey(now) > t.end ? "closed" : "open";
    return { index: i, name: DEFAULT_TERMINALS[i]?.name ?? `Terminal ${i + 1}`, start: t.start, end: t.end, state, built: false, satellites: [] };
  });

  // The airport starts being built on the first registered week: the week the
  // app was first opened, or the week of the earliest session if that is older.
  // Weeks before it are not shown at all.
  const earliest = sessions.length ? dayKey(weekStart(new Date(sessions[sessions.length - 1].start_at))) : settings.openedOn;
  const startKey = earliest < settings.openedOn ? earliest : settings.openedOn;

  // Blocus weeks are military for good, also after the blocus.
  const periods = warPeriods(settings);

  const weeks: AirportWeek[] = [];
  let letterIdx = 0;
  let weekNo = 0;
  for (const t of terminals) {
    // First Monday on or after the terminal start.
    let m = weekStart(parseDay(t.start));
    if (dayKey(m) < t.start) m = addDays(m, 7);
    while (dayKey(m) <= t.end) {
      const key = dayKey(m);
      if (key < startKey) {
        m = addDays(m, 7);
        continue;
      }
      weekNo++;
      let sat = t.satellites.find((x) => x.monthIndex === m.getMonth());
      if (!sat) {
        sat = { letter: String.fromCharCode(65 + letterIdx++), month: MONTH_NAMES[m.getMonth()], monthIndex: m.getMonth(), terminal: t.index, built: false, weeks: [] };
        t.satellites.push(sat);
      }
      const closedAt = settings.earlyEnds[key];
      const list = (byWeek.get(key) ?? []).filter((s) => !closedAt || s.start_at <= closedAt);
      const hoursMs = list.reduce((a, s) => a + s.duration_ms, 0);

      let status: WeekStatus;
      if (key > thisMonday) status = "future";
      else if (key < settings.openedOn) status = hoursMs > 0 ? "parked" : "unopened";
      else if (key === thisMonday && !closedAt) status = "building";
      else status = hoursMs > 0 ? "parked" : "wreck";
      // Holidays without study: no wreck and no empty gate, but the holiday plane.
      const holiday = hoursMs <= 0 && (status === "wreck" || status === "building") ? holidayFor(key, settings.holidays) : null;
      if (holiday && status === "wreck") status = "parked";

      const cls = status === "wreck" || holiday ? null : classFor(hoursMs, settings);
      const courseMap = new Map<string, { name: string; color: string; ms: number }>();
      for (const s of list) {
        const name = s.course_name ?? "No course";
        const e = courseMap.get(name) ?? { name, color: s.course_color ?? "#c4c4bd", ms: 0 };
        e.ms += s.duration_ms;
        courseMap.set(name, e);
      }
      const dayLog: number[] = [];
      let todayIndex = -1;
      const todayKey = dayKey(new Date());
      for (let d = 0; d < 7; d++) {
        const dk = dayKey(addDays(m, d));
        if (dk === todayKey) todayIndex = d;
        dayLog.push(list.filter((s) => dayKey(new Date(s.start_at)) === dk).reduce((a, s) => a + s.duration_ms, 0));
      }
      const war = holiday ? null : warFor(key, periods);
      const mdl = holiday ? HOLIDAY_MODELS[holiday.season] : cls ? modelFor(cls.id, key, !!war) : null;
      const seed = seedOf(key, paintOf(key, settings.paints));
      const lv = mdl ? liveryFor(seed, mdl, war) : null;
      const w: AirportWeek = {
        key,
        seed,
        number: weekNo,
        range: fmtWeekRange(m),
        terminal: t.index,
        satellite: sat.letter,
        month: sat.month,
        gate: sat.weeks.length + 1,
        code: `${sat.letter}${sat.weeks.length + 1}`,
        status,
        hoursMs,
        sessions: list.length,
        planeId: status === "wreck" ? EMPTY_WEEK.id : cls?.id ?? null,
        planeName: status === "wreck" ? EMPTY_WEEK.name : holiday ? HOLIDAY_PLANE : cls?.name ?? null,
        size: holiday ? 2 : cls?.size ?? 0,
        modelId: mdl?.id ?? null,
        modelName: mdl?.name ?? null,
        airline: lv?.airline.name ?? null,
        registration: lv?.registration ?? null,
        closedEarly: !!closedAt,
        courses: [...courseMap.values()].sort((a, b) => b.ms - a.ms),
        dayLog,
        todayIndex,
        war,
        holiday,
      };
      sat.weeks.push(w);
      weeks.push(w);
      if (status !== "future" && status !== "unopened") {
        sat.built = true;
        t.built = true;
      }
      m = addDays(m, 7);
    }
  }

  const built = weeks.filter((w) => w.status !== "future" && w.status !== "unopened");
  return {
    id: year.id,
    label: year.label,
    terminals,
    weeks,
    current: weeks.find((w) => w.key === thisMonday) ?? null,
    totals: {
      gates: built.length,
      satellites: terminals.reduce((a, t) => a + t.satellites.filter((s) => s.built).length, 0),
      sessions: built.reduce((a, w) => a + w.sessions, 0),
      hoursMs: built.reduce((a, w) => a + w.hoursMs, 0),
    },
  };
}

/** The school year containing today (or the requested id). */
export function getYear(uid: number, id?: string): AirportYear {
  const s = getSettings(uid);
  const today = dayKey(new Date());
  const year =
    s.schoolYears.find((y) => y.id === id) ??
    s.schoolYears.find((y) => y.terminals[0].start <= today && today <= y.terminals[2].end) ??
    s.schoolYears[s.schoolYears.length - 1];
  return buildYear(year, { settings: s, sessions: finishedSessions(uid) });
}
