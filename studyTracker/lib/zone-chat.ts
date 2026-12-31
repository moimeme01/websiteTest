/**
 * The tower radio of the friends' zone (server side). Whoever is at the zone, or
 * on the way to it, hears what is said there. The lounge has its own radio: what is
 * said in it stays among the people on a break, and they don't hear the gates.
 * Like a real voice, a message only
 * reaches the people who are there at that moment: who comes later does not see
 * it. What you heard stays on your radio until midnight, also when you leave and come
 * back. Then it is erased, and a recap is left (lib/diary.ts): in the logbook of the
 * place, or for the lounge on the lounge radio itself.
 */
import { db, visibleUser } from "./db";
import { HttpError, type User } from "./auth";
import { startOfDay } from "./time";
import { demosIn, listeners, loungeSince, zoneGroup } from "./friends-zone";
import { demoLine } from "./demo";
import { loungeRecap } from "./diary";
import { voicesFor, type VoiceMessage } from "./voice";

export type ZoneMessage = { id: number; username: string; name: string; mine: boolean; /** Their gate at that time: it gives the colour. */ gate: number; text: string; at: number };
export type ZoneChat = { /** Of the lounge, or of the gates. */ lounge: boolean; messages: ZoneMessage[]; /** The start of today: what is older was erased. */ from: number; /** An example friend is about to answer. */ talking: string[]; /** The recap of the last day I was in this lounge. */ before: { day: string; text: string } | null; /** Voice messages of today that I may play. */ voices: VoiceMessage[] };

export function zoneChat(me: User): ZoneChat {
  const row = zoneGroup(me.id).rows.find((r) => r.user_id === me.id);
  const from = startOfDay(new Date()).getTime();
  if (!row) return { lounge: false, messages: [], from, talking: [], before: null, voices: [] };
  const now = Date.now();
  const lounge = loungeSince(me.id, [row]) !== null;
  const all = db()
    .prepare(`SELECT m.id, m.from_id, m.gate, m.text, m.at, u.username, u.name FROM zone_messages m JOIN zone_heard h ON h.message_id = m.id AND h.user_id = ? JOIN users u ON u.id = m.from_id WHERE m.lounge = ? AND m.at >= ? AND m.island IS ? AND ${visibleUser()} ORDER BY m.at DESC, m.id DESC LIMIT 200`)
    .all(me.id, lounge ? 1 : 0, from, row.island) as { id: number; from_id: number; gate: number; text: string; at: number; username: string; name: string }[];
  return {
    lounge,
    from,
    messages: all.filter((m) => m.at <= now).reverse().map((m) => ({ id: m.id, username: m.username, name: m.name, mine: m.from_id === me.id, gate: m.gate, text: m.text, at: m.at })),
    talking: [...new Set(all.filter((m) => m.at > now).map((m) => m.username))],
    before: lounge ? loungeRecap(me.id, row.island ?? 0) : null,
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
      const island = rows.find((r) => r.user_id === me.id)?.island ?? null;
      if (!rows.some((r) => r.user_id === me.id && r.arrived)) throw new HttpError("Your plane is not at the friends' zone.", 409);
      if ((db().prepare("SELECT COUNT(*) n FROM zone_messages WHERE from_id = ? AND at > ?").get(me.id, now - 10_000) as { n: number }).n >= 12) throw new HttpError("Slow down a little.", 429);
      // In the lounge only the others in the lounge hear me, at the gates only the others there.
      const lounge = loungeSince(me.id, rows) !== null;
      const people = listeners(rows, lounge);
      const put = (from: number, t: string, at: number) => {
        const id = db().prepare("INSERT INTO zone_messages (from_id, gate, text, at, lounge, island) VALUES (?, ?, ?, ?, ?, ?)").run(from, gate.get(from)!, t, at, lounge ? 1 : 0, island).lastInsertRowid;
        for (const r of people) db().prepare("INSERT INTO zone_heard (message_id, user_id) VALUES (?, ?)").run(id, r.user_id);
      };
      put(me.id, text, now);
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
