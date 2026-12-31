/**
 * Private islands (server side): a friends' zone that only its guests see. It
 * works like the shared one (gates, queue, radio, lounge: lib/friends-zone.ts),
 * but who is there is a list instead of "friends of friends".
 *
 * A guest sees the island from the invitation on, for as long as the invitation
 * is open. Whoever flew there may come back. The island is gone when the last
 * person leaves (`present` in lib/friends-zone.ts erases it).
 */
import { db } from "./db";

/** An invitation ends after a quarter of an hour. */
export const INVITE_MS = 15 * 60_000;

/** A new island, with its maker as the first guest. */
export function makeIsland(maker: number): number {
  const now = Date.now();
  const id = Number(db().prepare("INSERT INTO islands (at) VALUES (?)").run(now).lastInsertRowid);
  db().prepare("INSERT INTO island_guests (island_id, user_id, at, been) VALUES (?, ?, ?, 1)").run(id, maker, now);
  return id;
}

export function addGuest(island: number, uid: number) {
  db().prepare("INSERT INTO island_guests (island_id, user_id, at) VALUES (?, ?, ?) ON CONFLICT(user_id, island_id) DO UPDATE SET at = excluded.at").run(island, uid, Date.now());
}

/** They flew there. */
export const guestCame = (island: number, uid: number) => db().prepare("UPDATE island_guests SET been = 1 WHERE island_id = ? AND user_id = ?").run(island, uid);

/** "Not now": the island leaves their map, unless they were there before. */
export const guestDeclined = (island: number, uid: number) => db().prepare("DELETE FROM island_guests WHERE island_id = ? AND user_id = ? AND been = 0").run(island, uid);

/** The private islands I may see, the oldest first. */
export const islandsFor = (uid: number) => (db().prepare("SELECT island_id id FROM island_guests WHERE user_id = ? AND (been = 1 OR at > ?) ORDER BY island_id").all(uid, Date.now() - INVITE_MS) as { id: number }[]).map((r) => r.id);
export const maySee = (uid: number, island: number) => islandsFor(uid).includes(island);
