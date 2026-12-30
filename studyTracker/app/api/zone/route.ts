import { joinZone, leaveZone, zoneState } from "@/lib/friends-zone";
import { ok, withUser } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Who is at the friends' zone I would fly to. */
export async function GET(req: Request) {
  return withUser(req, ({ id }) => ok(zoneState(id)));
}

/**
 *  - `depart: true`: my plane takes off to the zone, and its gate is kept.
 *  - `parked: true`: my plane lands there.
 *  - `stay: true`: it is still there. The page says so every few seconds.
 *  - `leave: true`: my plane goes home.
 */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const b = await req.json();
    if (b.leave) leaveZone(user.id);
    else if (b.depart || b.parked || b.stay) joinZone(user, !b.depart, !!b.stay);
    return ok(zoneState(user.id));
  });
}
