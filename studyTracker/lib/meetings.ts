/**
 * Leaving a private island to meet a friend who invited me (server side). When
 * the friend has to move too, they are asked first: "Anna wants to meet you on a
 * new private island". Both planes take off when they accept. The question ends
 * after a quarter of an hour, or when whoever asked flies somewhere else.
 */
import { db } from "./db";
import { push } from "./push";
import { HttpError, userById, type User } from "./auth";
import { islandOf, joinZone, zoneState } from "./friends-zone";
import { INVITE_MS } from "./private-islands";
import { friendOrThrow, travelPlane, type GatePlane, type Person } from "./social";
import { declineInvite, invite } from "./zone-invites";

export type Place = "new" | "friends";
export type Meetings = {
  /** What I asked, until it is answered. `refused`: they can't. */
  mine: (Person & { place: Place; refused: boolean }) | null;
  /** What my friends ask me. */
  asked: (Person & { place: Place; at: number; plane: Pick<GatePlane, "model" | "seed" | "paint"> })[];
  /** First names of the others on my private island: they stay when I leave. */
  mates: string[];
};
type Row = { from_id: number; to_id: number; place: Place; at: number; refused: number };

const where = (p: Place) => (p === "new" ? "a new private island" : "the friends' island");

/** Ask the friend who invited me to meet at this place. */
export function askToMeet(me: User, username: unknown, place: unknown) {
  if (place !== "new" && place !== "friends") throw new HttpError("Choose where to meet.");
  const friend = friendOrThrow(me.id, String(username ?? ""));
  const now = Date.now();
  if (!db().prepare("SELECT 1 FROM zone_invites WHERE from_id = ? AND to_id = ? AND answered = 0 AND at > ?").get(friend.id, me.id, now - INVITE_MS)) throw new HttpError("This invitation has ended.", 410);
  db().prepare("INSERT OR REPLACE INTO meetings (from_id, to_id, place, at) VALUES (?, ?, ?, ?)").run(me.id, friend.id, place, now);
  declineInvite(me.id, username);
  push(friend.id, { title: `${me.name} wants to meet you on ${where(place)}`, body: "Click to answer.", url: "/", stay: true, tag: `meet-${me.username}` }, INVITE_MS / 1000).catch((e) => console.error("Meeting alert:", (e as Error).message));
}

/** Yes: my plane takes off to the place, and theirs follows by itself. */
export function acceptMeeting(me: User, username: unknown) {
  const friend = friendOrThrow(me.id, String(username ?? ""));
  db()
    .transaction(() => {
      const m = db().prepare("SELECT * FROM meetings WHERE from_id = ? AND to_id = ? AND refused = 0 AND at > ?").get(friend.id, me.id, Date.now() - INVITE_MS) as Row | undefined;
      if (!m) throw new HttpError(`${friend.name.split(" ")[0]} does not wait for you any more.`, 410);
      joinZone(me, false, false, m.place === "new" ? "new" : null);
      // An older invitation from me must not stand in the way.
      db().prepare("DELETE FROM zone_invites WHERE from_id = ? AND to_id = ?").run(me.id, friend.id);
      db().prepare("DELETE FROM meetings WHERE from_id = ?").run(friend.id);
      invite(me, friend, true);
    })
    .immediate();
}

export function refuseMeeting(me: User, username: unknown) {
  db().prepare("UPDATE meetings SET refused = 1 WHERE from_id = ? AND to_id = ?").run(friendOrThrow(me.id, String(username ?? "")).id, me.id);
}

/** I don't wait any more, or I have read the "no". */
export const endMeeting = (uid: number) => db().prepare("DELETE FROM meetings WHERE from_id = ?").run(uid);

export function meetingsOf(uid: number): Meetings {
  const since = Date.now() - INVITE_MS;
  const person = (id: number) => {
    const u = userById(id);
    return u && !u.disabled ? { username: u.username, name: u.name, demo: !!u.is_demo } : null;
  };
  const m = db().prepare("SELECT * FROM meetings WHERE from_id = ? AND at > ?").get(uid, since) as Row | undefined;
  const to = m && person(m.to_id);
  return {
    mine: m && to ? { ...to, place: m.place, refused: !!m.refused } : null,
    asked: (db().prepare("SELECT * FROM meetings WHERE to_id = ? AND refused = 0 AND at > ? ORDER BY at").all(uid, since) as Row[]).flatMap((r) => {
      const p = person(r.from_id);
      if (!p) return [];
      const { model, seed, paint } = travelPlane(r.from_id);
      return [{ ...p, place: r.place, at: r.at, plane: { model, seed, paint } }];
    }),
    mates: islandOf(uid) ? zoneState(uid).members.filter((o) => !o.me).map((o) => o.name.split(" ")[0]) : [],
  };
}
