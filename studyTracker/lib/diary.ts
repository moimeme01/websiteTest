/**
 * THE LOGBOOK (server side)
 * -------------------------
 * One page for each day that has passed: the hours, who was first, and a recap of
 * the radio. The friends' zone has a logbook, about you and your friends. Each
 * private island with a name has its own, about its people and what they studied
 * there. (An island without a name disappears, so it has none.)
 *
 * The hours are read from the sessions each time, so a corrected session is right
 * in the logbook too. The messages can't be: at midnight each person gets a recap
 * of what they heard that day (lib/radio-recap.ts), and then the messages of the
 * friends' zone, the private islands and the lounge are erased, voices included.
 * Nobody reads about a message that they could not hear. What was said in the
 * lounge stays out of the logbook: the lounge radio tells it itself the next time.
 */
import { db } from "./db";
import { durationMs, getSettings, saveSettings, type SessionRow } from "./data";
import { HttpError, userById } from "./auth";
import { friendsOf } from "./social";
import { guestsOf, keptIsland, maySee, tidyIslands } from "./private-islands";
import { recapOf, type RadioMessage, type RadioRecap } from "./radio-recap";
import { eraseOldVoices } from "./voice";
import { addDays, dayKey, DAY_MS, fmtDuration, parseDay, startOfDay } from "./time";

/** Pages that can be opened. */
const DAYS = 90;
/** So long the lounge radio tells about the last time. */
const LOUNGE_DAYS = 7;

/* ---------- At midnight ---------- */

/** Writes the recap of every day that has passed, then erases its messages. Quick when there is nothing to do. */
export function closeDays(now = Date.now()) {
  const today = startOfDay(new Date(now));
  const yesterday = dayKey(addDays(today, -1));
  const done = (db().prepare("SELECT MAX(day) d FROM diary_done").get() as { d: string | null }).d;
  if (done && done >= yesterday) return;
  db()
    .transaction(() => {
      const first = (db().prepare("SELECT MIN(at) at FROM (SELECT at FROM zone_messages UNION ALL SELECT at FROM voice_messages UNION ALL SELECT at FROM messages)").get() as { at: number | null }).at;
      let day = done ? addDays(parseDay(done), 1) : startOfDay(new Date(Math.max(first ?? now, now - DAYS * DAY_MS)));
      for (; day < today; day = addDays(day, 1)) writeDay(day);
      db().prepare("INSERT OR REPLACE INTO diary_done (day) VALUES (?)").run(yesterday);
      db().prepare("DELETE FROM diary_done WHERE day < ?").run(yesterday);
      db().prepare("DELETE FROM zone_messages WHERE at < ?").run(today.getTime());
      db().prepare("DELETE FROM lounge_recaps WHERE day < ?").run(dayKey(addDays(today, -LOUNGE_DAYS)));
      tidyIslands();
    })
    .immediate();
  eraseOldVoices(now);
}

