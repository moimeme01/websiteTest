/**
 * Who is at the friends' zone, and at which gate (server side; the drawing is in
 * lib/zone.ts).
 *
 * There is no fixed list of zones. Your zone is everybody you can reach from
 * friend to friend among the people who are there now: with the friendships
 * A–B, A–D and D–C, the four of them share one airport with four gates. Two
 * groups that nobody links never see each other.
 */
import { db } from "./db";
import { HttpError, userById, type User } from "./auth";
import { currentSession, durationMs } from "./data";
import { statusOf, travelPlane, type GatePlane, type Person, type Status } from "./social";

export type ZoneMember = Person & {
  me: boolean;
  /** Accepted friend of the viewer, or a friend of `via`. */
  friend: boolean;
  via: string | null;
  /** A friend request is on its way, in one of the two directions. */
  asked: boolean;
  gate: number;
  /** False while the plane is still in the air. */
  arrived: boolean;
  plane: GatePlane;
  status: Status;
};
export type ZoneState = {
  gates: number;
  /** Everybody there or on the way, you included if you are. */
  members: ZoneMember[];
  /** My plane is there, or on the way. */
  joined: boolean;
  /** My gate, or the one I would get. */
  myGate: number;
};

type Row = { user_id: number; gate: number; since: number; until: number; arrived: number; session_id: number | null; owner: number | null };

/** How long a plane stays after its page was closed without a running session. */
const STAY_MS = 90_000;
/** The flight to the zone takes about half a minute. */
const FLIGHT_MS = 90_000;
const MIN_GATES = 4;
export const MAX_GATES = 12;

/** Rows of people who are there now. The others are deleted. */
function present(): Row[] {
  db()
    .prepare("DELETE FROM zone WHERE until < ? AND (session_id IS NULL OR NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = zone.session_id AND s.end_at IS NULL))")
    .run(Date.now());
  return db().prepare("SELECT z.* FROM zone z JOIN users u ON u.id = z.user_id WHERE u.disabled = 0 ORDER BY z.since, z.user_id").all() as Row[];
}

type Group = { rows: Row[]; gate: Map<number, number>; /** Through whom each person was reached. */ via: Map<number, number>; mine: number };

