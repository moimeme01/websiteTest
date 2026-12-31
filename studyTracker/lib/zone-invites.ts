/**
 * Invitations to the friends' zone (server side). An invitation ends after a
 * quarter of an hour, when it is answered, or when whoever sent it flies home.
 */
import { db } from "./db";
import { push } from "./push";
import { HttpError, userById, type User } from "./auth";
import { inZone, sendDemoFriend, zoneState } from "./friends-zone";
import { friendOrThrow, friendsOf, statusOf, travelPlane, type GatePlane, type Person, type Status } from "./social";

const INVITE_MS = 15 * 60_000;

/** An invitation I got. */
export type ZoneInvite = Person & {
  /** When it was sent (epoch ms). */
  at: number;
  /** First names of the others who are there. */
  there: string[];
  plane: Pick<GatePlane, "model" | "seed" | "paint">;
};

/** A friend I can invite. */
export type Invitable = Person & { status: Status; invited: boolean };

const isThere = (uid: number) => !!db().prepare("SELECT 1 FROM zone WHERE user_id = ? AND arrived = 1").get(uid);
const RANK = { studying: 1, break: 1, online: 0, away: 2 };

/** My friends who are not at the zone: first those who are online. */
export function invitable(uid: number): Invitable[] {
  const here = new Set(zoneState(uid).members.map((m) => m.username));
  const sent = new Set((db().prepare("SELECT to_id id FROM zone_invites WHERE from_id = ? AND at > ?").all(uid, Date.now() - INVITE_MS) as { id: number }[]).map((r) => r.id));
  return friendsOf(uid)
    .filter((u) => !here.has(u.username))
    .map((u) => ({ username: u.username, name: u.name, demo: !!u.is_demo, status: statusOf(u), invited: sent.has(u.id) }))
    .sort((a, b) => RANK[a.status.kind] - RANK[b.status.kind] || (b.status.seen ?? "").localeCompare(a.status.seen ?? "") || a.name.localeCompare(b.name));
}

export function inviteToZone(me: User, username: unknown) {
  const friend = friendOrThrow(me.id, String(username ?? ""));
  if (!inZone(me.id) || !isThere(me.id)) throw new HttpError("Your plane is not at the friends' zone any more.", 409);
  // An example friend has no page to answer on: they simply come.
  if (friend.is_demo) return sendDemoFriend(me.id, friend.id);
  const now = Date.now();
  db().prepare("DELETE FROM zone_invites WHERE at < ?").run(now - INVITE_MS);
  // Asked twice: the first one still counts, so that nobody gets it again and again.
  const added = db().prepare("INSERT OR IGNORE INTO zone_invites (from_id, to_id, at) VALUES (?, ?, ?)").run(me.id, friend.id, now).changes;
  const invite = added && invitesFor(friend.id).find((i) => i.username === me.username);
  if (!invite) return;
  // Also on the devices of my friend, with the app closed. I don't wait for it.
  const there = invite.there.length > 3 ? `${invite.there.slice(0, 2).join(", ")} and ${invite.there.length - 2} more` : invite.there.join(", ").replace(/, ([^,]*)$/, " and $1");
  push(friend.id, { title: `${me.name} invites you to the friends' island`, body: `${there ? `Already there: ${there}. ` : ""}Click to answer.`, url: "/", stay: true, tag: `invite-${me.username}` }, INVITE_MS / 1000).catch((e) => console.error("Invitation alert:", (e as Error).message));
}

/** "Not now". The sender is not told; their list only says "Invited". */
export function declineInvite(uid: number, username: unknown) {
  const from = friendOrThrow(uid, String(username ?? ""));
  db().prepare("UPDATE zone_invites SET answered = 1 WHERE from_id = ? AND to_id = ?").run(from.id, uid);
}

/** Open invitations for me, the oldest first. None while my own plane is there. */
export function invitesFor(uid: number): ZoneInvite[] {
  const rows = db().prepare("SELECT from_id id, at FROM zone_invites WHERE to_id = ? AND answered = 0 AND at > ? ORDER BY at").all(uid, Date.now() - INVITE_MS) as { id: number; at: number }[];
  if (!rows.length || inZone(uid)) return [];
  const members = zoneState(uid).members;
  return rows.flatMap((r) => {
    const u = userById(r.id);
    if (!u || u.disabled || !members.some((m) => m.username === u.username && m.friend)) return [];
    const { model, seed, paint } = travelPlane(u.id);
    return [{ username: u.username, name: u.name, demo: false, at: r.at, there: members.filter((m) => m.username !== u.username && m.arrived).map((m) => m.name.split(" ")[0]), plane: { model, seed, paint } }];
  });
}
