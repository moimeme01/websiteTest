import { chatWith, friendOrThrow, goTo, leaveGate, say, statusOf } from "@/lib/social";
import { refreshDemo } from "@/lib/demo";
import { ok, withUser, type NameParams } from "@/lib/api";

/**
 * The gate two friends share. The page calls it every few seconds:
 *  - `depart: true`: my plane takes off to their gate.
 *  - `parked: true`: I am the visitor, keep my plane at their gate.
 *  - `leave: true`: my plane goes home.
 *  - `text`: say something. `after`: only messages newer than this time.
 * `host: true` in the answer to the first two: this friend is at my gate, or on
 * the way to it, so I stay home and we meet there (see goTo).
 */
export async function POST(req: Request, { params }: NameParams) {
  return withUser(req, async (user) => {
    const b = await req.json();
    const friend = friendOrThrow(user.id, (await params).username);
    if (b.leave) {
      leaveGate(user.id, friend.id);
      return ok();
    }
    if (friend.is_demo) refreshDemo();
    if ((b.depart || b.parked) && goTo(user, friend, !b.depart) === "host") return ok({ host: true });
    if (b.depart) return ok({ host: false });
    if (b.text !== undefined) say(user, friend, b.text);
    return ok({ ...chatWith(user, friend, Number(b.after) || 0), status: statusOf(friend) });
  });
}
