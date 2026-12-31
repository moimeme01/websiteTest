import { fail, handle, ok, withUser } from "@/lib/api";
import { currentSession, durationMs, getSettings, journeyOf } from "@/lib/data";
import { userOfKey, widgetKey } from "@/lib/widget-key";

export const dynamic = "force-dynamic";

/** The key of my timer page in Safari. */
export async function GET(req: Request) {
  return withUser(req, async () => ok({ key: await widgetKey() }));
}

/** `key`: the time on the timer of its owner. No login needed, and nothing else is given. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const uid = userOfKey((await req.json()).key);
    if (!uid) return fail("This link has ended. Open it again from the Airport app.", 403);
    const s = currentSession(uid);
    if (!s || s.needs_details) return ok({ on: false });
    return ok({ on: true, id: s.id, paused: !!s.paused_at, ms: durationMs(s), journey: journeyOf(getSettings(uid)) });
  });
}