/** Everybody linked to `uid` from friend to friend, each with a gate of their own. */
function groupOf(uid: number): Group {
  const rows = present();
  const real = rows.filter((r) => !r.owner);
  const ids = new Set(real.map((r) => r.user_id).concat(uid));
  const links = db().prepare("SELECT from_id a, to_id b FROM friendships WHERE accepted = 1").all() as { a: number; b: number }[];
  const next = new Map<number, number[]>();
  for (const { a, b } of links) {
    if (!ids.has(a) || !ids.has(b)) continue;
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const via = new Map<number, number>([[uid, uid]]);
  const todo = [uid];
  for (const cur of todo) for (const n of next.get(cur) ?? []) if (!via.has(n)) via.set(n, cur), todo.push(n);
  // Example friends link nobody: they come with the person who asked for them.
  const group = rows.filter((r) => via.has(r.owner ?? r.user_id));
  // Two groups that become one can have a gate twice: whoever was there first keeps it.
  const taken = new Set<number>();
  const gate = new Map<number, number>();
  const late: Row[] = [];
  for (const r of group) {
    if (taken.has(r.gate)) late.push(r);
    else {
      taken.add(r.gate);
      gate.set(r.user_id, r.gate);
    }
  }
  const free = () => {
    let g = 0;
    while (taken.has(g)) g++;
    taken.add(g);
    return g;
  };
  for (const r of late) gate.set(r.user_id, free());
  return { rows: group, gate, via, mine: gate.get(uid) ?? free() };
}

export function zoneState(uid: number): ZoneState {
  const { rows, gate, via, mine } = groupOf(uid);
  const pair = db().prepare("SELECT accepted FROM friendships WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)");
  const members = rows.flatMap((r): ZoneMember[] => {
    const u = userById(r.user_id);
    if (!u) return [];
    const link = pair.get(uid, u.id, u.id, uid) as { accepted: number } | undefined;
    const friend = !!link?.accepted;
    const via_ = via.get(u.id) ?? r.owner;
    return [
      {
        username: u.username,
        name: u.name,
        demo: !!u.is_demo,
        me: u.id === uid,
        friend,
        via: friend || u.id === uid || !via_ || via_ === uid ? null : (userById(via_)?.name ?? null),
        asked: !!link && !friend,
        gate: gate.get(u.id)!,
        arrived: !!r.arrived,
        plane: travelPlane(u.id),
        status: r.owner ? demoStatus(u, r.since) : statusOf(u),
      },
    ];
  });
  return { gates: Math.max(MIN_GATES, mine + 1, ...members.map((m) => m.gate + 1)), members, joined: gate.has(uid), myGate: mine };
}

export const inZone = (uid: number) => present().some((r) => r.user_id === uid);

/** Take off to the zone (`arrived` false), or land there. `stay`: only if my plane is still there. */
export function joinZone(me: User, arrived: boolean, stay = false) {
  db()
    .transaction(() => {
      const g = groupOf(me.id);
      const row = g.rows.find((r) => r.user_id === me.id);
      if (!row && stay) return;
      if (!row && g.rows.length >= MAX_GATES) throw new HttpError(`The friends' zone is full: ${MAX_GATES} planes are there.`, 409);
      const cur = currentSession(me.id);
      const running = cur && !cur.end_at ? cur.id : null;
      const now = Date.now();
      const landed = arrived || !!row?.arrived;
      db()
        .prepare("INSERT INTO zone (user_id, gate, since, until, arrived, session_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET gate = excluded.gate, until = excluded.until, arrived = excluded.arrived, session_id = excluded.session_id")
        .run(me.id, g.mine, row?.since ?? now, now + (landed ? STAY_MS : FLIGHT_MS), landed ? 1 : 0, landed ? running : null);
      // A plane is only in one place.
      db().prepare("DELETE FROM visits WHERE visitor_id = ?").run(me.id);
    })
    .immediate();
}

export function leaveZone(uid: number) {
  db().prepare("DELETE FROM zone WHERE user_id = ? AND owner IS NULL").run(uid);
}

/* ---------- Example friends ---------- */

const JOBS: [string, string][] = [["Economics", "#8fb8de"], ["Mechanics", "#e7a77a"], ["Chemistry", "#9bd3a4"]];

/** They study while they are at the zone, whatever their timetable says. */
function demoStatus(u: User, since: number): Status {
  const cur = currentSession(u.id);
  if (cur && !cur.end_at && !cur.paused_at) return statusOf(u);
  const [course, color] = JOBS[u.id % JOBS.length];
  return { kind: "studying", course, color, activity: null, ms: (cur ? durationMs(cur) : 0) + Date.now() - since + (17 + (u.id % 5) * 13) * 60_000, seen: u.last_seen_at };
}

/** Three example friends study at the zone for half an hour (to try it alone). */
export function sendDemoGroup(uid: number): string[] {
  const pool = db()
    .prepare("SELECT u.id, u.name FROM users u JOIN friendships f ON (f.from_id = u.id AND f.to_id = @uid) OR (f.to_id = u.id AND f.from_id = @uid) WHERE u.is_demo = 1 AND f.accepted = 1 ORDER BY EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.end_at IS NULL) DESC, u.id LIMIT 3")
    .all({ uid }) as { id: number; name: string }[];
  db()
    .transaction(() => {
      db().prepare("DELETE FROM zone WHERE owner = ?").run(uid);
      const { rows, gate, mine } = groupOf(uid);
      const taken = new Set([...rows.map((r) => gate.get(r.user_id)!), mine]);
      const now = Date.now();
      for (const p of pool) {
        let g = 0;
        while (taken.has(g)) g++;
        taken.add(g);
        db().prepare("INSERT OR REPLACE INTO zone (user_id, gate, since, until, arrived, session_id, owner) VALUES (?, ?, ?, ?, 1, NULL, ?)").run(p.id, g, now, now + 30 * 60_000, uid);
        db().prepare("DELETE FROM visits WHERE visitor_id = ?").run(p.id);
      }
    })
    .immediate();
  return pool.map((p) => p.name.split(" ")[0]);
}
