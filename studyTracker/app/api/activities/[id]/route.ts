import { deleteActivity, updateActivity } from "@/lib/data";
import { fail, withUser, ok, type IdParams } from "@/lib/api";

export async function PATCH(req: Request, { params }: IdParams) {
  return withUser(req, async ({ id: uid }) => {
    const { name } = await req.json();
    if (!name?.trim()) return fail("Name is required");
    updateActivity(uid, Number((await params).id), name);
    return ok();
  });
}

export async function DELETE(req: Request, { params }: IdParams) {
  return withUser(req, async ({ id: uid }) => {
    deleteActivity(uid, Number((await params).id));
    return ok();
  });
}
