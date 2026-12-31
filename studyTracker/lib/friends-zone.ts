/**
 * Who is at the friends' zone, and at which gate (server side; the drawing is in
 * lib/zone.ts).
 *
 * There is no fixed list of zones. Your zone is everybody you can reach from
 * friend to friend among the people who are there now: with the friendships
 * A–B, A–D and D–C, the four of them share one airport with four gates. Two
 * groups that nobody links never see each other.
 *
 * A private island (lib/private-islands.ts) is a zone of its own, with everybody
 * who is on it. `island` is its number, or null for the friends' zone.
 */
import { db, getAppSettings, visibleUser } from "./db";
import { BREAK_GRACE_MS, UNSAVED_MS, WHERE_LATE_MS, WHERE_MS } from "@/config/lounge";
import { HttpError, userById, type User } from "./auth";
import { currentSession, durationMs } from "./data";
import { addGuest, guestCame, islandsFor, makeIsland, maySee, keptIsland } from "./private-islands";
import { statusOf, travelPlane, type GatePlane, type Person, type Status } from "./social";

/** A break in the lounge. */
export type Rest = { /** Length in minutes. */ min: number; /** Its end (epoch ms, clock of the server): the name of this break. */ until: number; /** What is left. 0 or less: it is over. */ left: number };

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
  /** In the air: still far away, waiting in the sky, or cleared to land. Null at the gate. */
  air: "far" | "waiting" | "landing" | null;
  /** Place in the queue in the sky: 1 lands next (0: not waiting). */
  line: number;
  plane: GatePlane;
  status: Status;
  /** In the lounge. */
  rest: Rest | null;
};
export type ZoneState = {
  /** Number of the private island, or null: the friends' zone. */
  island: number | null;
  /** Its name, when it is one that stays. */
  name: string | null;
  /** It is mine: I say who may come. */
  mine: boolean;
  /** First name of the owner who invited me, while I have not been there. */
  invitedBy: string | null;
  gates: number;
  /** Everybody there or on the way, you included if you are. */
  members: ZoneMember[];
  /** My plane is there, or on the way. */
  joined: boolean;
  /** My gate, or the one I would get. */
  myGate: number;
};

type Row = { user_id: number; gate: number; since: number; until: number; arrived: number; session_id: number | null; owner: number | null; island: number | null; /** When it asked to land, and when it was allowed to. */ approach: number | null; cleared: number | null; break_from: number | null; break_until: number | null; /** The session ended, and since when the app asks where to go now. */ stopped_at: number | null; asked_at: number | null };

/** How long a plane stays after its page was closed without a running session. */
const STAY_MS = 90_000;
/** The flight to the zone takes about half a minute. */
const FLIGHT_MS = 90_000;
/** From the clearance to the gate takes about 20 seconds. After this the next one may land anyway (a page that was closed). */
const LAND_MS = 40_000;
/** A waiting page asks again every second or two. */
const WAIT_MS = 15_000;
/** Example friends have no page: they reach their gate after this. */
const DEMO_LAND_MS = 17_000;
const MIN_GATES = 4;
export const MAX_GATES = 12;

