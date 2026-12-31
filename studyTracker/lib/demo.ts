/**
 * Keeps the example friends alive. Their timetable is worked out from their
 * profile and the date, so it is always the same for a given day: calling
 * `refreshDemo` writes the sessions they "did" since the last call, and leaves
 * a running timer when they are studying right now.
 */
import { db, getAppSettings, giveIslands, logEvent, nowIso, saveAppSettings } from "./db";
import { saveSettings } from "./data";
import { addDays, dayKey, weekStart } from "./time";
import { DEMO_FRIENDS, type DemoFriend } from "@/config/demo-friends";
import { SCHOOL_YEAR_START_MONTH } from "@/config/airport";

const MIN = 60_000;
const DAY = 86_400_000;
const ACTIVITIES = ["Reading", "Exercises", "Revision", "Past exams", "Flashcards"];
const NOTES = ["Chapter summary", "Exercise sheet", "Lab report", "", "", "Mock exam", "Lecture notes", ""];

function rnd(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

type Block = { start: number; end: number; course: number; activity: number | null; note: string; pauses: boolean };

/** Study blocks of one friend on one of their local days (`day` = days since 1970). */
function blocksOf(f: DemoFriend, day: number): Block[] {
  const week = Math.floor((day + 3) / 7); // Monday-based week number
  const wd = (day + 3) % 7;
  const id = `${f.username}|${day}`;
  if (rnd(`${f.username}|w${week}`) < f.skip) return [];
  if (wd === 6 && rnd(`${id}|sun`) < 0.55) return [];
  if (rnd(`${id}|off`) < 0.1) return [];
  const mood = 0.65 + rnd(`${f.username}|m${week}`) * 0.7;
  let left = (f.hours / 5.6) * mood * (wd >= 5 ? 0.7 : 1.05) * (0.7 + rnd(`${id}|d`) * 0.6) * 60;
  let t = day * DAY - f.tz * 60 * MIN + (f.wake + rnd(`${id}|s`) * 2) * 60 * MIN;
  const close = day * DAY - f.tz * 60 * MIN + 23.5 * 60 * MIN;
  // Many days have an evening part too, so somebody is studying at almost any hour.
  const evening = rnd(`${id}|eve`) < 0.65 ? day * DAY - f.tz * 60 * MIN + (17.3 + rnd(`${id}|es`) * 2.6) * 60 * MIN : 0;
  const before = left < 150 ? 0 : left < 260 ? 1 : 2; // blocks before the evening
  const out: Block[] = [];
  for (let i = 0; left > 15 && t < close && i < 9; i++) {
    if (i === before && evening > t) t = evening;
    const len = Math.round(Math.min(left, 45 + rnd(`${id}|l${i}`) * 100, (close - t) / MIN));
    if (len < 10) break;
    out.push({
      start: Math.round(t),
      end: Math.round(t + len * MIN),
      course: Math.floor(rnd(`${id}|c${i}`) * f.courses.length),
      activity: rnd(`${id}|a${i}`) < 0.85 ? Math.floor(rnd(`${id}|b${i}`) * ACTIVITIES.length) : null,
      note: NOTES[Math.floor(rnd(`${id}|n${i}`) * NOTES.length)],
      pauses: rnd(`${id}|p${i}`) < 0.2,
    });
    left -= len;
    t += (len + 12 + rnd(`${id}|r${i}`) * 50 + (i === 2 ? 45 : 0)) * MIN;
  }
  return out;
}

const demoUsers = () => db().prepare("SELECT id, username FROM users WHERE is_demo = 1").all() as { id: number; username: string }[];

declare global {
  // eslint-disable-next-line no-var
  var __airportDemoAt: number | undefined;
}

/** Bring the example friends up to date (at most every 20 seconds). */
export function refreshDemo(force = false) {
  const now = Date.now();
  if (!force && now - (globalThis.__airportDemoAt ?? 0) < 20_000) return;
  globalThis.__airportDemoAt = now;
  // Hidden: nobody sees them. When they come back, the days in between are filled in.
  if (getAppSettings().hideExamples) return;
  const users = demoUsers();
  if (!users.length) return;
  const d = db();
  d.transaction(() => {
    const ins = d.prepare("INSERT INTO sessions (user_id, course_id, activity_id, notes, start_at, end_at, paused_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const u of users) {
      const f = DEMO_FRIENDS.find((x) => x.username === u.username);
      if (!f) continue;
      const opened = d.prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'openedOn'").get(u.id) as { value: string } | undefined;
      if (!opened) continue;
      // Rewrite from the start of the last day that has something in it.
      const last = d.prepare("SELECT MAX(start_at) t FROM sessions WHERE user_id = ?").get(u.id) as { t: string | null };
      const localDay = (ms: number) => Math.floor((ms + f.tz * 60 * MIN) / DAY);
      const from = last.t ? localDay(Date.parse(last.t)) : Math.floor(Date.parse(JSON.parse(opened.value)) / DAY);
      d.prepare("DELETE FROM sessions WHERE user_id = ? AND start_at >= ?").run(u.id, new Date(from * DAY - f.tz * 60 * MIN).toISOString());
      const courses = (d.prepare("SELECT id FROM courses WHERE user_id = ? ORDER BY id").all(u.id) as { id: number }[]).map((c) => c.id);
      const acts = (d.prepare("SELECT id FROM activities WHERE user_id = ? ORDER BY id").all(u.id) as { id: number }[]).map((c) => c.id);
      for (let day = from; day <= localDay(now); day++)
        for (const b of blocksOf(f, day)) {
          if (b.start > now) break;
          const running = b.end > now;
          // Some take a break after two thirds of the session.
          const pause = b.start + (b.end - b.start) * 0.66;
          const paused = running && b.pauses && now > pause ? new Date(pause).toISOString() : null;
          ins.run(u.id, courses[b.course] ?? null, b.activity === null ? null : acts[b.activity] ?? null, b.note, new Date(b.start).toISOString(), running ? null : new Date(b.end).toISOString(), paused, new Date(b.start).toISOString());
        }
      if (rnd(`${u.username}|on${Math.floor(now / (20 * MIN))}`) < 0.5 || d.prepare("SELECT 1 FROM sessions WHERE user_id = ? AND end_at IS NULL").get(u.id)) d.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(nowIso(), u.id);
    }
  })();
}

/** Create the example friends (the ones that are missing) and befriend them with `uid`. */
export function addDemoFriends(uid: number) {
  const d = db();
  const today = new Date();
  const y = today.getMonth() + 1 >= SCHOOL_YEAR_START_MONTH ? today.getFullYear() : today.getFullYear() - 1;
  const firstMonday = (() => {
    const s = new Date(y, SCHOOL_YEAR_START_MONTH - 1, 1);
    const m = weekStart(s);
    return m < s ? addDays(m, 7) : m;
  })();
  d.transaction(() => {
    for (const f of DEMO_FRIENDS) {
      let row = d.prepare("SELECT id, is_demo FROM users WHERE username = ?").get(f.username) as { id: number; is_demo: number } | undefined;
      if (row && !row.is_demo) continue; // a real person took this name
      if (!row) {
        let open = addDays(weekStart(today), -7 * (f.weeks - 1));
        if (open < firstMonday && weekStart(today) >= firstMonday) open = firstMonday;
        const id = Number(d.prepare("INSERT INTO users (username, name, is_demo, created_at, last_seen_at) VALUES (?, ?, 1, ?, ?)").run(f.username, f.name, open.toISOString(), new Date(Date.now() - rnd(`${f.username}|seen`) * 30 * 60 * MIN).toISOString()).lastInsertRowid);
        giveIslands(d);
        row = { id, is_demo: 1 };
        for (const [n, c] of f.courses) d.prepare("INSERT INTO courses (user_id, name, color, created_at) VALUES (?, ?, ?, ?)").run(id, n, c, nowIso());
        for (const n of ACTIVITIES) d.prepare("INSERT INTO activities (user_id, name, created_at) VALUES (?, ?, ?)").run(id, n, nowIso());
        const b = f.blocus;
        saveSettings(id, {
          name: f.name,
          openedOn: dayKey(open),
          weeklyGoalH: Math.max(5, f.hours),
          dailyGoalMin: Math.round((f.hours / 6) * 60),
          blocus: b ? [{ id: `${f.username}-1`, name: b.name, start: dayKey(addDays(today, b.from)), end: dayKey(addDays(today, b.to)), country: b.country, colors: b.colors, stripes: b.stripes, branches: b.branches }] : [],
        });
      }
      const known = d.prepare("SELECT 1 FROM friendships WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").get(uid, row.id, row.id, uid);
      if (!known) d.prepare("INSERT INTO friendships (from_id, to_id, accepted, created_at) VALUES (?, ?, 1, ?)").run(row.id, uid, nowIso());
    }
  })();
  refreshDemo(true);
  logEvent("example friends", "Example friends", "were added");
}

/** Hide the example friends from every page and everybody, or show them again. Nothing is erased. */
export function hideDemoFriends(hide: boolean) {
  saveAppSettings({ hideExamples: hide });
  if (!hide) refreshDemo(true);
  logEvent("example friends", "Example friends", hide ? "were hidden (their data is kept)" : "are visible again");
}

/** An example friend parks at your gate for ten minutes (to try the host side of a visit). */
export function sendDemoVisitor(uid: number) {
  if (getAppSettings().hideExamples) return null;
  const pool = db()
    .prepare("SELECT u.id, u.name, u.username FROM users u JOIN friendships f ON (f.from_id = u.id AND f.to_id = ?) OR (f.to_id = u.id AND f.from_id = ?) WHERE u.is_demo = 1 AND f.accepted = 1 AND u.id NOT IN (SELECT user_id FROM sessions WHERE end_at IS NULL AND user_id IS NOT NULL) AND u.id NOT IN (SELECT host_id FROM visits WHERE visitor_id = ? AND until > ?)")
    .all(uid, uid, uid, Date.now()) as { id: number; name: string; username: string }[];
  const v = pool[Math.floor(Math.random() * pool.length)];
  if (!v) return null;
  const now = Date.now();
  db().prepare("INSERT OR REPLACE INTO visits (visitor_id, host_id, since, until, arrived) VALUES (?, ?, ?, ?, 1)").run(v.id, uid, now, now + 10 * MIN);
  db().prepare("INSERT INTO messages (from_id, to_id, text, at) VALUES (?, ?, ?, ?)").run(v.id, uid, "Hi! I just landed next to you. Nice plane.", now + 3000);
  return v.name;
}

const HELLO = ["Welcome! Park next to me.", "Hey! Good landing.", "Oh, a visitor! Hi.", "Hi! Mind the baggage carts."];
const LINES = ["Same here.", "Ha, true.", "How is your week going?", "I need three more hours for the next plane.", "Good luck with your sessions!", "Want to do a session together later?", "Let's go for coffee after this one."];
const ANSWERS = ["Sure!", "Of course.", "Good question. Ask me after this chapter.", "I think so, yes.", "Hmm, let me think about it."];
const BUSY = ["In a session, I will answer properly at the break!", "Focus mode on. Talk in a bit?", "Studying right now, but nice to see you here."];

/** What an example friend answers. `said`: their last lines, which they do not repeat. `text` null: they say hello to a visitor. */
export function demoLine(username: string, text: string | null, said: string[], studying = false) {
  const f = DEMO_FRIENDS.find((x) => x.username === username);
  const pick = (l: string[]) => l[Math.floor(Math.random() * l.length)];
  const fresh = (l: string[]) => {
    const other = l.filter((x) => !said.includes(x));
    return pick(other.length ? other : l);
  };
  if (text === null) return studying ? fresh(BUSY) : fresh(HELLO);
  if (studying && !BUSY.some((b) => said.includes(b))) return fresh(BUSY);
  if (/\b(bye|ciao|see you|later)\b/i.test(text)) return "Safe flight home!";
  if (/\?/.test(text)) return fresh(ANSWERS);
  return fresh([...(f?.says ?? []), ...(f?.says ?? []), ...LINES]);
}

/** Example friends answer after a few seconds. */
export function demoReply(demo: { id: number; username: string }, toId: number, text: string | null, studying: boolean) {
  const said = (db().prepare("SELECT text FROM messages WHERE from_id = ? AND to_id = ? ORDER BY id DESC LIMIT 6").all(demo.id, toId) as { text: string }[]).map((m) => m.text);
  db().prepare("INSERT INTO messages (from_id, to_id, text, at) VALUES (?, ?, ?, ?)").run(demo.id, toId, demoLine(demo.username, text, said, studying), Date.now() + 2200 + Math.random() * 2500);
}
