/**
 * Friends, visits and the gate chat.
 *
 * Privacy: a user's airport is only ever read for someone else through
 * `friendOrThrow`, and never includes the notes of their sessions.
 */
import { db, nowIso } from "./db";
import { HttpError, userById, userByName, type User } from "./auth";
import { currentSession, durationMs, getSettings, planeClasses } from "./data";
import { getYear, type AirportWeek, type AirportYear } from "./airport";
import { toIsoModel } from "./model";
import { demoReply, refreshDemo } from "./demo";
import { dayKey, weekStart } from "./time";
import type { IsoModel } from "./iso";
import type { WarTag } from "./war";

/** Someone's plane of the week, ready for the gate scene. */
export type GatePlane = {
  model: string | null;
  tier: number;
  seed: string;
  /** Skin of their airport this week, and paint of the plane. */
  war: WarTag | null;
  /** Paint of the plane (a plane from an older week keeps that week's paint). */
  paint: WarTag | null;
  className: string | null;
  modelName: string | null;
  code: string | null;
  /** Name of the next gate, where visitors park. */
  nextCode: string | null;
  hoursMs: number;
};

export type Status = { kind: "studying" | "break" | "online" | "away"; course: string | null; since: string | null; seen: string | null };

export type Person = { username: string; name: string; demo: boolean };

/** An airport on the world view. */
export type WorldAirport = Person & {
  me: boolean;
  status: Status;
  plane: GatePlane;
  model: IsoModel;
  weekKey: string;
  weeks: number;
  totalMs: number;
};

export const ONLINE_MS = 150_000;

export function statusOf(u: User): Status {
  const s = getSettings(u.id);
  const cur = currentSession(u.id);
  if (cur && !cur.end_at && s.shareStudying) {
    const course = s.shareCourse && cur.course_id ? (db().prepare("SELECT name FROM courses WHERE id = ?").get(cur.course_id) as { name: string } | undefined)?.name ?? null : null;
    return { kind: cur.paused_at ? "break" : "studying", course, since: new Date(Date.now() - durationMs(cur)).toISOString(), seen: u.last_seen_at };
  }
  const online = !!u.last_seen_at && Date.now() - Date.parse(u.last_seen_at) < ONLINE_MS;
  return { kind: online ? "online" : "away", course: null, since: null, seen: u.last_seen_at };
}

function gatePlane(uid: number, year: AirportYear): GatePlane {
  const cls = planeClasses(getSettings(uid));
  const cur = year.current;
  const nextCode = cur ? `${cur.satellite}${cur.gate + 1}` : null;
  const pick = (w: AirportWeek | null | undefined) => ({
    model: w?.modelId ?? null,
    tier: w?.modelId ? cls.findIndex((c) => c.id === w.planeId) : -1,
    seed: w?.key ?? dayKey(weekStart(new Date())),
    paint: w?.war ?? null,
    className: w?.modelId ? w.planeName : null,
    modelName: w?.modelName ?? null,
  });
  return { ...pick(cur), war: cur?.war ?? null, code: cur?.code ?? null, nextCode, hoursMs: cur?.hoursMs ?? 0 };
}

/**
 * The plane you fly to a friend with: this week's one, or your most recent
 * one, or a borrowed Cub when you have none yet.
 */
export function travelPlane(uid: number, year = getYear(uid)): GatePlane {
  const p = gatePlane(uid, year);
  if (p.model) return p;
  const last = [...year.weeks].reverse().find((w) => w.modelId);
  if (last) {
    const tier = planeClasses(getSettings(uid)).findIndex((c) => c.id === last.planeId);
    return { ...p, model: last.modelId, tier, seed: last.key, paint: last.war, className: last.planeName, modelName: last.modelName };
  }
  return { ...p, model: "cub", tier: 0, paint: null, className: "Club plane", modelName: "Borrowed Cub" };
}

