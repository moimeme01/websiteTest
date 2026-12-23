import { deleteSessions, getSession, updateSession } from "@/lib/data";
import { fail, withUser, ok, type IdParams } from "@/lib/api";

export async function PATCH(req: Request, { params }: IdParams) {
  return withUser(req, async ({ id: uid }) => {
    const id = Number((await params).id);
    const b = await req.json();
    const cur = getSession(uid, id);
    if (!cur) return fail("Session not found", 404);
    const start = b.start_at ?? cur.start_at;
    const end = b.end_at ?? cur.end_at;
    if (end && Date.parse(end) <= Date.parse(start)) return fail("End must be after start");
    // If the times were edited by hand, the pause no longer applies.
    const timesEdited = (b.start_at && b.start_at !== cur.start_at) || (b.end_at && b.end_at !== cur.end_at);
    updateSession(uid, id, {
      course_id: b.course_id === undefined ? cur.course_id : b.course_id,
      activity_id: b.activity_id === undefined ? cur.activity_id : b.activity_id,
      notes: b.notes ?? cur.notes,
      start_at: start,
      end_at: end ?? undefined,
      needs_details: b.save ? 0 : cur.needs_details,
      paused_ms: timesEdited ? 0 : cur.paused_ms,
    });
    return ok();
  });
}

export async function DELETE(req: Request, { params }: IdParams) {
  return withUser(req, async ({ id: uid }) => {
    deleteSessions(uid, [Number((await params).id)]);
    return ok();
  });
}