/** Rows of people who are there now. The others are deleted. */
function present(): Row[] {
  const now = Date.now();
  // Back to work: a running session ends the break.
  db()
    .prepare("UPDATE zone SET session_id = (SELECT s.id FROM sessions s WHERE s.user_id = zone.user_id AND s.end_at IS NULL ORDER BY s.id DESC LIMIT 1), break_from = NULL, break_until = NULL, until = MAX(until, ?) WHERE break_until IS NOT NULL AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = zone.user_id AND s.end_at IS NULL)")
    .run(now + STAY_MS);
  // In the lounge the plane waits until the break is over, and a little longer, with the page open or closed.
  db().prepare("DELETE FROM zone WHERE break_until < ?").run(now - BREAK_GRACE_MS);
  db()
    .prepare("DELETE FROM zone WHERE until < ? AND break_until IS NULL AND (session_id IS NULL OR NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = zone.session_id AND s.end_at IS NULL))")
    .run(now);
  sendHome(now);
  // For the logbook of an island with a name: what is studied there.
  db()
    .prepare("UPDATE sessions SET island = (SELECT z.island FROM zone z WHERE z.session_id = sessions.id) WHERE end_at IS NULL AND EXISTS (SELECT 1 FROM zone z JOIN islands i ON i.id = z.island WHERE z.session_id = sessions.id AND z.arrived = 1 AND z.owner IS NULL AND i.name IS NOT NULL AND z.island IS NOT sessions.island)")
    .run();
  // Nobody left on a private island without a name: it is gone, with its guests and invitations. (Example friends do not keep it.)
  db().prepare("DELETE FROM islands WHERE name IS NULL AND NOT EXISTS (SELECT 1 FROM zone z WHERE z.island = islands.id AND z.owner IS NULL)").run();
  const rows = db().prepare(`SELECT z.* FROM zone z JOIN users u ON u.id = z.user_id WHERE u.disabled = 0 AND ${visibleUser()} ORDER BY z.since, z.user_id`).all() as Row[];
  landDemo(rows);
  return rows;
}

/** Nobody stays at a gate after a session: the lounge, a new session, or home after two minutes. Who has just landed may stay. */
function sendHome(now: number) {
  const running = "EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = zone.user_id AND s.end_at IS NULL)";
  const unsaved = "EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = zone.user_id AND s.end_at IS NOT NULL AND s.needs_details = 1)";
  // Started on another page than the one of the zone.
  db().prepare(`UPDATE zone SET session_id = (SELECT MAX(s.id) FROM sessions s WHERE s.user_id = zone.user_id AND s.end_at IS NULL) WHERE session_id IS NULL AND arrived = 1 AND owner IS NULL AND ${running}`).run();
  db().prepare(`UPDATE zone SET stopped_at = NULL, asked_at = NULL WHERE stopped_at IS NOT NULL AND (break_until IS NOT NULL OR ${running})`).run();
  db().prepare(`UPDATE zone SET stopped_at = ? WHERE stopped_at IS NULL AND session_id IS NOT NULL AND break_until IS NULL AND owner IS NULL AND NOT ${running}`).run(now);
  // The question comes when the session is saved or thrown away.
  db().prepare(`UPDATE zone SET asked_at = ? WHERE stopped_at IS NOT NULL AND asked_at IS NULL AND NOT ${unsaved}`).run(now);
  const gone = db().prepare("SELECT user_id id FROM zone WHERE asked_at < ? OR (asked_at IS NULL AND stopped_at < ?)").all(now - WHERE_MS - WHERE_LATE_MS, now - UNSAVED_MS) as { id: number }[];
  for (const { id } of gone) leaveZone(id);
}
/** The app asks me where to go now: until when. Null: no question. */
export function askedWhere(uid: number): Rest | null {
  const at = present().find((r) => r.user_id === uid)?.asked_at;
  return at ? { min: WHERE_MS / 60_000, until: at + WHERE_MS, left: at + WHERE_MS - Date.now() } : null;
}

/** Those who wait in the sky, the first to land first. */
const waiting = (rows: Row[]) => rows.filter((r) => !r.arrived && r.approach && !r.cleared).sort((a, b) => a.approach! - b.approach! || a.user_id - b.user_id);
/** Only one plane lands at a time: is one on its way down to its gate? */
const runwayBusy = (rows: Row[], now: number) => rows.some((r) => !r.arrived && r.cleared && r.cleared > now - LAND_MS);

