import { addDemoFriends, removeDemoFriends, sendDemoVisitor } from "@/lib/demo";
import { fail, ok, withAdmin } from "@/lib/api";

/** Example friends: add, remove, or send one to my gate. */
export async function POST(req: Request) {
  return withAdmin(req, async (admin) => {
    const { action } = await req.json();
    if (action === "add") addDemoFriends(admin.id);
    else if (action === "remove") removeDemoFriends();
    else if (action === "visit") {
      const name = sendDemoVisitor(admin.id);
      return name ? ok({ name }) : fail("All example friends are studying, or you removed them. Try again later.");
    } else return fail("Unknown action");
    return ok();
  });
}
