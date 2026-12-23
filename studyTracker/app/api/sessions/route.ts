import { createSession, deleteSessions } from "@/lib/data";
import { fail, withUser, ok } from "@/lib/api";

export async function POST(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const b = await req.json();
    if (!b.start_at || !b.end_at) return fail("Start and end are required");
    if (Date.parse(b.end_at) <= Date.parse(b.start_at)) return fail("End must be after start");
    const id = createSession(uid, { course_id: b.course_id ?? null, activity_id: b.activity_id ?? null, notes: b.notes ?? "", start_at: b.start_at, end_at: b.end_at });
    return ok({ id });
  });
}

export async function DELETE(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const { ids } = await req.json();
    if (!Array.isArray(ids)) return fail("ids must be a list");
    deleteSessions(uid, ids.map(Number));
    return ok();
  });
}
