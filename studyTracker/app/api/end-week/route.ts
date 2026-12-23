import { getSettings, saveSettings } from "@/lib/data";
import { ok, withUser } from "@/lib/api";
import { dayKey, weekStart } from "@/lib/time";

export async function POST(req: Request) {
  return withUser(req, ({ id: uid }) => {
    const s = getSettings(uid);
    const key = dayKey(weekStart(new Date()));
    saveSettings(uid, { earlyEnds: { ...s.earlyEnds, [key]: new Date().toISOString() } });
    return ok();
  });
}
