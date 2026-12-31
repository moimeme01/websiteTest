/**
 * Friends, visits and the gate chat.
 *
 * Privacy: a user's airport is only ever read for someone else through
 * `friendOrThrow`, and never includes the notes of their sessions.
 */
import { db, getAppSettings, nowIso, visibleUser } from "./db";
import { HttpError, userById, userByName, type User } from "./auth";
import { currentSession, durationMs, getSettings, jobOf, journeyOf, planeClasses } from "./data";
import { reachedAfter, type Reached } from "./journey";
import { getYear, type AirportWeek, type AirportYear } from "./airport";
import { toIsoModel } from "./model";
import { demoReply, refreshDemo } from "./demo";
import { dayKey, startOfDay, weekStart } from "./time";
import { paintOf, seedOf } from "./paint";
import type { IsoModel } from "./iso";
import type { WarTag } from "./war";
import { voicesFor, type VoiceMessage } from "./voice";
import { invitesFor, type ZoneInvite } from "./zone-invites";
import { meetingsOf, type Meetings } from "./meetings";
import { keptIsland } from "./private-islands";
import { askedWhere, inZone, islandOf, keepAtZone, leaveZone, myRest, type Rest } from "./friends-zone";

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

export type Status = { kind: "studying" | "break" | "online" | "away"; course: string | null; /** Colour of the course. */ color: string | null; activity: string | null; /** Time on their timer right now. */ ms: number | null; seen: string | null; /** The last airport of their journey. */ reached?: Reached | null };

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
  /** Saved study time of today. */
  todayMs: number;
};

export const ONLINE_MS = 150_000;

export function statusOf(u: User): Status {
  const s = getSettings(u.id);
  const cur = currentSession(u.id);
  if (cur && !cur.end_at && s.shareStudying) {
    const job = s.shareCourse ? jobOf(cur) : null;
    const plan = journeyOf(s);
    return { kind: cur.paused_at ? "break" : "studying", course: job?.course?.name ?? null, color: job?.course?.color ?? null, activity: job?.activity?.name ?? null, ms: durationMs(cur), seen: u.last_seen_at, reached: plan && reachedAfter(plan, cur.id, durationMs(cur)) };
  }
  const online = !!u.last_seen_at && Date.now() - Date.parse(u.last_seen_at) < ONLINE_MS;
  return { kind: online ? "online" : "away", course: null, color: null, activity: null, ms: null, seen: u.last_seen_at };
}

/** No terminal is open this week: the paint counts all the same. */
const thisWeekSeed = (uid: number) => {
  const week = dayKey(weekStart(new Date()));
  return seedOf(week, paintOf(week, getSettings(uid).paints));
};

function gatePlane(uid: number, year: AirportYear): GatePlane {
  const cls = planeClasses(getSettings(uid));
  const cur = year.current;
  const nextCode = cur ? `${cur.satellite}${cur.gate + 1}` : null;
  const pick = (w: AirportWeek | null | undefined) => ({
    model: w?.modelId ?? null,
    tier: w?.modelId ? cls.findIndex((c) => c.id === w.planeId) : -1,
    seed: w?.seed ?? thisWeekSeed(uid),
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
    return { ...p, model: last.modelId, tier, seed: last.seed, paint: last.war, className: last.planeName, modelName: last.modelName };
  }
  return { ...p, model: "cub", tier: 0, paint: null, className: "Club plane", modelName: "Borrowed Cub" };
}

/** Finished sessions that started today, like on the dashboard. */
function todayMs(uid: number) {
  const rows = db().prepare("SELECT start_at, end_at, paused_ms, paused_at FROM sessions WHERE user_id = ? AND end_at IS NOT NULL AND needs_details = 0 AND start_at >= ?").all(uid, startOfDay(new Date()).toISOString()) as Parameters<typeof durationMs>[0][];
  return rows.reduce((a, s) => a + durationMs(s), 0);
}

export function worldAirport(u: User, viewer: number): WorldAirport {
  const year = getYear(u.id);
  const me = u.id === viewer;
  const status = statusOf(u);
  const model = toIsoModel(year, u);
  // The follow-me car behind this week's plane while they study.
  if (status.kind === "studying")
    for (const t of model.terminals) for (const s of t.satellites) for (const w of s.weeks) if (w.key === year.current?.key) w.studying = true;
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
    todayMs: todayMs(u.id),
  };
}

