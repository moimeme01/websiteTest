import { db } from "@/lib/db";
import { getSettings, saveSettings, type Settings } from "@/lib/data";
import { HttpError } from "@/lib/auth";
import { ok, withUser } from "@/lib/api";
import { cleanPaint, withPaint } from "@/lib/paint";
import { dayKey, weekStart } from "@/lib/time";
import { keepPastPeriods } from "@/lib/war";

const KEYS: (keyof Settings)[] = ["name", "dailyGoalMin", "weeklyGoalH", "schoolYears", "planeThresholds", "blocus", "blocusPast", "holidays", "seenVersion", "tourSeen", "recapWeek", "diarySeen", "shareStudying", "shareCourse", "notifyFriends", "bellSeen", "voiceSend", "voiceHear", "widget", "journey", "departure", "milestoneMin"];

export async function GET(req: Request) {
  return withUser(req, ({ id: uid }) => ok(getSettings(uid)));
}

export async function PUT(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const b = await req.json();
    const patch: Partial<Settings> = {};
    for (const k of KEYS) if (k in b) (patch as Record<string, unknown>)[k] = b[k];
    if (patch.blocus) {
      const cur = getSettings(uid);
      patch.blocusPast = keepPastPeriods(cur.blocus, patch.blocus, patch.blocusPast ?? cur.blocusPast, dayKey(new Date()));
    }
    // The paint counts from this week on: older planes keep theirs.
    if ("paint" in b) {
      const paint = cleanPaint(b.paint);
      if (b.paint && !paint) throw new HttpError("This paint could not be read. Check that your airline has a name.");
      patch.paints = withPaint(getSettings(uid).paints, dayKey(weekStart(new Date())), paint);
    }
    if (typeof patch.name === "string" && patch.name.trim()) db().prepare("UPDATE users SET name = ? WHERE id = ?").run(patch.name.trim().slice(0, 40), uid);
    saveSettings(uid, patch);
    return ok(getSettings(uid));
  });
}
