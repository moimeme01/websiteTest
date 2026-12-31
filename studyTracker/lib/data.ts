import { cleanPaint, type PaintFrom } from "./paint";
import { DEFAULT_INTERVAL, INTERVALS, airport, type JourneyPlan } from "./journey";
import { db, nowIso } from "./db";
import { HttpError } from "./auth";
import { PLANE_CLASSES } from "@/config/planes";
import { DEFAULT_DAILY_GOAL_MIN, DEFAULT_TERMINALS, DEFAULT_WEEKLY_GOAL_H, SCHOOL_YEAR_START_MONTH } from "@/config/airport";
import { dayKey, weekStart } from "./time";
import type { BlocusPeriod } from "./war";
import type { HolidayPeriod } from "./holiday";
import { cleanJob, type Job } from "./job";

/**
 * Everything here belongs to one user: the first argument `uid` is always the
 * id of the logged-in user, and every query filters on it.
 */

/* ---------- Types ---------- */

export type Course = { id: number; name: string; color: string; archived: number; created_at: string };
export type Activity = { id: number; name: string; created_at: string };
export type SessionRow = {
  id: number;
  course_id: number | null;
  activity_id: number | null;
  notes: string;
  start_at: string;
  end_at: string | null;
  paused_ms: number;
  paused_at: string | null;
  needs_details: number;
  created_at: string;
  /** Last sign of life from the page while the timer runs. */
  ping_at?: string | null;
};
export type Session = SessionRow & {
  course_name: string | null;
  course_color: string | null;
  activity_name: string | null;
  duration_ms: number;
};

export type SchoolYear = {
  id: string; // e.g. "2026-27"
  label: string; // e.g. "2026–27"
  terminals: { start: string; end: string }[]; // yyyy-mm-dd, 3 entries
};

export type Settings = {
  name: string;
  dailyGoalMin: number;
  weeklyGoalH: number;
  /** Monday (yyyy-mm-dd) of the week the app was first opened. Weeks before it are never built. */
  openedOn: string;
  schoolYears: SchoolYear[];
  /** Overrides for PLANE_CLASSES min hours, by class id. */
  planeThresholds: Record<string, number>;
  /** Weeks ended early: Monday (yyyy-mm-dd) → ISO time it was closed. */
  earlyEnds: Record<string, string>;
  /** Blocus (war) periods, see lib/war.ts. */
  blocus: BlocusPeriod[];
  /** Blocus periods removed from the list after they started: their weeks stay military. */
  blocusPast: BlocusPeriod[];
  /** I may send voice messages at the friends' zone. */
  voiceSend: boolean;
  /** Voice messages play by themselves. Off: a silent question instead. */
  voiceHear: boolean;
  /** The timer in a small window on top of the other apps. */
  widget: boolean;
  /** The journey, see lib/journey.ts: on, the airport it leaves from ("" = not chosen) and minutes between two airports. */
  journey: boolean;
  departure: string;
  milestoneMin: number;
  /** The paint chosen for the planes, week by week, see lib/paint.ts. */
  paints: PaintFrom[];
  /** Holiday periods, see lib/holiday.ts. */
  holidays: HolidayPeriod[];
  /** Last app version whose "What's new" the user has seen. */
  seenVersion: string;
  /** The tour of the first visit was closed, see config/tour.ts. */
  tourSeen: boolean;
  /** Monday of the week whose opening departure (recap of the week before) was played. */
  recapWeek: string;
  /** The newest page of the logbook that was read, yyyy-mm-dd. */
  diarySeen: string;
  /** What friends see: that you are studying right now, and which course. */
  shareStudying: boolean;
  shareCourse: boolean;
  /** Tell me when a friend starts studying (boarding pass and bell). */
  notifyFriends: boolean;
  /** Newest friend session seen in the bell: later ones count as new. */
  bellSeen: number;
};

/* ---------- Sessions ---------- */

export function durationMs(s: Pick<SessionRow, "start_at" | "end_at" | "paused_ms" | "paused_at">, now = Date.now()): number {
  const start = Date.parse(s.start_at);
  const end = s.end_at ? Date.parse(s.end_at) : s.paused_at ? Date.parse(s.paused_at) : now;
  return Math.max(0, end - start - (s.paused_ms || 0));
}

