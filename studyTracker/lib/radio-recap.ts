/**
 * THE RECAP OF THE RADIO
 * ----------------------
 * Reads the messages of one day and keeps what the logbook tells about them: how
 * many, at which hours, about what, and one question. It is a small program that
 * counts words with the lists of config/radio-words.ts. It is not an AI model, it
 * runs on this server and it sends nothing anywhere. Voice messages are counted;
 * nobody listens to them.
 *
 * Pure code: messages in, recap out.
 */
import { CHEERS, EMPTY, LAUGHS, NUMBERED, SUBJECTS } from "@/config/radio-words";

export type RadioMessage = { from: number; text: string; at: number };
export type RadioRecap = {
  /** Messages of each person, by user id: written and spoken. */
  said: Record<string, { text: number; voice: number }>;
  /** Most of the talking was from this hour to that one. `all`: everything was. */
  hours: { from: number; to: number; all: boolean } | null;
  subjects: string[];
  question: { by: number; text: string; answered: number | null } | null;
  laughs: number;
  cheers: number;
};

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’`]/g, "'");
const list = (t: string) => t.trim().split(/\s+/);
const index = (groups: Record<string, string>) => new Map(Object.entries(groups).flatMap(([name, words]) => list(words).map((w) => [w, name] as const)));
const subjects = index(SUBJECTS);
const numbered = index(NUMBERED);
const cheers = new Set(list(CHEERS));
const empty = new Set([...list(EMPTY), ...cheers]);
const ANSWER_MS = 15 * 60_000;
const MAX_SUBJECTS = 4;

/** `courses`: names of the courses these people study, `names`: their first names (never a subject). */
export function recapOf(messages: RadioMessage[], voices: { from: number; at: number }[], courses: string[], names: string[]): RadioRecap {
  const said: RadioRecap["said"] = {};
  const count = (id: number, kind: "text" | "voice") => ((said[id] ??= { text: 0, voice: 0 })[kind] += 1);
  messages.forEach((m) => count(m.from, "text"));
  voices.forEach((v) => count(v.from, "voice"));

  return {
    said,
    hours: busyHours([...messages, ...voices].map((m) => m.at)),
    subjects: subjectsOf(messages, courses, names),
    question: questionOf(messages),
    laughs: messages.filter((m) => LAUGHS.test(m.text)).length,
    cheers: messages.filter((m) => (plain(m.text).match(/[a-z]+/g) ?? []).some((w) => cheers.has(w))).length,
  };
}

/** The two hours with the most messages, when that is more than half of them. */
function busyHours(times: number[]): RadioRecap["hours"] {
  if (!times.length) return null;
  const per = Array<number>(25).fill(0);
  for (const t of times) per[new Date(t).getHours()]++;
  const first = per.findIndex(Boolean);
  const last = per.findLastIndex(Boolean);
  if (last - first < 2) return { from: first, to: last + 1, all: true };
  let best = first;
  for (let h = first; h < last; h++) if (per[h] + per[h + 1] > per[best] + per[best + 1]) best = h;
  if ((per[best] + per[best + 1]) * 2 <= times.length) return { from: first, to: last + 1, all: true };
  return { from: best, to: best + 2, all: false };
}

/** What they talked about, the most talked about first. */
function subjectsOf(messages: RadioMessage[], courses: string[], names: string[]) {
  const people = new Set(names.map((n) => plain(n).split(/[^a-z]/)[0]));
  /** Words that name a course: "thermo" is enough for Thermodynamics. */
  const course = new Map<string, string>();
  for (const c of courses) for (const w of plain(c).match(/[a-z]{4,}/g) ?? []) if (!empty.has(w) && !course.has(w)) course.set(w, c);
  const courseOf = (w: string) => {
    if (w.length < 4) return null;
    if (course.has(w)) return course.get(w)!;
    if (w.length >= 5) for (const [k, name] of course) if (k.startsWith(w)) return name;
    return null;
  };
  type Hit = { name: string; points: number; messages: number; people: Set<number>; sure: boolean; at: number };
  const hits = new Map<string, Hit>();
  messages.forEach((m, at) => {
    const found = new Map<string, { points: number; sure: boolean }>();
    const written = m.text.normalize("NFC").replace(/https?:\S+/g, " ").match(/\p{L}+|\d+\p{L}?(?!\p{L})/gu) ?? [];
    const words = written.map(plain);
    words.forEach((w, i) => {
      const next = words[i + 1];
      const kind = numbered.get(w);
      if (kind && next && /^\d/.test(next)) return void found.set(`${kind} ${next}`, { points: 2.5, sure: true });
      if (people.has(w) || /^\d/.test(w)) return;
      const c = courseOf(w);
      if (c) return void found.set(c, { points: 2, sure: true });
      const s = subjects.get(w);
      if (s) return void found.set(s, { points: 1.6, sure: true });
      if (w.length < 4 || empty.has(w)) return;
      found.set(written[i].toLowerCase(), { points: 1, sure: false });
    });
    for (const [name, f] of found) {
      const h = hits.get(name) ?? { name, points: 0, messages: 0, people: new Set<number>(), sure: f.sure, at };
      h.points += f.points;
      h.messages++;
      h.people.add(m.from);
      hits.set(name, h);
    }
  });
  // An unknown word counts when it comes back, best from more than one person.
  const good = [...hits.values()].filter((h) => h.sure || h.messages >= 3 || (h.messages >= 2 && h.people.size >= 2));
  const score = (h: Hit) => h.points + h.people.size - 1;
  return good.sort((a, b) => score(b) - score(a) || a.at - b.at).slice(0, MAX_SUBJECTS).map((h) => h.name);
}

/** The question that started the most talking. */
function questionOf(messages: RadioMessage[]): RadioRecap["question"] {
  let best: { q: RadioMessage; answered: number | null; points: number } | null = null;
  messages.forEach((q, i) => {
    const text = q.text.trim();
    if (!/\?\s*[^\p{L}\p{N}]*$/u.test(text) || text.length < 8 || text.length > 90 || text.split(/\s+/).length < 2) return;
    const after = messages.slice(i + 1).filter((m) => m.from !== q.from && m.at - q.at < ANSWER_MS);
    const points = Math.min(4, after.length) * 2 + Math.min(3, text.split(/\s+/).length / 3);
    if (!best || points > best.points) best = { q, answered: after[0]?.from ?? null, points };
  });
  const b = best as { q: RadioMessage; answered: number | null } | null;
  return b && { by: b.q.from, text: b.q.text.trim(), answered: b.answered };
}