/** Example friends in the air land in their turn, like everybody. Changes `rows` too. */
function landDemo(rows: Row[]) {
  const now = Date.now();
  const flying = rows.filter((r) => r.owner && !r.arrived);
  for (const { owner, island } of flying.filter((r, i) => flying.findIndex((o) => o.owner === r.owner && o.island === r.island) === i)) {
    for (const r of rows)
      if (r.owner === owner && r.island === island && !r.arrived && r.cleared && r.cleared < now - DEMO_LAND_MS) {
        r.arrived = 1;
        db().prepare("UPDATE zone SET arrived = 1 WHERE user_id = ?").run(r.user_id);
      }
    const group = groupOf(owner!, rows, island).rows;
    const next = waiting(group)[0];
    if (!next?.owner || runwayBusy(group, now)) continue;
    next.cleared = now;
    db().prepare("UPDATE zone SET cleared = ? WHERE user_id = ?").run(now, next.user_id);
  }
}

/** Where my plane is, or is flying to: a private island, or null (the friends' zone, or nowhere). */
const placeOf = (uid: number, rows: Row[]) => rows.find((r) => r.user_id === uid)?.island ?? null;
export const islandOf = (uid: number) => placeOf(uid, present());

type Group = { rows: Row[]; gate: Map<number, number>; /** Through whom each person was reached. */ via: Map<number, number>; mine: number };

/**
 * Everybody linked to `uid` from friend to friend, each with a gate of their
 * own. On a private island: everybody there. Without `island`: where I am.
 */
function groupOf(uid: number, all = present(), island = placeOf(uid, all)): Group {
  const rows = all.filter((r) => r.island === island);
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
  const group = island ? rows : rows.filter((r) => via.has(r.owner ?? r.user_id));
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

export const zoneGroup = (uid: number) => groupOf(uid);

/** `island`: this place, instead of where I am. Ask `maySee` first. */
export function zoneState(uid: number, island?: number | null): ZoneState {
  const all = present();
  const place = island === undefined ? placeOf(uid, all) : island;
  const { rows, gate, via, mine } = groupOf(uid, all, place);
  const pair = db().prepare("SELECT accepted FROM friendships WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)");
  const line = waiting(rows).map((r) => r.user_id);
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
        air: r.arrived ? null : r.cleared ? "landing" : r.approach ? "waiting" : "far",
        line: line.indexOf(u.id) + 1,
        plane: travelPlane(u.id),
        status: r.owner ? demoStatus(u, r) : statusOf(u),
        rest: restOf(r),
      },
    ];
  });
  const kept = place ? keptIsland(place) : null;
  const been = kept && kept.owner !== uid ? (db().prepare("SELECT been FROM island_guests WHERE island_id = ? AND user_id = ?").get(place, uid) as { been: number } | undefined)?.been : 1;
  return { island: place, name: kept?.name ?? null, mine: kept?.owner === uid, invitedBy: been || !kept?.owner ? null : (userById(kept.owner)?.name.split(" ")[0] ?? null), gates: Math.max(MIN_GATES, mine + 1, ...members.map((m) => m.gate + 1)), members, joined: gate.has(uid), myGate: mine };
}

/** The private islands on my map. Nobody else learns that they exist. */
export function privateIslands(uid: number): ZoneState[] {
  present();
  return islandsFor(uid).map((id) => zoneState(uid, id));
}

/** Example friends take a break of 5 minutes in every quarter of an hour, each at another moment. */
const DEMO_ROUND_MS = 15 * 60_000;
const DEMO_BREAK_MIN = 5;
function restOf(r: Row): Rest | null {
  const now = Date.now();
  if (!r.owner) return r.break_until ? { min: Math.max(1, Math.round((r.break_until - (r.break_from ?? r.break_until)) / 60_000)), until: r.break_until, left: r.break_until - now } : null;
  if (!r.arrived) return null;
  const at = (now + r.user_id * 5 * 60_000) % DEMO_ROUND_MS;
  const left = DEMO_BREAK_MIN * 60_000 - at;
  return left > 0 ? { min: DEMO_BREAK_MIN, until: now + left, left } : null;
}
/** My own break. */
export function myRest(uid: number): Rest | null {
  const r = present().find((x) => x.user_id === uid);
  return r ? restOf(r) : null;
}

