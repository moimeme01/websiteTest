/**
 * The tower radio of the friends' zone (server side). Whoever is at the zone, or
 * on the way to it, hears what is said there. The lounge has its own radio: what is
 * said in it stays among the people on a break, and they don't hear the gates.
 * A new break starts with an empty lounge radio. Like a real voice, a message only
 * reaches the people who are there at that moment: who comes later does not see
 * it, and after you leave you do not see it again.
 */
import { db, visibleUser } from "./db";
import { HttpError, type User } from "./auth";
import { KEEP_MESSAGES_MS } from "./social";
import { demosIn, listeners, loungeSince, zoneGroup } from "./friends-zone";
import { demoLine } from "./demo";
import { voicesFor, type VoiceMessage } from "./voice";

export type ZoneMessage = { id: number; username: string; name: string; mine: boolean; /** Their gate at that time: it gives the colour. */ gate: number; text: string; at: number };
export type ZoneChat = { /** Of the lounge, or of the gates. */ lounge: boolean; messages: ZoneMessage[]; /** An example friend is about to answer. */ talking: string[]; /** Voice messages of the last day that I may play. */ voices: VoiceMessage[] };

export function zoneChat(me: User): ZoneChat {
  const row = zoneGroup(me.id).rows.find((r) => r.user_id === me.id);
  if (!row) return { lounge: false, messages: [], talking: [], voices: [] };
  const now = Date.now();
  const since = loungeSince(me.id, [row]);
  const lounge = since !== null;
  const all = db()
    .prepare(`SELECT m.id, m.from_id, m.gate, m.text, m.at, u.username, u.name FROM zone_messages m JOIN zone_heard h ON h.message_id = m.id AND h.user_id = ? JOIN users u ON u.id = m.from_id WHERE m.lounge = ? AND m.at >= ? AND ${visibleUser()} ORDER BY m.at DESC, m.id DESC LIMIT 60`)
    .all(me.id, lounge ? 1 : 0, lounge ? since : row.since) as { id: number; from_id: number; gate: number; text: string; at: number; username: string; name: string }[];
  return {
    lounge,
    messages: all.filter((m) => m.at <= now).reverse().map((m) => ({ id: m.id, username: m.username, name: m.name, mine: m.from_id === me.id, gate: m.gate, text: m.text, at: m.at })),
    talking: [...new Set(all.filter((m) => m.at > now).map((m) => m.username))],
    voices: voicesFor(me.id),
  };
}

export function sayAtZone(me: User, input: unknown) {
  const text = String(input ?? "").trim().slice(0, 280);
  if (!text) throw new HttpError("Write something first.");
  const now = Date.now();
  db()
    .transaction(() => {
      const { rows, gate } = zoneGroup(me.id);
      if (!rows.some((r) => r.user_id === me.id && r.arrived)) throw new HttpError("Your plane is not at the friends' zone.", 409);
      if ((db().prepare("SELECT COUNT(*) n FROM zone_messages WHERE from_id = ? AND at > ?").get(me.id, now - 10_000) as { n: number }).n >= 12) throw new HttpError("Slow down a little.", 429);
      // In the lounge only the others in the lounge hear me, at the gates only the others there.
      const lounge = loungeSince(me.id, rows) !== null;
      const people = listeners(rows, lounge);
      const put = (from: number, t: string, at: number) => {
        const id = db().prepare("INSERT INTO zone_messages (from_id, gate, text, at, lounge) VALUES (?, ?, ?, ?, ?)").run(from, gate.get(from)!, t, at, lounge ? 1 : 0).lastInsertRowid;
        for (const r of people) db().prepare("INSERT INTO zone_heard (message_id, user_id) VALUES (?, ?)").run(id, r.user_id);
      };
      put(me.id, text, now);
      db().prepare("DELETE FROM zone_messages WHERE at < ?").run(now - KEEP_MESSAGES_MS);
      // An example friend answers a question, or anything when no real friend is there to do it. One at a time.
      const demos = demosIn(rows, lounge);
      const alone = people.length === 1;
      const pending = db().prepare("SELECT 1 FROM zone_messages m JOIN zone_heard h ON h.message_id = m.id WHERE h.user_id = ? AND m.lounge = ? AND m.at > ?").get(me.id, lounge ? 1 : 0, now);
      if (!demos.length || pending || !(alone || /\?/.test(text))) return;
      const who = demos[Math.floor(Math.random() * demos.length)].user_id;
      const u = db().prepare("SELECT username FROM users WHERE id = ?").get(who) as { username: string };
      const said = (db().prepare("SELECT text FROM zone_messages WHERE from_id = ? ORDER BY id DESC LIMIT 6").all(who) as { text: string }[]).map((m) => m.text);
      put(who, demoLine(u.username, text, said), now + 2200 + Math.round(Math.random() * 2500));
    })
    .immediate();
}
