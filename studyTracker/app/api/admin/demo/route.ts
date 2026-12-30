import { addDemoFriends, removeDemoFriends, sendDemoVisitor } from "@/lib/demo";
import { sendDemoGroup } from "@/lib/friends-zone";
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
    } else if (action === "zone") {
      const names = sendDemoGroup(admin.id);
      return names.length ? ok({ names }) : fail("There are no example friends. Bring them back first.");
    } else return fail("Unknown action");
    return ok();
  });
}
