import { chatWith, friendOrThrow, leaveGate, parkAt, say, statusOf } from "@/lib/social";
import { refreshDemo } from "@/lib/demo";
import { ok, withUser, type NameParams } from "@/lib/api";

/**
 * The gate two friends share. The page calls it every few seconds:
 *  - `parked: true`: I am the visitor, keep my plane at their gate.
 *  - `leave: true`: my plane goes home.
 *  - `text`: say something. `after`: only messages newer than this time.
 */
export async function POST(req: Request, { params }: NameParams) {
  return withUser(req, async (user) => {
    const b = await req.json();
    if (b.leave) {
      leaveGate(user.id);
      return ok();
    }
    const friend = friendOrThrow(user.id, (await params).username);
    if (friend.is_demo) refreshDemo();
    if (b.parked) parkAt(user, friend);
    if (b.text !== undefined) say(user, friend, b.text);
    return ok({ ...chatWith(user, friend, Number(b.after) || 0), status: statusOf(friend) });
  });
}
