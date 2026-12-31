import fs from "node:fs";
import { db, DB_PATH, visibleUser } from "./db";
import { addDays, dayKey, startOfDay, weekStart } from "./time";

/** Studied time of a finished or running session, in ms (SQL). */
const MS = "MAX(0, (julianday(COALESCE(end_at, paused_at, 'now')) - julianday(start_at)) * 86400000 - paused_ms)";

export type AdminUser = {
  id: number;
  username: string;
  name: string;
  role: "admin" | "user";
  disabled: number;
  is_demo: number;
  created_at: string;
  last_seen_at: string | null;
  sessions: number;
  totalMs: number;
  weekMs: number;
  /** Friends with an account of their own, and example friends. */
  friends: number;
  examples: number;
  devices: number;
  running: string | null;
};

export function adminUsers(): AdminUser[] {
  const wk = weekStart(new Date()).toISOString();
  return db()
    .prepare(
      `SELECT u.id, u.username, u.name, u.role, u.disabled, u.is_demo, u.created_at, u.last_seen_at,
        COALESCE(s.n, 0) sessions, COALESCE(s.total, 0) totalMs, COALESCE(s.week, 0) weekMs, s.running,
        (SELECT COUNT(*) FROM friendships f JOIN users o ON o.id = CASE WHEN f.from_id = u.id THEN f.to_id ELSE f.from_id END WHERE f.accepted = 1 AND o.is_demo = 0 AND (f.from_id = u.id OR f.to_id = u.id) AND ${visibleUser().replace("u.", "o.")}) friends,
        (SELECT COUNT(*) FROM friendships f JOIN users o ON o.id = CASE WHEN f.from_id = u.id THEN f.to_id ELSE f.from_id END WHERE f.accepted = 1 AND o.is_demo = 1 AND (f.from_id = u.id OR f.to_id = u.id) AND ${visibleUser().replace("u.", "o.")}) examples,
        (SELECT COUNT(*) FROM logins l WHERE l.user_id = u.id) devices
       FROM users u LEFT JOIN (
         SELECT user_id, SUM(end_at IS NOT NULL) n, SUM(${MS}) total, SUM(CASE WHEN start_at >= ? THEN ${MS} ELSE 0 END) week, MAX(CASE WHEN end_at IS NULL THEN start_at END) running
         FROM sessions GROUP BY user_id
       ) s ON s.user_id = u.id
       WHERE ${visibleUser()}
       ORDER BY u.is_demo, u.last_seen_at DESC`,
    )
    .all(wk) as AdminUser[];
}

export function adminOverview() {
  const d = db();
  const today = startOfDay(new Date());
  const from = addDays(today, -29);
  const rows = d.prepare(`SELECT s.start_at, s.user_id, u.is_demo, ${MS.replaceAll("start_at", "s.start_at").replaceAll("end_at", "s.end_at").replaceAll("paused_at", "s.paused_at").replaceAll("paused_ms", "s.paused_ms")} ms FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.start_at >= ? AND ${visibleUser()}`).all(from.toISOString()) as { start_at: string; user_id: number; is_demo: number; ms: number }[];
  const days = Array.from({ length: 30 }, (_, i) => ({ key: dayKey(addDays(from, i)), users: 0, examples: 0, active: new Set<number>() }));
  const at = new Map(days.map((x) => [x.key, x]));
  for (const r of rows) {
    const x = at.get(dayKey(new Date(r.start_at)));
    if (!x) continue;
    if (r.is_demo) x.examples += r.ms;
    else {
      x.users += r.ms;
      x.active.add(r.user_id);
    }
  }
  const size = [DB_PATH, `${DB_PATH}-wal`].reduce((a, f) => a + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0);
  const events = d.prepare("SELECT id, at, kind, who, detail FROM events ORDER BY id DESC LIMIT 60").all() as { id: number; at: string; kind: string; who: string; detail: string }[];
  return {
    /** Example friends in the database, hidden or not. */
    demo: (d.prepare("SELECT COUNT(*) n FROM users WHERE is_demo = 1").get() as { n: number }).n,
    days: days.map((x) => ({ key: x.key, users: Math.round((x.users / 3_600_000) * 10) / 10, examples: Math.round((x.examples / 3_600_000) * 10) / 10, active: x.active.size })),
    sizeMb: Math.round((size / 1024 / 1024) * 10) / 10,
    upMs: Math.round(process.uptime() * 1000),
    events,
  };
}