/* ---------- Friends ---------- */

/** Can this person be seen at all? Not when switched off, and not when they are a hidden example friend. */
const visible = (u: User | null): u is User => !!u && !u.disabled && !(u.is_demo && getAppSettings().hideExamples);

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
    .filter(visible);
}

export function requestsOf(uid: number): { incoming: Person[]; outgoing: Person[] } {
  const q = (a: string, b: string) =>
    (db().prepare(`SELECT u.username, u.name, u.is_demo FROM friendships f JOIN users u ON u.id = f.${a} WHERE f.${b} = ? AND f.accepted = 0 AND u.disabled = 0 AND ${visibleUser()} ORDER BY f.created_at DESC`).all(uid) as { username: string; name: string; is_demo: number }[]).map((r) => ({ username: r.username, name: r.name, demo: !!r.is_demo }));
  return { incoming: q("from_id", "to_id"), outgoing: q("to_id", "from_id") };
}

/** Ask someone by username. If they already asked you, this accepts. */
export function askFriend(me: User, username: string): "asked" | "accepted" {
  const other = userByName(username.trim().replace(/^@/, ""));
  if (!visible(other)) throw new HttpError("No account with this username.", 404);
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
  if (!visible(u) || !areFriends(uid, u.id)) throw new HttpError("You are not friends with this person.", 404);
  return u;
}

/* ---------- Visits and chat ---------- */

/** How long a plane stays after its page was closed. */
const VISIT_MS = 25_000;
export const KEEP_MESSAGES_MS = 30 * 86_400_000;

export type ChatMessage = { id: number; mine: boolean; text: string; at: number };

/** A flight takes about 25 seconds. Closed in the air: the place is free again after this. */
const FLIGHT_MS = 45_000;
/** What the boarding pass of the visit counts down from. */
const FLIGHT_TIME_MS = 25_000;

function guestsOf(uid: number, arrived: boolean): User[] {
  return (db().prepare("SELECT visitor_id id FROM visits WHERE host_id = ? AND until > ? AND arrived = ? ORDER BY since").all(uid, Date.now(), arrived ? 1 : 0) as { id: number }[]).map((r) => userById(r.id)).filter((u) => visible(u) && areFriends(uid, u.id));
}
export const visitorsOf = (uid: number) => guestsOf(uid, true);

/**
 * Take off to a friend (`arrived` false), or park at their gate and stay there.
 *
 * Two friends can want to visit each other at the same moment. A plane is only
 * in one place, so the first one to take off is the visitor, and the other one
 * stays home as the host: both meet at the same gate. In that case nothing is
 * changed and this returns "host": `me` should go to their own gate.
 */
export function goTo(me: User, friend: User, arrived: boolean): "visitor" | "host" {
  const now = Date.now();
  const landed = db().transaction(() => {
    const theirs = db().prepare("SELECT 1 FROM visits WHERE visitor_id = ? AND host_id = ? AND until > ?").get(friend.id, me.id, now);
    if (theirs) {
      if (!friend.is_demo) return null;
      // An example friend simply flies home to receive you.
      leaveGate(friend.id);
    }
    const cur = db().prepare("SELECT arrived FROM visits WHERE visitor_id = ? AND host_id = ? AND until > ?").get(me.id, friend.id, now) as { arrived: number } | undefined;
    const until = now + (arrived ? VISIT_MS : FLIGHT_MS);
    // A new take-off is a new visit. While parked, the time of the take-off stays.
    if (cur && arrived) db().prepare("UPDATE visits SET until = ?, arrived = 1 WHERE visitor_id = ?").run(until, me.id);
    else db().prepare("INSERT OR REPLACE INTO visits (visitor_id, host_id, since, until, arrived) VALUES (?, ?, ?, ?, ?)").run(me.id, friend.id, now, until, arrived ? 1 : 0);
    return arrived && !cur?.arrived;
  }).immediate();
  if (landed === null) return "host";
  // A plane is only in one place.
  leaveZone(me.id);
  // An example friend says hello when you land.
  if (landed && friend.is_demo) demoReply(friend, me.id, null, statusOf(friend).kind === "studying");
  return "visitor";
}