function writeDay(day: Date) {
  const [a, b] = [day.getTime(), addDays(day, 1).getTime()];
  type Heard = { uid: number; place: number; lounge: number; text: RadioMessage[]; voice: { from: number; at: number }[] };
  const heard = new Map<string, Heard>();
  // -1: from before 4.7, when the island was not known.
  const of = (uid: number, island: number | null = null, lounge = 0) => {
    const place = Math.max(0, island ?? 0);
    const key = `${uid}|${place}|${lounge}`;
    return heard.get(key) ?? heard.set(key, { uid, place, lounge, text: [], voice: [] }).get(key)!;
  };
  type From = { uid: number; island: number | null; lounge: number };
  for (const m of db().prepare("SELECT h.user_id uid, m.island, m.lounge, m.from_id 'from', m.text, m.at FROM zone_messages m JOIN zone_heard h ON h.message_id = m.id WHERE m.at >= ? AND m.at < ?").all(a, b) as (RadioMessage & From)[]) of(m.uid, m.island, m.lounge).text.push(m);
  // Said while one was parked at the gate of the other.
  for (const m of db().prepare("SELECT to_id 'to', from_id 'from', text, at FROM messages WHERE at >= ? AND at < ?").all(a, b) as (RadioMessage & { to: number })[]) for (const uid of [m.to, m.from]) of(uid).text.push(m);
  for (const v of db().prepare("SELECT h.user_id uid, v.island, v.lounge, v.from_id 'from', v.at FROM voice_messages v JOIN voice_heard h ON h.voice_id = v.id WHERE v.at >= ? AND v.at < ?").all(a, b) as (From & { from: number; at: number })[]) of(v.uid, v.island, v.lounge).voice.push(v);
  for (const { uid, place, lounge, text, voice } of heard.values()) {
    const me = userById(uid);
    if (!me || me.is_demo || (place && !lounge && !keptIsland(place))) continue;
    text.sort((x, y) => x.at - y.at);
    const ids = [...new Set([uid, ...text.map((m) => m.from)])];
    const courses = (db().prepare(`SELECT DISTINCT name FROM courses WHERE user_id IN (${ids.map(() => "?").join()})`).all(...ids) as { name: string }[]).map((c) => c.name);
    const recap = recapOf(text, voice, courses, ids.map((id) => userById(id)?.name ?? ""));
    db().prepare(`INSERT OR REPLACE INTO ${lounge ? "lounge_recaps" : "diary"} (user_id, place, day, radio) VALUES (?, ?, ?, ?)`).run(uid, place, dayKey(day), JSON.stringify(recap));
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __airportDiary: ReturnType<typeof setInterval> | undefined;
}
/** Looks every minute, also when nobody uses the app (started by instrumentation.ts). After a stop, the missed days are written. */
export function startDiary() {
  const look = () => {
    try {
      closeDays();
    } catch (e) {
      console.error("The logbook could not be written:", e);
    }
  };
  clearInterval(globalThis.__airportDiary);
  globalThis.__airportDiary = setInterval(look, 60_000);
  globalThis.__airportDiary.unref?.();
  look();
}

/* ---------- Reading ---------- */

export type Pilot = { username: string; name: string; me: boolean; /** Which colour (lib/people-colors.ts). */ color: number; ms: number; longest: number; sessions: number; /** Studied the most that day: wears the crown. */ best: boolean };
export type Winner = { title: string; who: string; value: string } | null;
export type DiaryPage = { day: string; pilots: Pilot[]; winners: Winner[]; /** Null: nothing was said. */ radio: string[] | null; /** The question of the day. */ quote: { text: string; after: string } | null; /** The days next to it that have a page. */ older: string | null; newer: string | null };

type Hours = { ms: number; longest: number; sessions: number };
/** Finished sessions by the day they began, as everywhere in the app. `place`: only those studied on that island. */
function hoursOf(ids: number[], from: Date, to: Date, place: number) {
  const out = new Map<string, Hours>();
  const rows = db().prepare(`SELECT user_id uid, start_at, end_at, paused_ms, paused_at FROM sessions WHERE user_id IN (${ids.map(() => "?").join()}) AND end_at IS NOT NULL AND needs_details = 0 AND start_at >= ? AND start_at < ?${place ? " AND island = ?" : ""}`).all(...ids, from.toISOString(), to.toISOString(), ...(place ? [place] : [])) as (Pick<SessionRow, "start_at" | "end_at" | "paused_ms" | "paused_at"> & { uid: number })[];
  for (const r of rows) {
    const ms = durationMs(r);
    if (ms < 30_000) continue;
    const key = `${dayKey(new Date(r.start_at))}|${r.uid}`;
    const h = out.get(key) ?? { ms: 0, longest: 0, sessions: 0 };
    out.set(key, { ms: h.ms + ms, longest: Math.max(h.longest, ms), sessions: h.sessions + 1 });
  }
  return out;
}

const and = (l: string[]) => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const hour = (h: number) => `${h}:00`;

/** Who is in the logbook of this place, me first. */
function peopleOf(uid: number, place: number) {
  const me = userById(uid)!;
  if (!place) return [me, ...friendsOf(uid)];
  if (!keptIsland(place) || !maySee(uid, place)) throw new HttpError("This island has no logbook.", 404);
  return [me, ...guestsOf(place).flatMap((g) => (g.been && g.id !== uid ? (userById(g.id) ?? []) : []))];
}
function daysOf(uid: number, place: number, ids: number[]) {
  const today = startOfDay(new Date());
  const from = addDays(today, -DAYS);
  const all = hoursOf(ids, from, today, place);
  const spoken = new Map((db().prepare("SELECT day, radio FROM diary WHERE user_id = ? AND place = ? AND day >= ?").all(uid, place, dayKey(from)) as { day: string; radio: string }[]).map((r) => [r.day, JSON.parse(r.radio) as RadioRecap]));
  return { all, spoken, days: [...new Set([...spoken.keys(), ...[...all.keys()].map((k) => k.split("|")[0])])].sort() };
}
/** What I call each person: "You", a first name, or the whole name when two friends share the first one. */
function namer(uid: number, people: { id: number; name: string }[]) {
  const first = people.map((p) => p.name.split(" ")[0]);
  return (id: number) => {
    if (id === uid) return "You";
    const i = people.findIndex((p) => p.id === id);
    if (i < 0) return userById(id)?.name.split(" ")[0] ?? "Somebody";
    return first.filter((n) => n === first[i]).length > 1 ? people[i].name : first[i];
  };
}

/** The newest page of the logbook of `place` (0: the friends' zone), or the one of `day`. Null: there is none yet. */
export function diaryPage(uid: number, place: number, day?: string): DiaryPage | null {
  closeDays();
  const people = peopleOf(uid, place);
  const { all, spoken, days } = daysOf(uid, place, people.map((p) => p.id));
  const at = day ? days.indexOf(day) : days.length - 1;
  if (at < 0) return null;
  const key = days[at];
  const short = namer(uid, people);
  // Shown in whole minutes, so equal minutes share the first place.
  const minutes = (ms: number) => Math.round(ms / 60_000);
  const top = Math.max(1, ...people.map((p) => minutes(all.get(`${key}|${p.id}`)?.ms ?? 0)));
  const pilots = people
    .map((p, i) => ({ username: p.username, name: short(p.id), me: p.id === uid, color: i, ...(all.get(`${key}|${p.id}`) ?? { ms: 0, longest: 0, sessions: 0 }) }))
    .map((p): Pilot => ({ ...p, best: minutes(p.ms) === top }))
    .filter((p) => p.ms > 0 || p.me)
    .sort((a, b) => b.ms - a.ms || Number(b.me) - Number(a.me));

  const radio = spoken.get(key);
  const said = Object.entries(radio?.said ?? {}).map(([id, n]) => ({ name: short(Number(id)), n: n.text + n.voice }));
  const best = (title: string, list: { name: string; n: number }[], show: (n: number) => string): Winner => {
    const top = Math.max(0, ...list.map((l) => l.n));
    return top > 0 ? { title, who: and(list.filter((l) => l.n === top).map((l) => l.name)), value: show(top) } : null;
  };
  const time = (m: number) => fmtDuration(m * 60_000);
  return {
    day: key,
    pilots,
    winners: [
      best("Most studied", pilots.map((p) => ({ name: p.name, n: minutes(p.ms) })), time),
      best("Longest session", pilots.map((p) => ({ name: p.name, n: minutes(p.longest) })), time),
      best("Most messages", said, String),
    ],
    radio: radio ? tell(radio, short) : null,
    quote: radio?.question ? { text: radio.question.text, after: `${short(radio.question.by)} asked${radio.question.answered === null ? "" : `, and ${short(radio.question.answered) === "You" ? "you" : short(radio.question.answered)} answered`}.` } : null,
    older: days[at - 1] ?? null,
    newer: days[at + 1] ?? null,
  };
}

function tell(r: RadioRecap, short: (id: number) => string): string[] {
  const all = Object.values(r.said);
  const [text, voice] = [all.reduce((a, s) => a + s.text, 0), all.reduce((a, s) => a + s.voice, 0)];
  const n = text + voice;
  const parts = [text ? many(text, "message") : "", voice ? many(voice, "voice message") : ""].filter(Boolean);
  const when = !r.hours ? "" : r.hours.all ? `, between ${hour(r.hours.from)} and ${hour(r.hours.to)}` : `, most of them between ${hour(r.hours.from)} and ${hour(r.hours.to)}`;
  const out = [`${and(parts)}${n > 1 ? when : ""}.`];
  const speakers = Object.keys(r.said).map(Number);
  const alone = speakers.length === 1;
  const withYou = speakers.some((id) => short(id) === "You");
  if (r.subjects.length) out.push(`${alone ? `${short(speakers[0])} talked` : withYou ? "You talked" : "They talked"} about ${and(r.subjects)}.`);
  const mood = [r.laughs ? many(r.laughs, "laugh") : "", r.cheers ? many(r.cheers, "word of courage", "words of courage") : ""].filter(Boolean);
  if (mood.length) out.push(`Also heard: ${and(mood)}.`);
  return out;
}

/** Is there a page of this logbook that I have not opened? For the dot on the book. */
export function unreadPage(uid: number, place: number): boolean {
  closeDays();
  const seen = place ? ((db().prepare("SELECT seen FROM island_guests WHERE island_id = ? AND user_id = ?").get(place, uid) as { seen: string } | undefined)?.seen ?? "") : getSettings(uid).diarySeen;
  return (daysOf(uid, place, peopleOf(uid, place).map((p) => p.id)).days.pop() ?? "") > seen;
}
export function readDiary(uid: number, place: number, day: unknown) {
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day)) throw new HttpError("This day can't be read.");
  if (place) db().prepare("UPDATE island_guests SET seen = MAX(seen, ?) WHERE island_id = ? AND user_id = ?").run(day, place, uid);
  else if (day > getSettings(uid).diarySeen) saveSettings(uid, { diarySeen: day });
}

/** What the lounge radio of this place tells about the last day I was there, today not included. */
export function loungeRecap(uid: number, place: number): { day: string; text: string } | null {
  closeDays();
  const r = db().prepare("SELECT day, radio FROM lounge_recaps WHERE user_id = ? AND place = ?").get(uid, place) as { day: string; radio: string } | undefined;
  return r ? { day: r.day, text: tell(JSON.parse(r.radio), namer(uid, [userById(uid)!, ...friendsOf(uid)])).join(" ") } : null;
}
