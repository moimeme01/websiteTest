import { paintOf } from "./paint";
import { finishedSessions, getSettings, listActivities, listCourses, planeClasses, type Session } from "./data";
import { classFor, getYear, nextClass } from "./airport";
import { weekRecap } from "./recap";
import { addDays, DAY_MS, dayKey, fmtShortDate, parseDay, startOfDay, weekStart, WEEKDAYS } from "./time";

const H = 3_600_000;

function dailyTotals(sessions: Session[]) {
  const m = new Map<string, number>();
  for (const s of sessions) {
    const k = dayKey(new Date(s.start_at));
    m.set(k, (m.get(k) ?? 0) + s.duration_ms);
  }
  return m;
}

export function dashboardStats(uid: number) {
  const sessions = finishedSessions(uid);
  const settings = getSettings(uid);
  const now = new Date();
  const today = dayKey(now);
  const daily = dailyTotals(sessions);
  const todayMs = daily.get(today) ?? 0;

  const studyDays = [...daily.entries()].filter(([, v]) => v > 0);
  const lowerCount = studyDays.filter(([, v]) => v < todayMs).length;
  const percentile = studyDays.length ? Math.round((lowerCount / studyDays.length) * 100) : 0;
  const rank = studyDays.filter(([, v]) => v > todayMs).length + 1;

  // Calendar: current month (Mon-first grid).
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const calendar = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => {
      const k = dayKey(new Date(now.getFullYear(), now.getMonth(), i + 1));
      return { day: i + 1, ms: daily.get(k) ?? 0, future: k > today, today: k === today };
    }),
  ];

  const totalMs = sessions.reduce((a, s) => a + s.duration_ms, 0);
  const wk = weekStart(now);
  const weekMs = sessions.filter((s) => new Date(s.start_at) >= wk).reduce((a, s) => a + s.duration_ms, 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthMs = sessions.filter((s) => new Date(s.start_at) >= monthStart).reduce((a, s) => a + s.duration_ms, 0);

  // Courses this week.
  const weekSessions = sessions.filter((s) => new Date(s.start_at) >= wk);
  const courses = listCourses(uid, false).map((c) => ({
    name: c.name,
    color: c.color,
    hours: Math.round((weekSessions.filter((s) => s.course_id === c.id).reduce((a, s) => a + s.duration_ms, 0) / H) * 10) / 10,
  }));

  // Streak: consecutive study days ending today (or yesterday if nothing yet today).
  let streak = 0;
  let d = todayMs > 0 ? startOfDay(now) : addDays(startOfDay(now), -1);
  while ((daily.get(dayKey(d)) ?? 0) > 0) {
    streak++;
    d = addDays(d, -1);
  }
  const lastDays = Array.from({ length: 5 }, (_, i) => {
    const day = addDays(startOfDay(now), i - 4);
    const ms = daily.get(dayKey(day)) ?? 0;
    return { label: WEEKDAYS[(day.getDay() + 6) % 7], ms, ratio: Math.min(1, ms / (settings.dailyGoalMin * 60000)) };
  });

  // Weekly activity: this week vs average of previous 4 weeks, by weekday (hours).
  const weekly = WEEKDAYS.map((label, i) => {
    const thisWeek = (daily.get(dayKey(addDays(wk, i))) ?? 0) / H;
    let sum = 0;
    for (let w = 1; w <= 4; w++) sum += daily.get(dayKey(addDays(wk, i - 7 * w))) ?? 0;
    return { day: label, thisWeek: Math.round(thisWeek * 10) / 10, average: Math.round((sum / 4 / H) * 10) / 10 };
  });

  const year = getYear(uid);
  const current = year.current;
  // The week before this one (may be in last school year: then there is no transition from it).
  const prevWeek = current ? (year.weeks[year.weeks.indexOf(current) - 1] ?? null) : null;
  const curMs = current?.hoursMs ?? weekMs;
  const nc = nextClass(curMs, settings);
  const cls = classFor(curMs, settings);
  const sunday = addDays(wk, 7);
  const daysLeft = Math.max(0, Math.ceil((sunday.getTime() - now.getTime()) / DAY_MS));

  return {
    settings,
    todayMs,
    goalMs: settings.dailyGoalMin * 60000,
    percentile,
    rank,
    studyDayCount: studyDays.length,
    calendar,
    recent: sessions.slice(0, 5),
    todayCount: sessions.filter((s) => dayKey(new Date(s.start_at)) === today).length,
    dailyAvgMs: studyDays.length ? totalMs / studyDays.length : 0,
    sessionAvgMs: sessions.length ? totalMs / sessions.length : 0,
    weekMs,
    monthMs,
    weeklyGoalMs: settings.weeklyGoalH * H,
    monthlyGoalMs: settings.weeklyGoalH * H * (daysInMonthOf(now) / 7),
    courses,
    streak,
    lastDays,
    weekly,
    year,
    plane: {
      hoursMs: curMs,
      className: current?.holiday ? current.planeName : cls?.name ?? null,
      size: cls?.size ?? 0,
      next: nc ? { name: nc.name, minMs: nc.minHours * H } : null,
      nextSize: nc?.size ?? null,
      modelId: current?.modelId ?? null,
      modelName: current?.modelName ?? null,
      daysLeft,
      weekKey: current?.key ?? dayKey(wk),
      seed: current?.seed ?? dayKey(wk),
      paint: paintOf(dayKey(wk), settings.paints),
      weekStartIso: wk.toISOString(),
      status: (!current ? "closed" : current.status === "building" ? "building" : "parked") as "closed" | "building" | "parked",
      classes: planeClasses(settings).map((c) => ({ id: c.id, name: c.name, minHours: c.minHours, size: c.size })),
      war: current?.war ?? null,
      holiday: current?.holiday ?? null,
      /** The departure of last week's plane was already played this week. */
      departed: settings.recapWeek === (current?.key ?? ""),
      /** Last week's gate and its numbers, for the departure that opens a new week. */
      prev: prevWeek
        ? {
            key: prevWeek.key,
            seed: prevWeek.seed,
            code: prevWeek.code,
            className: prevWeek.planeName ?? "",
            modelName: prevWeek.modelName ?? "",
            registration: prevWeek.registration ?? "",
            recap: weekRecap({ weekKey: prevWeek.key, range: prevWeek.range, goalMs: settings.weeklyGoalH * H, sessions, closedAt: settings.earlyEnds[prevWeek.key] }),
            modelId: prevWeek.holiday ? null : prevWeek.modelId, // nothing to recap
            tier: prevWeek.planeId ? planeClasses(settings).findIndex((c) => c.id === prevWeek.planeId) : -1, war: prevWeek.war,
          }
        : null,
    },
  };
}

