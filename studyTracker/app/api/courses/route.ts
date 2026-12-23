import { createCourse } from "@/lib/data";
import { fail, withUser, ok } from "@/lib/api";

export async function POST(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const { name, color } = await req.json();
    if (!name?.trim()) return fail("Name is required");
    return ok({ id: createCourse(uid, name, color || "#8fa9bf") });
  });
}
