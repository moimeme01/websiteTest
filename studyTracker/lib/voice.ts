/**
 * Voice messages of the friends' zone (server side).
 *
 * The sound never leaves this server: it arrives already filtered from the
 * browser of the sender, is kept as a file in data/voice/, and is only given to
 * the people who were at the zone when it was sent. A message of the lounge is
 * only for the people in the lounge, and only during that break. After one day the file and
 * its line in the database are erased.
 */
import fs from "node:fs";
import path from "node:path";
import { DB_PATH, db, visibleUser } from "./db";
import { HttpError, type User } from "./auth";
import { getSettings } from "./data";
import { islandOf, listeners, loungeSince, zoneGroup } from "./friends-zone";
import { VOICE_KEEP_MS, VOICE_MAX_S, VOICE_RATE } from "@/config/voice";

export type VoiceMessage = { id: number; username: string; name: string; mine: boolean; /** From the gates of the friends' zone: it never plays by itself, it waits in the radio. */ quiet: boolean; /** Their gate at that time: it gives the colour. */ gate: number; /** Length of the message. */ ms: number; /** Loudness from start to end, each 0–9. */ peaks: string; at: number };

const DIR = path.join(path.dirname(DB_PATH), "voice");
const fileOf = (id: number) => path.join(DIR, `${id}.wav`);
const PEAKS = 44;
const HEAD = 44;

/** What I may play where I am now: the messages of the lounge from this break, or those of the gates (SQL on `voice_messages v`). */
function here(uid: number) {
  const since = loungeSince(uid);
  // Each island has its own radio.
  return `v.island IS ${islandOf(uid) ?? "NULL"} AND ${since === null ? "v.lounge = 0" : `v.lounge = 1 AND v.at >= ${Math.round(since)}`}`;
}

/** Everything I may still play: what was sent while I was there, less than a day ago. */
export function voicesFor(uid: number): VoiceMessage[] {
  return (
    db()
      .prepare(`SELECT v.id, v.from_id, v.gate, v.ms, v.peaks, v.at, v.lounge = 0 AND v.island IS NULL quiet, u.username, u.name FROM voice_messages v JOIN voice_heard h ON h.voice_id = v.id AND h.user_id = ? JOIN users u ON u.id = v.from_id WHERE v.at > ? AND ${here(uid)} AND ${visibleUser()} ORDER BY v.id DESC LIMIT 60`)
      .all(uid, Date.now() - VOICE_KEEP_MS) as { id: number; from_id: number; gate: number; ms: number; peaks: string; at: number; quiet: number; username: string; name: string }[]
  )
    .reverse()
    .map(({ from_id, ...v }) => ({ ...v, quiet: !!v.quiet, mine: from_id === uid }));
}

/** The samples of a recording, or an error when it is not exactly what our own page makes: a mono WAV of 16 bits. */
function samplesOf(wav: Buffer) {
  const bad = () => new HttpError("This recording can't be read.");
  if (wav.length < HEAD || wav.toString("latin1", 0, 4) !== "RIFF" || wav.toString("latin1", 8, 16) !== "WAVEfmt " || wav.toString("latin1", 36, 40) !== "data") throw bad();
  if (wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== VOICE_RATE || wav.readUInt16LE(34) !== 16) throw bad();
  const size = wav.readUInt32LE(40);
  if (size % 2 || size !== wav.length - HEAD) throw bad();
  const sec = size / 2 / VOICE_RATE;
  if (sec < 0.3) throw new HttpError("That was too short. Hold the button while you talk.");
  if (sec > VOICE_MAX_S + 1) throw new HttpError(`A voice message lasts at most ${VOICE_MAX_S} seconds.`);
  return { ms: Math.round(sec * 1000), data: wav.subarray(HEAD) };
}

function peaksOf(data: Buffer) {
  const n = data.length / 2;
  const tops = Array.from({ length: PEAKS }, (_, i) => {
    let sum = 0;
    const [a, b] = [Math.floor((i * n) / PEAKS), Math.floor(((i + 1) * n) / PEAKS)];
    for (let j = a; j < b; j++) sum += data.readInt16LE(j * 2) ** 2;
    return Math.sqrt(sum / Math.max(1, b - a));
  });
  const max = Math.max(1, ...tops);
  return tops.map((t) => Math.min(9, Math.round((t / max) * 9))).join("");
}

export const MAX_BYTES = HEAD + (VOICE_MAX_S + 1) * VOICE_RATE * 2;

export function sendVoice(me: User, wav: Buffer) {
  if (!getSettings(me.id).voiceSend) throw new HttpError("Turn on sending voice messages in Settings first.", 403);
  const { ms, data } = samplesOf(wav);
  const now = Date.now();
  const { rows, gate } = zoneGroup(me.id);
  if (!rows.some((r) => r.user_id === me.id && r.arrived)) throw new HttpError("Your plane is not at the friends' zone.", 409);
  const lounge = loungeSince(me.id, rows) !== null;
  if ((db().prepare("SELECT COUNT(*) n FROM voice_messages WHERE from_id = ? AND at > ?").get(me.id, now - 60_000) as { n: number }).n >= 10) throw new HttpError("Slow down a little.", 429);
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  // The line is only kept when the file is written.
  db()
    .transaction(() => {
      const id = Number(db().prepare("INSERT INTO voice_messages (from_id, gate, ms, peaks, at, lounge, island) VALUES (?, ?, ?, ?, ?, ?, ?)").run(me.id, gate.get(me.id)!, ms, peaksOf(data), now, lounge ? 1 : 0, islandOf(me.id)).lastInsertRowid);
      for (const r of listeners(rows, lounge)) db().prepare("INSERT INTO voice_heard (voice_id, user_id) VALUES (?, ?)").run(id, r.user_id);
      fs.writeFileSync(fileOf(id), wav, { mode: 0o600 });
    })
    .immediate();
}

/** The sound of a message, only for the people who were there. */
export function voiceSound(uid: number, id: number): Buffer {
  const row = db().prepare(`SELECT 1 FROM voice_messages v JOIN voice_heard h ON h.voice_id = v.id WHERE v.id = ? AND h.user_id = ? AND v.at > ? AND ${here(uid)}`).get(id, uid, Date.now() - VOICE_KEEP_MS);
  try {
    if (row) return fs.readFileSync(fileOf(id));
  } catch {
    /* erased in between */
  }
  throw new HttpError("This voice message was erased.", 404);
}

/** Erase what is older than a day, and every file that no longer has a line (a deleted account). */
export function eraseOldVoices(now = Date.now()) {
  db().prepare("DELETE FROM voice_messages WHERE at <= ?").run(now - VOICE_KEEP_MS);
  if (!fs.existsSync(DIR)) return;
  const kept = new Set((db().prepare("SELECT id FROM voice_messages").all() as { id: number }[]).map((r) => `${r.id}.wav`));
  for (const f of fs.readdirSync(DIR)) if (/^\d+\.wav$/.test(f) && !kept.has(f)) fs.rmSync(path.join(DIR, f), { force: true });
}

declare global {
  // eslint-disable-next-line no-var
  var __airportVoiceCleaner: ReturnType<typeof setInterval> | undefined;
}
/** Looks every minute, also when nobody uses the app (started by instrumentation.ts). */
export function startVoiceCleaner() {
  const look = () => {
    try {
      eraseOldVoices();
    } catch (e) {
      console.error("Voice messages could not be erased:", e);
    }
  };
  clearInterval(globalThis.__airportVoiceCleaner);
  globalThis.__airportVoiceCleaner = setInterval(look, 60_000);
  globalThis.__airportVoiceCleaner.unref?.();
  look();
}
