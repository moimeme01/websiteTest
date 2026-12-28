import { currentSession, discardCurrent, durationMs, jobOf, pauseTimer, pingTimer, resumeTimer, setJob, startTimer, stopTimer } from "@/lib/data";
import { fail, ok, withUser } from "@/lib/api";
import { AWAY_ASK_MS } from "@/config/accounts";

export const dynamic = "force-dynamic";

function state(uid: number) {
  const s = currentSession(uid);
  if (!s) return { state: "idle" as const };
  const running = !s.needs_details && !s.paused_at;
  const away = running && s.ping_at ? Date.now() - Date.parse(s.ping_at) : 0;
  return {
    state: s.needs_details ? ("stopped" as const) : s.paused_at ? ("paused" as const) : ("running" as const),
    id: s.id,
    start_at: s.start_at,
    end_at: s.end_at,
    elapsed_ms: durationMs(s),
    job: jobOf(s),
    /** Set when the timer ran with no page open: the app asks if that time counts. */
    away_ms: away > AWAY_ASK_MS ? away : 0,
  };
}

export async function GET(req: Request) {
  return withUser(req, ({ id: uid }) => ok(state(uid)));
}

/**
 * `ago_ms`: how long ago the button was pressed. The page sends it for actions
 * made without connection, so the session gets the right times afterwards.
 * `job`: the course and activity, with "start" (optional) and "job" (to change them).
 */
export async function POST(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const { action, ago_ms, job } = await req.json();
    const ago = Math.min(30 * 24 * 3_600_000, Math.max(0, Number(ago_ms) || 0));
    const at = Date.now() - ago;
    if (action === "start") startTimer(uid, at, job);
    else if (action === "job") setJob(uid, job);
    else if (action === "pause") pauseTimer(uid, at);
    else if (action === "resume") resumeTimer(uid, at);
    else if (action === "stop") stopTimer(uid, at);
    else if (action === "discard") discardCurrent(uid);
    else if (action === "ping") pingTimer(uid);
    else return fail("Unknown action");
    return ok(state(uid));
  });
}