/** On a break in the lounge: since when. Null: not in the lounge. */
export const loungeSince = (uid: number, rows = present()): number | null => {
  const r = rows.find((x) => x.user_id === uid);
  return r?.break_until ? (r.break_from ?? 0) : null;
};
/** Who hears what is said in the lounge (true) or at the gates (false). Example friends are not among them. */
export const listeners = (rows: Row[], lounge: boolean) => rows.filter((r) => !r.owner && !!r.break_until === lounge);
/** Example friends at their gate or in the lounge. */
export const demosIn = (rows: Row[], lounge: boolean) => rows.filter((r) => r.owner && r.arrived && !!restOf(r) === lounge);

export const inZone = (uid: number) => present().some((r) => r.user_id === uid);

/** The app is open on another page: my plane waits at its gate. */
export function keepAtZone(uid: number) {
  db().prepare("UPDATE zone SET until = MAX(until, ?) WHERE user_id = ? AND arrived = 1 AND owner IS NULL").run(Date.now() + STAY_MS, uid);
}

/**
 * Take off to the zone (`arrived` false), or land there. `stay`: only if my plane is still there.
 * `to`: a private island, "new" for a new one, or null for the friends' zone. Without it: where I am.
 */
export function joinZone(me: User, arrived: boolean, stay = false, to?: number | "new" | null, name: string | null = null) {
  db()
    .transaction(() => {
      const all = present();
      const was = all.find((r) => r.user_id === me.id);
      if (!was && stay) return;
      if (typeof to === "number" && !maySee(me.id, to)) throw new HttpError("This private island is gone, or your invitation has ended.", 410);
      const island = to === "new" ? makeIsland(me.id, name) : to === undefined || stay ? (was?.island ?? null) : to;
      const g = groupOf(me.id, all, island);
      const row = g.rows.find((r) => r.user_id === me.id);
      if (!row && g.rows.length >= MAX_GATES) throw new HttpError(`${island ? "This private island" : "The friends' zone"} is full: ${MAX_GATES} planes are there.`, 409);
      // From one island to another: what I sent from there ends, and so does my break.
      if (was && !row) db().prepare("DELETE FROM zone WHERE user_id = ?").run(me.id);
      if (!row) for (const t of ["zone_invites", "meetings"]) db().prepare(`DELETE FROM ${t} WHERE from_id = ?`).run(me.id);
      if (island) guestCame(island, me.id);
      const cur = currentSession(me.id);
      const running = cur && !cur.end_at ? cur.id : null;
      const now = Date.now();
      const landed = arrived || !!row?.arrived;
      db()
        .prepare("INSERT INTO zone (user_id, gate, since, until, arrived, session_id, island) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET gate = excluded.gate, until = excluded.until, arrived = excluded.arrived, session_id = excluded.session_id, approach = NULL, cleared = NULL")
        .run(me.id, g.mine, row?.since ?? now, now + (landed ? STAY_MS : FLIGHT_MS), landed ? 1 : 0, landed ? running : null, island);
      // A plane is only in one place.
      db().prepare("DELETE FROM visits WHERE visitor_id = ?").run(me.id);
      // I am coming: every invitation is answered. (While I am there, a new one to another island stays open.)
      if (!row) db().prepare("UPDATE zone_invites SET answered = 1 WHERE to_id = ? AND answered = 0").run(me.id);
    })
    .immediate();
}

/**
 * My plane is near the zone and asks to land. Whoever asked first lands first,
 * and the next one only when that plane stands at its gate. The page asks
 * again until the answer is true.
 */
export function askToLand(me: User): boolean {
  return db()
    .transaction(() => {
      const now = Date.now();
      const { rows } = groupOf(me.id);
      const row = rows.find((r) => r.user_id === me.id);
      if (!row || row.arrived || row.cleared) return true;
      row.approach ??= now;
      const clear = !runwayBusy(rows, now) && waiting(rows)[0].user_id === me.id;
      db().prepare("UPDATE zone SET approach = ?, cleared = ?, until = ? WHERE user_id = ?").run(row.approach, clear ? now : null, now + (clear ? LAND_MS : WAIT_MS), me.id);
      return clear;
    })
    .immediate();
}

