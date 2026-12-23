import { importAll } from "@/lib/data";
import { fail, withUser, ok } from "@/lib/api";

export async function POST(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    try {
      importAll(uid, await req.json());
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not read this file");
    }
    return ok();
  });
}