/** Fly home (from this host only, when given: a late goodbye must not end the next visit). */
export function leaveGate(uid: number, host?: number) {
  db().prepare("DELETE FROM visits WHERE visitor_id = ? AND host_id = COALESCE(?, host_id)").run(uid, host ?? null);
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
  if (!db().prepare("SELECT 1 FROM visits WHERE until > ? AND arrived = 1 AND ((visitor_id = ? AND host_id = ?) OR (visitor_id = ? AND host_id = ?))").get(now, me.id, friend.id, friend.id, me.id)) throw new HttpError("Your planes are no longer next to each other.", 409);
  if ((db().prepare("SELECT COUNT(*) n FROM messages WHERE from_id = ? AND at > ?").get(me.id, now - 10_000) as { n: number }).n >= 12) throw new HttpError("Slow down a little.", 429);
  db().prepare("INSERT INTO messages (from_id, to_id, text, at) VALUES (?, ?, ?, ?)").run(me.id, friend.id, text, now);
  db().prepare("DELETE FROM messages WHERE at < ?").run(now - KEEP_MESSAGES_MS);
  if (friend.is_demo) demoReply(friend, me.id, text, statusOf(friend).kind === "studying");
}

export type Visitor = Person & { plane: GatePlane; status: Status };

/* ---------- "A friend has started studying" ---------- */

/** Only a start this recent is announced. An older one is just in the bell. */
const ANNOUNCE_MS = 5 * 60_000;
/** Stopped and started again within this time: the same study moment, so no second announcement. */
const SAME_MS = 10 * 60_000;

export type StudyStart = Person & {
  /** Id of their session. */
  id: number;
  startedAt: string;
  onBreak: boolean;
  course: string | null;
  color: string | null;
  plane: Pick<GatePlane, "model" | "seed" | "paint">;
  /** Not yet seen in the bell. */
  unread: boolean;
  /** Worth a boarding pass on the screen. */
  announce: boolean;
};

/**
 * Friends with a running session, newest first. People who hide that they are
 * studying are left out, and so are the example friends, who start sessions all
 * day long.
 */
export function studyStarts(uid: number): StudyStart[] {
  const mine = getSettings(uid);
  if (!mine.notifyFriends) return [];
  const rows = db()
    .prepare(
      `SELECT u.id AS uid, s.id, s.start_at AS startedAt,
         (SELECT MAX(o.end_at) FROM sessions o WHERE o.user_id = u.id AND o.end_at IS NOT NULL) AS lastEnd
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.from_id = @uid THEN f.to_id ELSE f.from_id END
       JOIN sessions s ON s.user_id = u.id AND s.end_at IS NULL
       WHERE f.accepted = 1 AND (f.from_id = @uid OR f.to_id = @uid) AND u.disabled = 0 AND u.is_demo = 0
       ORDER BY s.id DESC LIMIT 30`,
    )
    .all({ uid }) as { uid: number; id: number; startedAt: string; lastEnd: string | null }[];
  return rows.flatMap((r) => {
    const u = userById(r.uid);
    if (!u) return [];
    const st = statusOf(u);
    if (st.kind !== "studying" && st.kind !== "break") return []; // they don't share it
    const { model, seed, paint } = travelPlane(u.id);
    const start = Date.parse(r.startedAt);
    const again = !!r.lastEnd && start - Date.parse(r.lastEnd) < SAME_MS;
    return [{ username: u.username, name: u.name, demo: false, id: r.id, startedAt: r.startedAt, onBreak: st.kind === "break", course: st.course, color: st.color, plane: { model, seed, paint }, unread: r.id > mine.bellSeen, announce: !again && Date.now() - start < ANNOUNCE_MS }];
  });
}

