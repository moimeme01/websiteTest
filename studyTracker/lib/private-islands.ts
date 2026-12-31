/**
 * Private islands (server side): a friends' zone that only its guests see. It
 * works like the shared one (gates, queue, radio, lounge: lib/friends-zone.ts),
 * but who is there is a list instead of "friends of friends".
 *
 * A guest sees the island from the invitation on, for as long as the invitation
 * is open. Whoever flew there may come back. The island is gone when the last
 * person leaves (`present` in lib/friends-zone.ts erases it).
 *
 * An island with a name stays, also when it is empty. Only its owner invites
 * people, once: from then on they fly there when they like. It has its own
 * logbook (lib/diary.ts).
 */
import { db } from "./db";
import { HttpError, userById, type User } from "./auth";

/** An invitation ends after a quarter of an hour. */
export const INVITE_MS = 15 * 60_000;

/** A new island, with its maker as the first guest. */
export function makeIsland(maker: number, name: string | null = null): number {
  const now = Date.now();
  const id = Number(db().prepare("INSERT INTO islands (at, name, owner) VALUES (?, ?, ?)").run(now, name, name ? maker : null).lastInsertRowid);
  db().prepare("INSERT INTO island_guests (island_id, user_id, at, been) VALUES (?, ?, ?, 1)").run(id, maker, now);
  return id;
}

export function addGuest(island: number, uid: number) {
  db().prepare("INSERT INTO island_guests (island_id, user_id, at) VALUES (?, ?, ?) ON CONFLICT(user_id, island_id) DO UPDATE SET at = excluded.at, told = 0").run(island, uid, Date.now());
}

/** They flew there. */
export const guestCame = (island: number, uid: number) => db().prepare("UPDATE island_guests SET been = 1 WHERE island_id = ? AND user_id = ?").run(island, uid);

/** "Not now": the island leaves their map, unless they were there before. */
export const guestDeclined = (island: number, uid: number) => db().prepare("DELETE FROM island_guests WHERE island_id = ? AND user_id = ? AND been = 0").run(island, uid);

/** The private islands I may see, the oldest first. */
export const islandsFor = (uid: number) => (db().prepare("SELECT g.island_id id FROM island_guests g JOIN islands i ON i.id = g.island_id WHERE g.user_id = ? AND (g.been = 1 OR i.name IS NOT NULL OR g.at > ?) ORDER BY g.island_id").all(uid, Date.now() - INVITE_MS) as { id: number }[]).map((r) => r.id);
export const maySee = (uid: number, island: number) => islandsFor(uid).includes(island);

/* ---------- Islands with a name: they stay ---------- */

/** Planes that fit, so everybody of the island can be there at once (MAX_GATES in lib/friends-zone.ts). */
export const MAX_PEOPLE = 12;
const MAX_OWN = 6;
const NAME_MAX = 24;

type Kept = { id: number; name: string; owner: number | null };
export const keptIsland = (island: number) => (db().prepare("SELECT id, name, owner FROM islands WHERE id = ? AND name IS NOT NULL").get(island) as Kept | undefined) ?? null;

/** A name that can be shown, or an error. */
export function islandName(input: unknown): string {
  const name = String(input ?? "").replace(/[\p{C}\s]+/gu, " ").trim();
  if (!name) throw new HttpError("Give your island a name.");
  if ([...name].length > NAME_MAX) throw new HttpError(`The name has at most ${NAME_MAX} letters.`);
  return name;
}
export function roomForOne(uid: number) {
  if ((db().prepare("SELECT COUNT(*) n FROM islands WHERE owner = ? AND name IS NOT NULL").get(uid) as { n: number }).n >= MAX_OWN) throw new HttpError(`You can keep ${MAX_OWN} islands. Delete one first.`);
}

/** Everybody who may come: the owner first, then those who came first. */
export const guestsOf = (island: number) => db().prepare("SELECT g.user_id id, g.been FROM island_guests g JOIN islands i ON i.id = g.island_id WHERE g.island_id = ? ORDER BY g.user_id IS NOT i.owner, g.been DESC, g.at, g.user_id").all(island) as { id: number; been: number }[];

/** An island of mine, or one where I am invited. `own`: it has to be mine. */
export function keptOrThrow(uid: number, input: unknown, own = false): Kept {
  const k = keptIsland(Number(input) || 0);
  if (!k || !maySee(uid, k.id)) throw new HttpError("This island is gone.", 404);
  if (own && k.owner !== uid) throw new HttpError("Only the owner of this island can do that.", 403);
  return k;
}

export type IslandPerson = { username: string; name: string; me: boolean; owner: boolean; /** They have been there. */ been: boolean; demo: boolean };
export type IslandInfo = { id: number; name: string; mine: boolean; people: IslandPerson[]; max: number };
export function islandInfo(uid: number, input: unknown): IslandInfo {
  const k = keptOrThrow(uid, input);
  const people = guestsOf(k.id).flatMap((g) => {
    const u = userById(g.id);
    return u && !u.disabled ? [{ username: u.username, name: u.name, me: u.id === uid, owner: u.id === k.owner, been: !!g.been, demo: !!u.is_demo }] : [];
  });
  return { id: k.id, name: k.name, mine: k.owner === uid, people, max: MAX_PEOPLE };
}

export const renameIsland = (me: User, id: unknown, name: unknown) => db().prepare("UPDATE islands SET name = ? WHERE id = ?").run(islandName(name), keptOrThrow(me.id, id, true).id);

/** The owner takes somebody off the list, or I leave it myself. A plane that is there flies home. */
export function dropGuest(me: User, input: unknown, username: unknown) {
  const u = db().prepare("SELECT id FROM users WHERE username = ?").get(String(username ?? "")) as { id: number } | undefined;
  const k = keptOrThrow(me.id, input, u?.id !== me.id);
  if (!u) throw new HttpError("This person is not on the list.", 404);
  if (u.id === k.owner) throw new HttpError("This island is yours. You can delete it.");
  db()
    .transaction(() => {
      db().prepare("DELETE FROM zone WHERE user_id = ? AND island = ?").run(u.id, k.id);
      db().prepare("DELETE FROM island_guests WHERE user_id = ? AND island_id = ?").run(u.id, k.id);
    })
    .immediate();
}

/** With its logbook. The planes that are there fly home (the table `zone` follows). */
export function deleteIsland(me: User, input: unknown) {
  const k = keptOrThrow(me.id, input, true);
  db().prepare("DELETE FROM islands WHERE id = ?").run(k.id);
  tidyIslands();
}

/** The logbooks of islands that are gone, and islands whose owner has no account any more: the next one on the list takes over. */
export function tidyIslands() {
  db().exec(`
    UPDATE islands SET owner = (SELECT g.user_id FROM island_guests g JOIN users u ON u.id = g.user_id WHERE g.island_id = islands.id AND g.been = 1 AND u.is_demo = 0 ORDER BY g.at LIMIT 1) WHERE name IS NOT NULL AND owner IS NULL;
    DELETE FROM islands WHERE name IS NOT NULL AND owner IS NULL;
    DELETE FROM diary WHERE place > 0 AND place NOT IN (SELECT id FROM islands);
    DELETE FROM lounge_recaps WHERE place > 0 AND place NOT IN (SELECT id FROM islands);
  `);
}