export function worldAirport(u: User, viewer: number): WorldAirport {
  const year = getYear(u.id);
  const me = u.id === viewer;
  const status = statusOf(u);
  const model = toIsoModel(year);
  // The flag on this week's plane while they study.
  if (status.kind === "studying")
    for (const t of model.terminals) for (const s of t.satellites) for (const w of s.weeks) if (w.key === year.current?.key) w.flag = true;
  return {
    username: u.username,
    name: u.name,
    demo: !!u.is_demo,
    me,
    status,
    plane: me ? travelPlane(u.id, year) : gatePlane(u.id, year),
    model,
    weekKey: year.current?.key ?? "",
    weeks: year.totals.gates,
    totalMs: year.totals.hoursMs,
  };
}

/* ---------- Friends ---------- */

const PAIR = "((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))";

export function areFriends(a: number, b: number) {
  return !!db().prepare(`SELECT 1 FROM friendships WHERE accepted = 1 AND ${PAIR}`).get(a, b, b, a);
}

export function friendsOf(uid: number): User[] {
  refreshDemo();
  return (
    db()
      .prepare("SELECT CASE WHEN f.from_id = ? THEN f.to_id ELSE f.from_id END AS id FROM friendships f WHERE f.accepted = 1 AND (f.from_id = ? OR f.to_id = ?) ORDER BY f.created_at, f.rowid")
      .all(uid, uid, uid) as { id: number }[]
  )
    .map((r) => userById(r.id))
    .filter((u) => u && !u.disabled);
}

export function requestsOf(uid: number): { incoming: Person[]; outgoing: Person[] } {
  const q = (a: string, b: string) =>
    (db().prepare(`SELECT u.username, u.name, u.is_demo FROM friendships f JOIN users u ON u.id = f.${a} WHERE f.${b} = ? AND f.accepted = 0 AND u.disabled = 0 ORDER BY f.created_at DESC`).all(uid) as { username: string; name: string; is_demo: number }[]).map((r) => ({ username: r.username, name: r.name, demo: !!r.is_demo }));
  return { incoming: q("from_id", "to_id"), outgoing: q("to_id", "from_id") };
}

/** Ask someone by username. If they already asked you, this accepts. */
export function askFriend(me: User, username: string): "asked" | "accepted" {
  const other = userByName(username.trim().replace(/^@/, ""));
  if (!other || other.disabled) throw new HttpError("No account with this username.", 404);
  if (other.id === me.id) throw new HttpError("That is you!");
  const row = db().prepare(`SELECT from_id, accepted FROM friendships WHERE ${PAIR}`).get(me.id, other.id, other.id, me.id) as { from_id: number; accepted: number } | undefined;
  if (row?.accepted) throw new HttpError("You are already friends.");
  if (row?.from_id === me.id) throw new HttpError("You already asked. Waiting for an answer.");
  if (row) {
    db().prepare("UPDATE friendships SET accepted = 1 WHERE from_id = ? AND to_id = ?").run(other.id, me.id);
    return "accepted";
  }
  if ((db().prepare("SELECT COUNT(*) n FROM friendships WHERE from_id = ? AND accepted = 0").get(me.id) as { n: number }).n >= 50) throw new HttpError("Too many open requests. Wait for some answers first.");
  db().prepare("INSERT INTO friendships (from_id, to_id, accepted, created_at) VALUES (?, ?, ?, ?)").run(me.id, other.id, other.is_demo ? 1 : 0, nowIso());
  return other.is_demo ? "accepted" : "asked";
}

/** Remove a friend, decline a request or take one back. */
export function dropFriend(me: User, username: string) {
  const other = userByName(username);
  if (!other) return;
  db().transaction(() => {
    db().prepare(`DELETE FROM friendships WHERE ${PAIR}`).run(me.id, other.id, other.id, me.id);
    db().prepare("DELETE FROM visits WHERE (visitor_id = ? AND host_id = ?) OR (visitor_id = ? AND host_id = ?)").run(me.id, other.id, other.id, me.id);
    db().prepare("DELETE FROM messages WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").run(me.id, other.id, other.id, me.id);
  })();
}

export function friendOrThrow(uid: number, username: string): User {
  const u = userByName(username);
  if (!u || u.disabled || !areFriends(uid, u.id)) throw new HttpError("You are not friends with this person.", 404);
  return u;
}

/* ---------- Visits and chat ---------- */