/** A plane at my gate, or on its way to it. */
export type Visit = Person & {
  /** Take-off time (epoch ms). It stays the same for the whole visit. */
  since: number;
  arrived: boolean;
  /** Still about this long in the air. */
  landsIn: number;
  /** Where it parks. */
  gate: string | null;
  plane: Pick<GatePlane, "model" | "seed" | "paint">;
};

/** For the boarding pass "… is flying to your airport". */
export function visitsTo(uid: number): Visit[] {
  const now = Date.now();
  const rows = db().prepare("SELECT visitor_id id, since, arrived FROM visits WHERE host_id = ? AND until > ? ORDER BY since").all(uid, now) as { id: number; since: number; arrived: number }[];
  if (!rows.length) return [];
  const gate = gatePlane(uid, getYear(uid)).nextCode;
  return rows.flatMap((r) => {
    const u = userById(r.id);
    if (!visible(u) || !areFriends(uid, u.id)) return [];
    const { model, seed, paint } = travelPlane(u.id);
    return [{ username: u.username, name: u.name, demo: !!u.is_demo, since: r.since, arrived: !!r.arrived, landsIn: r.arrived ? 0 : Math.max(0, r.since + FLIGHT_TIME_MS - now), gate, plane: { model, seed, paint } }];
  });
}

/** What every page checks now and then: requests, planes parked at my gate, planes on their way to it, and friends who study. */
export function pulse(uid: number): { /** Friends with an account, example ones included. */ friends: number; /** My plane is at the friends' zone or on a private island. */ inZone: boolean; /** Which private island (null: none). */ island: number | null; /** Its name, when it is one that stays, and if it is mine. */ kept: { name: string; mine: boolean } | null; /** Voice messages sent there, while my plane is there. */ voices: VoiceMessage[]; requests: number; visitors: Visitor[]; incoming: Person[]; visits: Visit[]; /** Invitations to the friends' zone. */ invites: ZoneInvite[]; /** Places to meet, see lib/meetings.ts. */ meetings: Meetings; /** My break in the lounge. */ /** My session ended there: the question where to go now, and its end. */ where: Rest | null; rest: Rest | null; studying: StudyStart[] } {
  const n = (db().prepare("SELECT COUNT(*) n FROM friendships f JOIN users u ON u.id = f.from_id WHERE f.to_id = ? AND f.accepted = 0 AND u.disabled = 0").get(uid) as { n: number }).n;
  const incoming = guestsOf(uid, false).map((u) => ({ username: u.username, name: u.name, demo: !!u.is_demo }));
  const friends = (db().prepare(`SELECT COUNT(*) n FROM friendships f JOIN users u ON u.id = CASE WHEN f.from_id = @uid THEN f.to_id ELSE f.from_id END WHERE f.accepted = 1 AND (f.from_id = @uid OR f.to_id = @uid) AND u.disabled = 0 AND ${visibleUser()}`).get({ uid }) as { n: number }).n;
  const zone = inZone(uid);
  if (zone) keepAtZone(uid);
  const island = zone ? islandOf(uid) : null;
  const named = island ? keptIsland(island) : null;
  return { friends, inZone: zone, island, kept: named && { name: named.name, mine: named.owner === uid }, voices: zone ? voicesFor(uid) : [], requests: n, incoming, visits: visitsTo(uid), invites: invitesFor(uid), meetings: meetingsOf(uid), rest: zone ? myRest(uid) : null, where: zone ? askedWhere(uid) : null, studying: studyStarts(uid), visitors: visitorsOf(uid).map((u) => ({ username: u.username, name: u.name, demo: !!u.is_demo, plane: travelPlane(u.id), status: statusOf(u) })) };
}