export function leaveZone(uid: number) {
  db().prepare("DELETE FROM zone WHERE user_id = ? AND owner IS NULL").run(uid);
  for (const t of ["zone_invites", "meetings"]) db().prepare(`DELETE FROM ${t} WHERE from_id = ?`).run(uid);
}

/* ---------- Example friends ---------- */

const JOBS: [string, string][] = [["Economics", "#8fb8de"], ["Mechanics", "#e7a77a"], ["Chemistry", "#9bd3a4"]];

/** They study while they are at the zone, whatever their timetable says. */
function demoStatus(u: User, r: Row): Status {
  const since = r.since;
  if (restOf(r)) return { ...statusOf(u), kind: "online", course: null, color: null, activity: null, ms: null, reached: null };
  const cur = currentSession(u.id);
  if (cur && !cur.end_at && !cur.paused_at) return statusOf(u);
  const [course, color] = JOBS[u.id % JOBS.length];
  return { kind: "studying", course, color, activity: null, ms: (cur ? durationMs(cur) : 0) + Date.now() - since + (17 + (u.id % 5) * 13) * 60_000, seen: u.last_seen_at };
}

/** Three example friends fly to the zone together and study there for half an hour (to try it alone). They queue in the sky and land one by one. */
export function sendDemoGroup(uid: number): string[] {
  if (getAppSettings().hideExamples) return [];
  const pool = db()
    .prepare("SELECT u.id, u.name FROM users u JOIN friendships f ON (f.from_id = u.id AND f.to_id = @uid) OR (f.to_id = u.id AND f.from_id = @uid) WHERE u.is_demo = 1 AND f.accepted = 1 ORDER BY EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.end_at IS NULL) DESC, u.id LIMIT 3")
    .all({ uid }) as { id: number; name: string }[];
  db()
    .transaction(() => {
      db().prepare("DELETE FROM zone WHERE owner = ?").run(uid);
      const { rows, gate, mine } = groupOf(uid, present(), null);
      const taken = new Set([...rows.map((r) => gate.get(r.user_id)!), mine]);
      const now = Date.now();
      for (const [n, p] of pool.entries()) {
        let g = 0;
        while (taken.has(g)) g++;
        taken.add(g);
        db().prepare("INSERT OR REPLACE INTO zone (user_id, gate, since, until, arrived, session_id, owner, approach) VALUES (?, ?, ?, ?, 0, NULL, ?, ?)").run(p.id, g, now, now + 30 * 60_000, uid, now + n);
        db().prepare("DELETE FROM visits WHERE visitor_id = ?").run(p.id);
      }
    })
    .immediate();
  return pool.map((p) => p.name.split(" ")[0]);
}

/** One example friend accepts my invitation and flies here. */
export function sendDemoFriend(uid: number, friend: number) {
  db()
    .transaction(() => {
      const rows = present();
      const island = placeOf(uid, rows);
      if (rows.some((r) => r.user_id === friend && r.owner === uid && r.island === island)) return;
      if (island) addGuest(island, friend);
      const g = groupOf(uid, rows, island);
      if (g.rows.length >= MAX_GATES) throw new HttpError(`${island ? "This private island" : "The friends' zone"} is full: ${MAX_GATES} planes are there.`, 409);
      const taken = new Set([...g.gate.values(), g.mine]);
      let gate = 0;
      while (taken.has(gate)) gate++;
      const now = Date.now();
      db().prepare("INSERT OR REPLACE INTO zone (user_id, gate, since, until, arrived, session_id, owner, approach, island) VALUES (?, ?, ?, ?, 0, NULL, ?, ?, ?)").run(friend, gate, now, now + 30 * 60_000, uid, now, island);
      db().prepare("DELETE FROM visits WHERE visitor_id = ?").run(friend);
    })
    .immediate();
}
