/**
 * Invitations to the friends' zone (server side). An invitation ends after a
 * quarter of an hour, when it is answered, or when whoever sent it flies home.
 */
import { db } from "./db";
import { push } from "./push";
import { HttpError, userById, type User } from "./auth";
import { MAX_GATES, inZone, islandOf, joinZone, sendDemoFriend, zoneState } from "./friends-zone";
import { INVITE_MS, MAX_PEOPLE, addGuest, guestDeclined, guestsOf, islandName, keptIsland, keptOrThrow, roomForOne } from "./private-islands";
import { friendOrThrow, friendsOf, statusOf, travelPlane, type GatePlane, type Person, type Status } from "./social";

/** An invitation I got. */
export type ZoneInvite = Person & {
  /** When it was sent (epoch ms). */
  at: number;
  /** To this private island, or null: the friends' zone. */
  island: number | null;
  /** The name of the island, when it is one that stays: this invitation does not end. */
  kept: string | null;
  /** We agreed to meet there: my plane takes off without another question. */
  agreed: boolean;
  /** First names of the others who are there. */
  there: string[];
  plane: Pick<GatePlane, "model" | "seed" | "paint">;
};

/** A friend I can invite. */
export type Invitable = Person & { status: Status; invited: boolean };

const isThere = (uid: number) => !!db().prepare("SELECT 1 FROM zone WHERE user_id = ? AND arrived = 1").get(uid);
const RANK = { studying: 1, break: 1, online: 0, away: 2 };

/** My friends who are not where I am: first those who are online. `everybody`: for a new island. */
export function invitable(uid: number, everybody = false): Invitable[] {
  const here = new Set(everybody ? [] : zoneState(uid).members.map((m) => m.username));
  const sent = new Set((db().prepare("SELECT to_id id FROM zone_invites WHERE from_id = ? AND at > ?").all(uid, Date.now() - INVITE_MS) as { id: number }[]).map((r) => r.id));
  return friendsOf(uid)
    .filter((u) => !here.has(u.username))
    .map((u) => ({ username: u.username, name: u.name, demo: !!u.is_demo, status: statusOf(u), invited: sent.has(u.id) }))
    .sort((a, b) => RANK[a.status.kind] - RANK[b.status.kind] || (b.status.seen ?? "").localeCompare(a.status.seen ?? "") || a.name.localeCompare(b.name));
}

/** A new private island: my plane takes off, and these friends are invited at once. */
export function flyPrivate(me: User, guests: unknown, named: unknown) {
  const names = [...new Set(Array.isArray(guests) ? guests.map(String) : [])];
  if (names.length >= MAX_GATES) throw new HttpError(`A private island has room for ${MAX_GATES} planes, yours included.`);
  // First check everybody, so that nothing happens when one name is wrong.
  const friends = names.map((n) => friendOrThrow(me.id, n));
  const name = named === undefined || named === null ? null : islandName(named);
  if (name) roomForOne(me.id);
  joinZone(me, false, false, "new", name);
  for (const f of friends) invite(me, f);
}

export function inviteToZone(me: User, username: unknown) {
  const friend = friendOrThrow(me.id, String(username ?? ""));
  if (!inZone(me.id) || !isThere(me.id)) throw new HttpError("Your plane is not at the friends' zone any more.", 409);
  const kept = keptIsland(islandOf(me.id) ?? 0);
  if (kept && kept.owner !== me.id) throw new HttpError(`Only the owner invites people to ${kept.name}.`, 403);
  invite(me, friend);
}

/** To an island of mine that stays, from anywhere. */
export function inviteToKept(me: User, island: unknown, username: unknown) {
  const { id } = keptOrThrow(me.id, island, true);
  const friend = friendOrThrow(me.id, String(username ?? ""));
  if (friend.is_demo && islandOf(me.id) === id) return sendDemoFriend(me.id, friend.id);
  askToKept(me, friend, id);
}
/** Invited once, they stay on the list. A second time only shows the pass again. */
function askToKept(me: User, friend: ReturnType<typeof friendOrThrow>, id: number) {
  const list = guestsOf(id);
  if (list.some((g) => g.id === friend.id && g.been)) return;
  if (!list.some((g) => g.id === friend.id) && list.length >= MAX_PEOPLE) throw new HttpError(`An island has room for ${MAX_PEOPLE} people.`);
  addGuest(id, friend.id);
  if (friend.is_demo) return;
  push(friend.id, { title: `${me.name} invites you to ${keptIsland(id)!.name}`, body: "A private island that stays. Click to answer.", url: "/", stay: true, tag: `invite-${me.username}` }, 86_400).catch((e) => console.error("Invitation alert:", (e as Error).message));
}