function daysInMonthOf(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export function analyticsStats(uid: number) {
  const sessions = finishedSessions(uid);
  const courses = listCourses(uid);
  const now = new Date();
  const today = startOfDay(now);
  const daily = dailyTotals(sessions);

  // Study time by course, last 60 days.
  const byCourseDay = new Map<string, Map<number, number>>();
  for (const s of sessions) {
    const k = dayKey(new Date(s.start_at));
    if (!byCourseDay.has(k)) byCourseDay.set(k, new Map());
    const m = byCourseDay.get(k)!;
    m.set(s.course_id ?? 0, (m.get(s.course_id ?? 0) ?? 0) + s.duration_ms);
  }
  const courseKeys = courses.map((c) => ({ key: `c${c.id}`, id: c.id, name: c.name, color: c.color }));
  const area = Array.from({ length: 60 }, (_, i) => {
    const d = addDays(today, i - 59);
    const m = byCourseDay.get(dayKey(d));
    const row: Record<string, number | string> = { day: `${d.getDate()}/${d.getMonth() + 1}` };
    for (const c of courseKeys) row[c.key] = m ? Math.round(((m.get(c.id) ?? 0) / H) * 100) / 100 : 0;
    return row;
  });

  // Lifetime & records.
  const totalMs = sessions.reduce((a, s) => a + s.duration_ms, 0);
  const days = [...daily.entries()].filter(([, v]) => v > 0);
  const maxDay = Math.max(0, ...days.map(([, v]) => v));
  const longest = Math.max(0, ...sessions.map((s) => s.duration_ms));
  const rolling = (n: number) => {
    if (!days.length) return 0;
    const sorted = days.map(([k]) => parseDay(k)).sort((a, b) => a.getTime() - b.getTime());
    let best = 0;
    for (const start of sorted) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += daily.get(dayKey(addDays(start, i))) ?? 0;
      best = Math.max(best, sum);
    }
    return best;
  };
  const year = getYear(uid);
  const builtWeeks = year.weeks.filter((w) => w.status === "parked" || w.status === "building");
  const biggest = [...year.weeks].sort((a, b) => b.hoursMs - a.hoursMs)[0];

  // Heatmaps: last 53 weeks, Monday-first columns.
  const startHeat = addDays(weekStart(today), -52 * 7);
  const heatDays = Array.from({ length: 53 * 7 }, (_, i) => addDays(startHeat, i));
  const countByDay = new Map<string, number>();
  for (const s of sessions) {
    const k = dayKey(new Date(s.start_at));
    countByDay.set(k, (countByDay.get(k) ?? 0) + 1);
  }
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const heat = heatDays.map((d) => {
    const k = dayKey(d);
    const top = [...(byCourseDay.get(k) ?? [])].filter(([, ms]) => ms > 0).sort((x, y) => y[1] - x[1])[0];
    const course = top ? courseById.get(top[0]) : undefined;
    return {
      key: k,
      date: `${WEEKDAYS[(d.getDay() + 6) % 7]} ${fmtShortDate(d)} ${d.getFullYear()}`,
      future: d > today,
      today: k === dayKey(today),
      ms: daily.get(k) ?? 0,
      count: countByDay.get(k) ?? 0,
      main: top ? { id: top[0], name: course?.name ?? "No course", color: course?.color ?? "#a9a9a2", ms: top[1] } : null,
    };
  });
  // Month names above the calendars, on the column that holds the 1st of the month.
  const heatMonths = heatDays.flatMap((d, i) => (d.getDate() === 1 && d <= today ? [{ col: Math.floor(i / 7), label: d.toLocaleString("en", { month: "short" }) }] : []));
  // Legend of "Main course of each day": the courses that appear, most days first.
  const mainCourses = new Map<number, { name: string; color: string; days: number }>();
  for (const { main } of heat) {
    if (!main) continue;
    const row = mainCourses.get(main.id) ?? { name: main.name, color: main.color, days: 0 };
    row.days++;
    mainCourses.set(main.id, row);
  }

  // By month, last 12 months.
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const ms = sessions.filter((s) => new Date(s.start_at) >= d && new Date(s.start_at) < e).reduce((a, s) => a + s.duration_ms, 0);
    return { month: d.toLocaleString("en", { month: "short" }), hours: Math.round((ms / H) * 10) / 10 };
  });

  // Average by weekday (over weeks since first session).
  const firstDay = sessions.length ? startOfDay(new Date(sessions[sessions.length - 1].start_at)) : today;
  const weeksSpan = Math.max(1, Math.ceil((today.getTime() - weekStart(firstDay).getTime() + DAY_MS) / (7 * DAY_MS)));
  const byWeekday = WEEKDAYS.map((day, i) => {
    let sum = 0;
    for (const [k, v] of daily) if ((parseDay(k).getDay() + 6) % 7 === i) sum += v;
    return { day, hours: Math.round((sum / weeksSpan / H) * 10) / 10 };
  });

  const avgByCourse = courses
    .map((c) => {
      const list = sessions.filter((s) => s.course_id === c.id);
      return { course: c.name, minutes: list.length ? Math.round(list.reduce((a, s) => a + s.duration_ms, 0) / list.length / 60000) : 0 };
    })
    .filter((x) => x.minutes > 0);

  return {
    courseKeys,
    area,
    lifetime: {
      totalMs,
      sessions: sessions.length,
      days: days.length,
      planes: builtWeeks.filter((w) => w.status === "parked" && !w.holiday).length,
      wrecks: year.weeks.filter((w) => w.status === "wreck").length,
      longest,
      maxDay,
      max7: rolling(7),
      max30: rolling(30),
      biggestWeek: biggest && biggest.hoursMs > 0 ? { ms: biggest.hoursMs, label: `W${String(biggest.number).padStart(2, "0")}` } : null,
    },
    heat,
    heatMonths,
    mainCourses: [...mainCourses.values()].sort((x, y) => y.days - x.days),
    months,
    byWeekday,
    avgByCourse,
  };
}

export function coursesStats(uid: number) {
  const sessions = finishedSessions(uid);
  const courses = listCourses(uid).map((c) => {
    const list = sessions.filter((s) => s.course_id === c.id);
    return { ...c, ms: list.reduce((a, s) => a + s.duration_ms, 0), sessions: list.length };
  });
  const wk = weekStart(new Date());
  const activities = listActivities(uid).map((a) => {
    const list = sessions.filter((s) => s.activity_id === a.id);
    const spark = Array.from({ length: 8 }, (_, i) => {
      const from = addDays(wk, (i - 7) * 7);
      const to = addDays(from, 7);
      return list.filter((s) => new Date(s.start_at) >= from && new Date(s.start_at) < to).length;
    });
    return { ...a, ms: list.reduce((x, s) => x + s.duration_ms, 0), uses: list.length, spark };
  });
  return { courses, activities, totalUses: activities.reduce((a, x) => a + x.uses, 0) };
}