/** How long a plane stays after its page was closed. */
const VISIT_MS = 25_000;
const KEEP_MESSAGES_MS = 30 * 86_400_000;

export type ChatMessage = { id: number; mine: boolean; text: string; at: number };

export function visitorsOf(uid: number): User[] {
  return (db().prepare("SELECT visitor_id id FROM visits WHERE host_id = ? AND until > ? ORDER BY since").all(uid, Date.now()) as { id: number }[]).map((r) => userById(r.id)).filter((u) => u && !u.disabled && areFriends(uid, u.id));
}

/** Park at a friend's gate, or stay there. */
export function parkAt(me: User, friend: User) {
  const now = Date.now();
  const cur = db().prepare("SELECT host_id, until FROM visits WHERE visitor_id = ?").get(me.id) as { host_id: number; until: number } | undefined;
  if (cur && cur.host_id === friend.id && cur.until > now) {
    db().prepare("UPDATE visits SET until = ? WHERE visitor_id = ?").run(now + VISIT_MS, me.id);
    return;
  }
  db().prepare("INSERT OR REPLACE INTO visits (visitor_id, host_id, since, until) VALUES (?, ?, ?, ?)").run(me.id, friend.id, now, now + VISIT_MS);
  // An example friend says hello when you land.
  if (friend.is_demo) demoReply(friend, me.id, null, statusOf(friend).kind === "studying");
}

export function leaveGate(uid: number) {
  db().prepare("DELETE FROM visits WHERE visitor_id = ?").run(uid);
}

export function chatWith(me: User, friend: User, after = 0) {
  const now = Date.now();
  const rows = db()
    .prepare("SELECT id, from_id, text, at FROM messages WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND at <= ? AND at > ? ORDER BY at DESC, id DESC LIMIT 60")
    .all(me.id, friend.id, friend.id, me.id, now, Math.max(now - KEEP_MESSAGES_MS, after)) as { id: number; from_id: number; text: string; at: number }[];
  const typing = !!db().prepare("SELECT 1 FROM messages WHERE from_id = ? AND to_id = ? AND at > ?").get(friend.id, me.id, now);
  return { messages: rows.reverse().map((m) => ({ id: m.id, mine: m.from_id === me.id, text: m.text, at: m.at })) as ChatMessage[], typing };
}

/** The chat is local: it only works while one of the two planes is parked at the other's gate. */
export function say(me: User, friend: User, input: unknown) {
  const text = String(input ?? "").trim().slice(0, 280);
  if (!text) throw new HttpError("Write something first.");
  const now = Date.now();
  if (!db().prepare("SELECT 1 FROM visits WHERE until > ? AND ((visitor_id = ? AND host_id = ?) OR (visitor_id = ? AND host_id = ?))").get(now, me.id, friend.id, friend.id, me.id)) throw new HttpError("Your planes are no longer next to each other.", 409);
  if ((db().prepare("SELECT COUNT(*) n FROM messages WHERE from_id = ? AND at > ?").get(me.id, now - 10_000) as { n: number }).n >= 12) throw new HttpError("Slow down a little.", 429);
  db().prepare("INSERT INTO messages (from_id, to_id, text, at) VALUES (?, ?, ?, ?)").run(me.id, friend.id, text, now);
  db().prepare("DELETE FROM messages WHERE at < ?").run(now - KEEP_MESSAGES_MS);
  if (friend.is_demo) demoReply(friend, me.id, text, statusOf(friend).kind === "studying");
}

export type Visitor = Person & { plane: GatePlane; status: Status };

/** What every page checks now and then: requests, and planes parked at my gate. */
export function pulse(uid: number): { requests: number; visitors: Visitor[] } {
  const n = (db().prepare("SELECT COUNT(*) n FROM friendships f JOIN users u ON u.id = f.from_id WHERE f.to_id = ? AND f.accepted = 0 AND u.disabled = 0").get(uid) as { n: number }).n;
  return { requests: n, visitors: visitorsOf(uid).map((u) => ({ username: u.username, name: u.name, demo: !!u.is_demo, plane: travelPlane(u.id), status: statusOf(u) })) };
}