/** They invited me, but I stay: they get an invitation to my island, and theirs is answered. */
export function inviteHere(me: User, username: unknown) {
  const friend = friendOrThrow(me.id, String(username ?? ""));
  // Also when they said "Not now" to an earlier one: now they want to study with me.
  db().prepare("DELETE FROM zone_invites WHERE from_id = ? AND to_id = ? AND answered = 1").run(me.id, friend.id);
  inviteToZone(me, username);
  declineInvite(me.id, username);
}

/** `agreed`: they asked me to meet there. */
export function invite(me: User, friend: ReturnType<typeof friendOrThrow>, agreed = false) {
  // An example friend has no page to answer on: they simply come.
  if (friend.is_demo) return sendDemoFriend(me.id, friend.id);
  const now = Date.now();
  const island = islandOf(me.id);
  if (island && keptIsland(island)) return askToKept(me, friend, island);
  if (island) addGuest(island, friend.id);
  db().prepare("DELETE FROM zone_invites WHERE at < ?").run(now - INVITE_MS);
  // Asked twice: the first one still counts, so that nobody gets it again and again.
  const added = db().prepare("INSERT OR IGNORE INTO zone_invites (from_id, to_id, at, island, agreed) VALUES (?, ?, ?, ?, ?)").run(me.id, friend.id, now, island, agreed ? 1 : 0).changes;
  const invite = added && invitesFor(friend.id).find((i) => i.username === me.username);
  if (!invite) return;
  // Also on the devices of my friend, with the app closed. I don't wait for it.
  const there = invite.there.length > 3 ? `${invite.there.slice(0, 2).join(", ")} and ${invite.there.length - 2} more` : invite.there.join(", ").replace(/, ([^,]*)$/, " and $1");
  push(friend.id, { title: `${agreed ? `${me.name} said yes and flies to` : `${me.name} invites you to`} ${island ? "a private island" : "the friends' island"}`, body: `${there ? `Already there: ${there}. ` : ""}${agreed ? "Click to take off too." : "Click to answer."}`, url: "/", stay: true, tag: `invite-${me.username}` }, INVITE_MS / 1000).catch((e) => console.error("Invitation alert:", (e as Error).message));
}

/** "Not now". The sender is not told; their list only says "Invited". */
export function declineInvite(uid: number, username: unknown) {
  const from = friendOrThrow(uid, String(username ?? ""));
  // "Not now" to an island that stays: only the pass goes away. The island waits on my map.
  const i = invitesFor(uid).find((x) => x.username === from.username);
  if (i?.kept) return void db().prepare("UPDATE island_guests SET told = 1 WHERE island_id = ? AND user_id = ?").run(i.island, uid);
  const row = db().prepare("SELECT island FROM zone_invites WHERE from_id = ? AND to_id = ?").get(from.id, uid) as { island: number | null } | undefined;
  if (row?.island) guestDeclined(row.island, uid);
  db().prepare("UPDATE zone_invites SET answered = 1 WHERE from_id = ? AND to_id = ?").run(from.id, uid);
}

/** Open invitations for me, the oldest first. None to the place where my own plane is. */
export function invitesFor(uid: number): ZoneInvite[] {
  const rows = db().prepare("SELECT from_id id, at, island, agreed FROM zone_invites WHERE to_id = ? AND answered = 0 AND at > ? ORDER BY at").all(uid, Date.now() - INVITE_MS) as { id: number; at: number; island: number | null; agreed: number }[];
  const kept = db().prepare("SELECT i.owner id, i.id island, i.name, g.at FROM island_guests g JOIN islands i ON i.id = g.island_id WHERE g.user_id = ? AND g.been = 0 AND g.told = 0 AND i.name IS NOT NULL AND i.owner IS NOT NULL ORDER BY g.at").all(uid) as { id: number; island: number; name: string; at: number }[];
  if (!rows.length && !kept.length) return [];
  const here = inZone(uid) ? islandOf(uid) : undefined;
  const short = rows.flatMap<ZoneInvite>((r) => {
    if (r.island === here) return [];
    const members = zoneState(uid, r.island).members;
    const u = userById(r.id);
    if (!u || u.disabled || !members.some((m) => m.username === u.username && m.friend)) return [];
    const { model, seed, paint } = travelPlane(u.id);
    return [{ username: u.username, name: u.name, demo: false, at: r.at, island: r.island, kept: null, agreed: !!r.agreed, there: members.filter((m) => m.username !== u.username && m.arrived).map((m) => m.name.split(" ")[0]), plane: { model, seed, paint } }];
  });
  // One pass per person at a time.
  for (const k of kept) {
    const u = userById(k.id);
    if (!u || u.disabled || short.some((i) => i.username === u.username)) continue;
    const { model, seed, paint } = travelPlane(u.id);
    short.push({ username: u.username, name: u.name, demo: false, at: k.at, island: k.island, kept: k.name, agreed: false, there: zoneState(uid, k.island).members.filter((m) => m.arrived).map((m) => m.name.split(" ")[0]), plane: { model, seed, paint } });
  }
  return short;
}
