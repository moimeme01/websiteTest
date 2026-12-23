import { createActivity } from "@/lib/data";
import { fail, withUser, ok } from "@/lib/api";

export async function POST(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const { name } = await req.json();
    if (!name?.trim()) return fail("Name is required");
    return ok({ id: createActivity(uid, name) });
  });
}
