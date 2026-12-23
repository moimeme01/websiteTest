import { deleteCourse, updateCourse } from "@/lib/data";
import { ok, withUser, type IdParams } from "@/lib/api";

export async function PATCH(req: Request, { params }: IdParams) {
  return withUser(req, async ({ id: uid }) => {
    updateCourse(uid, Number((await params).id), await req.json());
    return ok();
  });
}

export async function DELETE(req: Request, { params }: IdParams) {
  return withUser(req, async ({ id: uid }) => {
    deleteCourse(uid, Number((await params).id));
    return ok();
  });
}
