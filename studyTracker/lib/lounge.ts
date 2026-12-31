/**
 * The lounge of the friends' zone (server side): a break with an end. My plane
 * waits at its gate meanwhile. When the time is over the alert goes out, and
 * whoever does not answer flies home a few minutes later.
 */
import { db } from "./db";
import { HttpError, type User } from "./auth";
import { BREAK_GRACE_MS, BREAK_MAX_MIN } from "@/config/lounge";
import { inZone } from "./friends-zone";
import { push } from "./push";

/** Go to the lounge for some minutes. */
export function startBreak(me: User, minutes: unknown) {
  const min = Math.round(Number(minutes));
  if (!(min >= 1 && min <= BREAK_MAX_MIN)) throw new HttpError(`A break takes 1 to ${BREAK_MAX_MIN} minutes.`);
  if (db().prepare("SELECT 1 FROM sessions WHERE user_id = ? AND end_at IS NULL").get(me.id)) throw new HttpError("Your session is still running. Stop it first.", 409);
  const now = Date.now();
  if (!inZone(me.id) || !db().prepare("UPDATE zone SET break_from = ?, break_until = ?, break_told = 0, stopped_at = NULL, asked_at = NULL WHERE user_id = ? AND arrived = 1 AND owner IS NULL").run(now, now + min * 60_000, me.id).changes) throw new HttpError("Your plane is not at the friends' zone any more.", 409);
}

/** Some minutes more, also after the end. */
export function longerBreak(me: User, minutes: unknown) {
  const min = Math.round(Number(minutes));
  if (!(min >= 1 && min <= 60)) throw new HttpError("This time can't be read.");
  const now = Date.now();
  if (!inZone(me.id)) throw new HttpError("Your plane is not at the friends' zone any more.", 409);
  db()
    .prepare("UPDATE zone SET break_until = MIN(MAX(break_until, @now) + @add, @now + @most), break_told = 0 WHERE user_id = @id AND break_until IS NOT NULL")
    .run({ now, add: min * 60_000, most: BREAK_MAX_MIN * 60_000, id: me.id });
}

/** Every few seconds: tell the people whose break is over. */
async function tellBreaks() {
  const now = Date.now();
  const rows = db().prepare("SELECT user_id id, break_until until FROM zone WHERE break_until <= ? AND break_until > ? AND break_told = 0 AND owner IS NULL").all(now, now - BREAK_GRACE_MS) as { id: number; until: number }[];
  for (const r of rows) {
    // Marked first: one alert, even when the push service is slow.
    if (!db().prepare("UPDATE zone SET break_told = 1 WHERE user_id = ? AND break_until = ? AND break_told = 0").run(r.id, r.until).changes) continue;
    if (db().prepare("SELECT 1 FROM sessions WHERE user_id = ? AND end_at IS NULL").get(r.id)) continue;
    await push(r.id, { title: "Your break is over", body: "Your plane is ready for departure.", url: "/zone", tag: "break" }, Math.round(BREAK_GRACE_MS / 1000));
  }
}

export function startBreakAlerts() {
  const g = globalThis as { __breakAlerts?: NodeJS.Timeout };
  clearInterval(g.__breakAlerts);
  let busy = false;
  g.__breakAlerts = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await tellBreaks();
    } catch (e) {
      console.error("Break alerts:", (e as Error).message);
    }
    busy = false;
  }, 3000);
  g.__breakAlerts.unref();
}
