import { wipeAll } from "@/lib/data";
import { fail, withUser, ok } from "@/lib/api";

export async function POST(req: Request) {
  return withUser(req, async ({ id: uid }) => {
    const { confirm } = await req.json();
    if (confirm !== "DELETE") return fail('Type DELETE to confirm');
    wipeAll(uid);
    return ok();
  });
}
