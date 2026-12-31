import { askToLand, joinZone, leaveZone, zoneState } from "@/lib/friends-zone";
import { sayAtZone, zoneChat } from "@/lib/zone-chat";
import { declineInvite, invitable, inviteToZone } from "@/lib/zone-invites";
import { longerBreak, startBreak } from "@/lib/lounge";
import { ok, withUser } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Who is at the friends' zone I would fly to. `?friends=1`: the friends I can invite. */
export async function GET(req: Request) {
  return withUser(req, ({ id }) => ok(new URL(req.url).searchParams.has("friends") ? { friends: invitable(id) } : zoneState(id)));
}

/**
 *  - `depart: true`: my plane takes off to the zone, and its gate is kept.
 *  - `parked: true`: my plane lands there.
 *  - `stay: true`: it is still there. The page says so every few seconds.
 *  - `land: true`: it is near and wants to land. `clear` in the answer: it may.
 *    Otherwise it waits in the sky and asks again.
 *  - `leave: true`: my plane goes home.
 *  - `lounge: minutes`: take a break there. `longer: minutes`: add some.
 *  - `invite: username`: ask a friend to come. `decline: username`: say no to theirs.
 *  - `text`: say something on the tower radio. Every answer has the `chat`.
 */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const b = await req.json();
    if (b.land) {
      const clear = askToLand(user);
      return ok({ ...zoneState(user.id), clear });
    }
    if (b.decline) {
      declineInvite(user.id, b.decline);
      return ok();
    }
    if (b.invite) {
      inviteToZone(user, b.invite);
      return ok({ friends: invitable(user.id) });
    }
    if (b.lounge) startBreak(user, b.lounge);
    else if (b.longer) longerBreak(user, b.longer);
    else if (b.leave) leaveZone(user.id);
    else if (b.depart || b.parked || b.stay) joinZone(user, !b.depart, !!b.stay);
    if (b.text !== undefined) sayAtZone(user, b.text);
    return ok({ ...zoneState(user.id), chat: zoneChat(user) });
  });
}
