import { addDemoFriends, hideDemoFriends, sendDemoVisitor } from "@/lib/demo";
import { sendDemoGroup } from "@/lib/friends-zone";
import { fail, ok, withAdmin } from "@/lib/api";

/** Example friends: add, hide (nothing is erased), show again, or send some to my gate or to the friends' zone. */
export async function POST(req: Request) {
  return withAdmin(req, async (admin) => {
    const { action } = await req.json();
    if (action === "add") addDemoFriends(admin.id);
    else if (action === "hide" || action === "show") hideDemoFriends(action === "hide");
    else if (action === "visit") {
      const name = sendDemoVisitor(admin.id);
      return name ? ok({ name }) : fail("All example friends are studying, or they are hidden. Try again later.");
    } else if (action === "zone") {
      const names = sendDemoGroup(admin.id);
      return names.length ? ok({ names }) : fail("There are no example friends to send. Show them again first.");
    } else return fail("Unknown action");
    return ok();
  });
}