const SESSION_SELECT = `
  SELECT s.*, c.name AS course_name, c.color AS course_color, a.name AS activity_name
  FROM sessions s
  LEFT JOIN courses c ON c.id = s.course_id
  LEFT JOIN activities a ON a.id = s.activity_id`;

function withDuration(rows: (SessionRow & { course_name: string | null; course_color: string | null; activity_name: string | null })[]): Session[] {
  return rows.map((r) => ({ ...r, duration_ms: durationMs(r) }));
}

/** All finished sessions (timer stopped and details saved). */
export function finishedSessions(uid: number): Session[] {
  return withDuration(db().prepare(`${SESSION_SELECT} WHERE s.user_id = ? AND s.end_at IS NOT NULL AND s.needs_details = 0 ORDER BY s.start_at DESC`).all(uid) as never);
}

export function getSession(uid: number, id: number): Session | null {
  const r = db().prepare(`${SESSION_SELECT} WHERE s.user_id = ? AND s.id = ?`).get(uid, id);
  return r ? withDuration([r as never])[0] : null;
}

export type SessionFilter = { q?: string; courseId?: number; from?: string; to?: string };

export function listSessions(uid: number, f: SessionFilter = {}): Session[] {
  const where = ["s.user_id = ?", "s.needs_details = 0"];
  const args: unknown[] = [uid];
  if (f.q) {
    where.push("(s.notes LIKE ? OR c.name LIKE ? OR a.name LIKE ?)");
    args.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`);
  }
  if (f.courseId) {
    where.push("s.course_id = ?");
    args.push(f.courseId);
  }
  if (f.from) {
    where.push("s.start_at >= ?");
    args.push(new Date(f.from + "T00:00:00").toISOString());
  }
  if (f.to) {
    where.push("s.start_at < ?");
    const d = new Date(f.to + "T00:00:00");
    d.setDate(d.getDate() + 1);
    args.push(d.toISOString());
  }
  return withDuration(db().prepare(`${SESSION_SELECT} WHERE ${where.join(" AND ")} ORDER BY s.start_at DESC`).all(...args) as never);
}

export type SessionInput = { course_id: number | null; activity_id: number | null; notes: string; start_at: string; end_at: string };

/** The course or activity id if it is this user's own, or an error. */
function own(uid: number, table: "courses" | "activities", id: number | null): number | null {
  if (id === null || id === undefined) return null;
  if (!db().prepare(`SELECT 1 FROM ${table} WHERE id = ? AND user_id = ?`).get(id, uid)) throw new HttpError(table === "courses" ? "Course not found" : "Activity not found", 404);
  return id;
}

/** A date from the page, as a clean ISO time. */
function time(v: string): string {
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new HttpError("This date can't be read.");
  return new Date(t).toISOString();
}

export function createSession(uid: number, i: SessionInput): number {
  const r = db()
    .prepare(`INSERT INTO sessions (user_id, course_id, activity_id, notes, start_at, end_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(uid, own(uid, "courses", i.course_id), own(uid, "activities", i.activity_id), i.notes ?? "", time(i.start_at), time(i.end_at), nowIso());
  return Number(r.lastInsertRowid);
}

export function updateSession(uid: number, id: number, i: Partial<SessionInput> & { needs_details?: number; paused_ms?: number }) {
  const cur = db().prepare("SELECT * FROM sessions WHERE id = ? AND user_id = ?").get(id, uid) as SessionRow | undefined;
  if (!cur) throw new HttpError("Session not found", 404);
  const next = { ...cur, ...i };
  db()
    .prepare(`UPDATE sessions SET course_id=?, activity_id=?, notes=?, start_at=?, end_at=?, needs_details=?, paused_ms=? WHERE id=? AND user_id=?`)
    .run(own(uid, "courses", next.course_id), own(uid, "activities", next.activity_id), next.notes ?? "", time(next.start_at), next.end_at ? time(next.end_at) : null, next.needs_details, next.paused_ms, id, uid);
}

export function deleteSessions(uid: number, ids: number[]) {
  const st = db().prepare("DELETE FROM sessions WHERE id = ? AND user_id = ?");
  db().transaction(() => ids.forEach((id) => st.run(id, uid)))();
}

/* ---------- Active timer ---------- */

/*
 * The running session lives in the database, not in the page: closing the tab,
 * losing the connection or logging out never stops it. `at` is when the button
 * was pressed: earlier than now when the page was offline at that moment.
 */

/** The running/paused session, or the stopped one still waiting for its details. */
export function currentSession(uid: number): SessionRow | null {
  return (db().prepare("SELECT * FROM sessions WHERE user_id = ? AND (end_at IS NULL OR needs_details = 1) ORDER BY id DESC LIMIT 1").get(uid) as SessionRow) ?? null;
}

const iso = (ms: number) => new Date(ms).toISOString();

export function startTimer(uid: number, at = Date.now(), job: unknown = null): SessionRow {
  return db().transaction(() => {
    const cur = currentSession(uid);
    if (cur) return cur;
    db().prepare("INSERT INTO sessions (user_id, start_at, created_at, ping_at) VALUES (?, ?, ?, ?)").run(uid, iso(at), nowIso(), nowIso());
    setJob(uid, job);
    return currentSession(uid)!;
  })();
}

/** The course and activity of a session, as chosen on the boarding pass. */
export function jobOf(s: SessionRow): Job | null {
  const course = s.course_id ? (db().prepare("SELECT id, name, color FROM courses WHERE id = ?").get(s.course_id) as Job["course"]) : null;
  const activity = s.activity_id ? (db().prepare("SELECT id, name FROM activities WHERE id = ?").get(s.activity_id) as Job["activity"]) : null;
  return cleanJob({ course: course ?? null, activity: activity ?? null });
}

/**
 * Set the course and activity of the current session. A new name is created
 * first (or found, if it exists already). Something that can't be used, such
 * as a course deleted in another tab, is left empty: it must never stop the
 * timer from starting.
 */
export function setJob(uid: number, input: unknown) {
  db().transaction(() => {
    const cur = currentSession(uid);
    if (!cur) return;
    const j = (input ?? {}) as { [k in "course" | "activity"]?: { id?: unknown; name?: unknown; color?: unknown } | null };
    const pick = (table: "courses" | "activities", v: { id?: unknown; name?: unknown; color?: unknown } | null | undefined): number | null => {
      if (!v) return null;
      if (v.id != null) return (db().prepare(`SELECT id FROM ${table} WHERE id = ? AND user_id = ?`).get(Number(v.id), uid) as { id: number } | undefined)?.id ?? null;
      const name = String(v.name ?? "").trim().slice(0, 80);
      if (!name) return null;
      const all = table === "courses" ? listCourses(uid, false) : listActivities(uid);
      const known = all.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (known) return known.id;
      return table === "courses" ? createCourse(uid, name, /^#[0-9a-f]{6}$/i.test(String(v.color)) ? String(v.color) : "#8fa9bf") : createActivity(uid, name);
    };
    db().prepare("UPDATE sessions SET course_id = ?, activity_id = ? WHERE id = ?").run(pick("courses", j.course), pick("activities", j.activity), cur.id);
  })();
}

export function pauseTimer(uid: number, at = Date.now()) {
  const cur = currentSession(uid);
  if (!cur || cur.end_at || cur.paused_at) return;
  db().prepare("UPDATE sessions SET paused_at = ? WHERE id = ?").run(iso(Math.max(at, Date.parse(cur.start_at) + cur.paused_ms)), cur.id);
}

export function resumeTimer(uid: number, at = Date.now()) {
  const cur = currentSession(uid);
  if (!cur) return;
  if (cur.paused_at) {
    const extra = Math.max(0, at - Date.parse(cur.paused_at));
    db().prepare("UPDATE sessions SET paused_at = NULL, paused_ms = paused_ms + ?, ping_at = ? WHERE id = ?").run(extra, nowIso(), cur.id);
  } else if (cur.end_at && cur.needs_details) {
    // "Resume timer" from the end-session dialog: the gap counts as a pause.
    const extra = Math.max(0, at - Date.parse(cur.end_at));
    db().prepare("UPDATE sessions SET end_at = NULL, needs_details = 0, paused_ms = paused_ms + ?, ping_at = ? WHERE id = ?").run(extra, nowIso(), cur.id);
  }
}

export function stopTimer(uid: number, at = Date.now()) {
  const cur = currentSession(uid);
  if (!cur || cur.end_at) return;
  let pausedMs = cur.paused_ms;
  const end = Math.max(at, Date.parse(cur.start_at) + cur.paused_ms, cur.paused_at ? Date.parse(cur.paused_at) : 0);
  if (cur.paused_at) pausedMs += end - Date.parse(cur.paused_at);
  db().prepare("UPDATE sessions SET end_at = ?, paused_at = NULL, paused_ms = ?, needs_details = 1 WHERE id = ?").run(iso(end), pausedMs, cur.id);
}

export function discardCurrent(uid: number) {
  const cur = currentSession(uid);
  if (cur) db().prepare("DELETE FROM sessions WHERE id = ?").run(cur.id);
}

/** The page is open and the timer runs. */
export function pingTimer(uid: number) {
  db().prepare("UPDATE sessions SET ping_at = ? WHERE user_id = ? AND end_at IS NULL").run(nowIso(), uid);
}

/* ---------- Courses & activities ---------- */

export function listCourses(uid: number, includeArchived = true): Course[] {
  return db().prepare(`SELECT * FROM courses WHERE user_id = ? ${includeArchived ? "" : "AND archived = 0"} ORDER BY archived, name COLLATE NOCASE`).all(uid) as Course[];
}
export function createCourse(uid: number, name: string, color: string): number {
  return Number(db().prepare("INSERT INTO courses (user_id, name, color, created_at) VALUES (?, ?, ?, ?)").run(uid, name.trim(), color, nowIso()).lastInsertRowid);
}
export function updateCourse(uid: number, id: number, f: { name?: string; color?: string; archived?: number }) {
  const cur = db().prepare("SELECT * FROM courses WHERE id = ? AND user_id = ?").get(id, uid) as Course;
  if (!cur) throw new HttpError("Course not found", 404);
  const n = { name: String(f.name ?? cur.name), color: String(f.color ?? cur.color), archived: Number(f.archived ?? cur.archived) ? 1 : 0 };
  db().prepare("UPDATE courses SET name=?, color=?, archived=? WHERE id=? AND user_id=?").run(n.name.trim(), n.color, n.archived, id, uid);
}
export function deleteCourse(uid: number, id: number) {
  db().prepare("DELETE FROM courses WHERE id = ? AND user_id = ?").run(id, uid);
}

export function listActivities(uid: number): Activity[] {
  return db().prepare("SELECT * FROM activities WHERE user_id = ? ORDER BY name COLLATE NOCASE").all(uid) as Activity[];
}
export function createActivity(uid: number, name: string): number {
  return Number(db().prepare("INSERT INTO activities (user_id, name, created_at) VALUES (?, ?, ?)").run(uid, name.trim(), nowIso()).lastInsertRowid);
}
export function updateActivity(uid: number, id: number, name: string) {
  db().prepare("UPDATE activities SET name=? WHERE id=? AND user_id=?").run(name.trim(), id, uid);
}
export function deleteActivity(uid: number, id: number) {
  db().prepare("DELETE FROM activities WHERE id = ? AND user_id = ?").run(id, uid);
}

/* ---------- Settings ---------- */

export function schoolYearFor(date: Date): SchoolYear {
  const y = date.getMonth() + 1 >= SCHOOL_YEAR_START_MONTH ? date.getFullYear() : date.getFullYear() - 1;
  const iso = (year: number, [m, d]: [number, number]) => `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const yearOf = (m: number) => (m >= SCHOOL_YEAR_START_MONTH ? y : y + 1);
  return {
    id: `${y}-${String((y + 1) % 100).padStart(2, "0")}`,
    label: `${y}–${String((y + 1) % 100).padStart(2, "0")}`,
    terminals: DEFAULT_TERMINALS.map((t) => ({ start: iso(yearOf(t.start[0]), t.start), end: iso(yearOf(t.end[0]), t.end) })),
  };
}

function defaults(): Settings {
  const today = new Date();
  return {
    name: "",
    dailyGoalMin: DEFAULT_DAILY_GOAL_MIN,
    weeklyGoalH: DEFAULT_WEEKLY_GOAL_H,
    openedOn: dayKey(weekStart(today)),
    schoolYears: [schoolYearFor(today)],
    planeThresholds: {},
    earlyEnds: {},
    blocus: [],
    blocusPast: [],
    paints: [],
    holidays: [],
    seenVersion: "",
    tourSeen: false,
    recapWeek: "",
    diarySeen: "",
    shareStudying: true,
    shareCourse: true,
    notifyFriends: true,
    bellSeen: 0,
    voiceSend: false,
    voiceHear: false,
    widget: false,
    journey: false,
    departure: "",
    milestoneMin: DEFAULT_INTERVAL,
  };
}

export function getSettings(uid: number): Settings {
  const rows = db().prepare("SELECT key, value FROM settings WHERE user_id = ?").all(uid) as { key: string; value: string }[];
  const d = defaults();
  if (rows.length === 0) {
    saveSettings(uid, d); // first launch: remember when the airport opened
    return d;
  }
  const s: Record<string, unknown> = { ...d };
  for (const r of rows) s[r.key] = JSON.parse(r.value);
  const out = s as Settings;
  // Always make sure the current school year exists.
  const cur = schoolYearFor(new Date());
  if (!out.schoolYears.some((y) => y.id === cur.id)) {
    out.schoolYears = [...out.schoolYears, cur].sort((a, b) => a.id.localeCompare(b.id));
    saveSettings(uid, { schoolYears: out.schoolYears });
  }
  return out;
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const text = (v: unknown, max: number) => String(v ?? "").slice(0, max);
const num = (v: unknown, min: number, max: number, or: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : or);

/**
 * Check values before they are stored. Friends' airports are drawn from their
 * settings, so nobody may store something that breaks another user's page.
 */
function clean<K extends keyof Settings>(key: K, v: unknown): unknown {
  const bad = () => new HttpError(`This setting can't be saved: ${key}`);
  const periods = (list: unknown, max: number) => {
    if (!Array.isArray(list) || list.length > max) throw bad();
    return list.map((p: BlocusPeriod) => ({
      id: text(p.id, 80),
      name: text(p.name, 60),
      start: isDay(p.start) ? p.start : "",
      end: isDay(p.end) ? p.end : "",
      country: text(p.country, 40),
      colors: [0, 1, 2].map((i) => (/^#[0-9a-f]{6}$/i.test(p.colors?.[i] ?? "") ? p.colors[i] : "#888888")),
      stripes: p.stripes === "h" ? "h" : "v",
      branches: (Array.isArray(p.branches) ? p.branches : []).slice(0, 20).map((b) => text(b, 40)),
    }));
  };
  switch (key) {
    case "dailyGoalMin":
      return num(v, 1, 1440, DEFAULT_DAILY_GOAL_MIN);
    case "weeklyGoalH":
      return num(v, 1, 168, DEFAULT_WEEKLY_GOAL_H);
    case "openedOn":
      if (!isDay(v)) throw bad();
      return v;
    case "schoolYears":
      if (!Array.isArray(v) || !v.length || v.length > 20) throw bad();
      return v.map((y: SchoolYear) => {
        if (!Array.isArray(y.terminals) || y.terminals.length !== 3) throw bad();
        for (const t of y.terminals) if (!isDay(t.start) || !isDay(t.end) || Date.parse(t.end) - Date.parse(t.start) > 400 * 86_400_000) throw new HttpError("Check the terminal dates: each one needs a start and an end, less than a year apart.");
        return { id: text(y.id, 20), label: text(y.label, 20), terminals: y.terminals.map((t) => ({ start: t.start, end: t.end })) };
      });
    case "planeThresholds":
      return Object.fromEntries(Object.entries((v ?? {}) as object).filter(([k]) => PLANE_CLASSES.some((c) => c.id === k)).map(([k, h]) => [k, num(h, 0, 168, 0)]));
    case "earlyEnds":
      return Object.fromEntries(Object.entries((v ?? {}) as object).filter(([k, t]) => isDay(k) && !Number.isNaN(Date.parse(String(t)))).slice(0, 500));
    case "blocus":
      return periods(v, 6);
    case "blocusPast":
      return periods(v, 60);
    case "holidays":
      if (!Array.isArray(v) || v.length > 20) throw bad();
      return v.map((p: HolidayPeriod) => ({ id: text(p.id, 80), name: text(p.name, 60), start: isDay(p.start) ? p.start : "", end: isDay(p.end) ? p.end : "" }));
    case "paints":
      if (!Array.isArray(v)) throw bad();
      return v.filter((p: PaintFrom) => isDay(p?.from)).slice(-300).map((p: PaintFrom) => ({ from: p.from, paint: cleanPaint(p.paint) }));
    case "shareStudying":
    case "shareCourse":
    case "notifyFriends":
    case "tourSeen":
    case "voiceSend":
    case "voiceHear":
    case "widget":
    case "journey":
      return !!v;
    case "departure":
      if (v !== "" && !airport(String(v))) throw bad();
      return v;
    case "milestoneMin":
      return INTERVALS.includes(Number(v)) ? Number(v) : DEFAULT_INTERVAL;
    case "bellSeen":
      return num(v, 0, Number.MAX_SAFE_INTEGER, 0);
    default:
      return text(v, 60);
  }
}

export function saveSettings(uid: number, input: Partial<Settings>) {
  const patch = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, clean(k as keyof Settings, v)]));
  const st = db().prepare("INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value");
  db().transaction(() => {
    for (const [k, v] of Object.entries(patch)) st.run(uid, k, JSON.stringify(v));
  })();
}

/** The journey of this user, or null when it is off or has no departure yet. */
export const journeyOf = (s: Settings): JourneyPlan | null => (s.journey && s.departure ? { from: s.departure, every: s.milestoneMin } : null);

/** Plane classes with any threshold overrides from Settings applied. */
export function planeClasses(s: Settings) {
  return PLANE_CLASSES.map((c) => ({ ...c, minHours: s.planeThresholds[c.id] ?? c.minHours })).sort((a, b) => a.minHours - b.minHours);
}

/* ---------- Data tools ---------- */

/** Delete this user's study data (the account and the friends stay). */
export function wipeAll(uid: number) {
  db().transaction(() => {
    const { tourSeen } = getSettings(uid);
    for (const t of ["sessions", "courses", "activities", "settings", "diary", "lounge_recaps"]) db().prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(uid);
    // The tour is shown once per account, also after a fresh start.
    if (tourSeen) saveSettings(uid, { ...defaults(), tourSeen });
  })();
}

export function exportAll(uid: number) {
  const all = (sql: string) => db().prepare(sql).all(uid);
  return {
    app: "airport-study-tracker",
    version: 1,
    exported_at: nowIso(),
    courses: all("SELECT id, name, color, archived, created_at FROM courses WHERE user_id = ?"),
    activities: all("SELECT id, name, created_at FROM activities WHERE user_id = ?"),
    sessions: all("SELECT id, course_id, activity_id, notes, start_at, end_at, paused_ms, created_at FROM sessions WHERE user_id = ? AND end_at IS NOT NULL AND needs_details = 0"),
    settings: all("SELECT key, value FROM settings WHERE user_id = ?"),
  };
}

/**
 * Replace this user's data with a backup. Backups from versions before 3.0
 * work too. Rows get new ids, because the old ones may belong to someone else.
 */
export function importAll(uid: number, data: ReturnType<typeof exportAll>) {
  if (data?.app !== "airport-study-tracker" || ![data.courses, data.activities, data.sessions, data.settings].every(Array.isArray)) throw new HttpError("This file is not a backup from this app.");
  const known = new Set(Object.keys(defaults()));
  const day = (v: unknown) => {
    const t = Date.parse(String(v));
    if (Number.isNaN(t)) throw new HttpError("This backup holds a date that can't be read.");
    return new Date(t).toISOString();
  };
  const d = db();
  d.transaction(() => {
    wipeAll(uid);
    const courseIds = new Map<unknown, number>();
    const activityIds = new Map<unknown, number>();
    for (const r of data.courses as Course[]) {
      const id = createCourse(uid, String(r.name), String(r.color));
      if (r.archived) updateCourse(uid, id, { archived: 1 });
      courseIds.set(r.id, id);
    }
    for (const r of data.activities as Activity[]) activityIds.set(r.id, createActivity(uid, String(r.name)));
    const is = d.prepare("INSERT INTO sessions (user_id, course_id, activity_id, notes, start_at, end_at, paused_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const r of data.sessions as SessionRow[])
      is.run(uid, courseIds.get(r.course_id) ?? null, activityIds.get(r.activity_id) ?? null, String(r.notes ?? ""), day(r.start_at), day(r.end_at), Number(r.paused_ms) || 0, day(r.created_at ?? r.start_at));
    for (const r of data.settings as { key: string; value: string }[]) if (known.has(r.key)) saveSettings(uid, { [r.key]: JSON.parse(r.value) });
  })();
}
