import { askToLand, joinZone, leaveZone, privateIslands, zoneState } from "@/lib/friends-zone";
import type { ZoneState } from "@/lib/friends-zone";
import { sayAtZone, zoneChat } from "@/lib/zone-chat";
import { declineInvite, flyPrivate, invitable, inviteHere, inviteToZone } from "@/lib/zone-invites";
import { acceptMeeting, askToMeet, endMeeting, refuseMeeting } from "@/lib/meetings";
import { longerBreak, startBreak } from "@/lib/lounge";
import { ok, withUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export type Places = { /** The friends' zone. */ zone: ZoneState; /** The private islands I may see. */ islands: ZoneState[] };

/**
 * Who is where I am, or at the friends' zone. `?places=1`: at the friends' zone and on each of my private islands.
 * `?friends=1`: the friends I can invite, `?friends=all`: all of them, for a new island.
 */
export async function GET(req: Request) {
  return withUser(req, ({ id }) => {
    const q = new URL(req.url).searchParams;
    if (q.has("friends")) return ok({ friends: invitable(id, q.get("friends") === "all") });
    if (q.has("places")) return ok({ zone: zoneState(id, null), islands: privateIslands(id) } satisfies Places);
    return ok(zoneState(id));
  });
}

/**
 *  - `depart: true`: my plane takes off to the zone, and its gate is kept.
 *    `island`: which one. A number is a private island, null the friends' zone,
 *    and "new" makes a private island and invites the friends in `guests`. With a `name` it stays.
 *  - `parked: true`: my plane lands there (`island`: as above).
 *  - `stay: true`: it is still there. The page says so every few seconds.
 *  - `land: true`: it is near and wants to land. `clear` in the answer: it may.
 *    Otherwise it waits in the sky and asks again.
 *  - `leave: true`: my plane goes home.
 *  - `lounge: minutes`: take a break there. `longer: minutes`: add some.
 *  - `invite: username`: ask a friend to come. `decline: username`: say no to theirs.
 *  - `here: username`: they invited me, I invite them to my island instead.
 *  - `meet: username, place`: ask them to meet somewhere else. `unmeet: true`: I don't wait any more.
 *  - `accept: username`: yes, and take off. `refuse: username`: no.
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
    if (b.here || b.meet || b.unmeet || b.refuse) {
      if (b.here) inviteHere(user, b.here);
      else if (b.meet) askToMeet(user, b.meet, b.place);
      else if (b.unmeet) endMeeting(user.id);
      else refuseMeeting(user, b.refuse);
      return ok();
    }
    if (b.accept) acceptMeeting(user, b.accept);
    else if (b.lounge) startBreak(user, b.lounge);
    else if (b.longer) longerBreak(user, b.longer);
    else if (b.leave) leaveZone(user.id);
    else if (b.depart && b.island === "new") flyPrivate(user, b.guests, b.name);
    else if (b.depart || b.parked || b.stay) joinZone(user, !b.depart, !!b.stay, b.island === null || Number.isInteger(b.island) ? b.island : undefined);
    if (b.text !== undefined) sayAtZone(user, b.text);
    return ok({ ...zoneState(user.id), chat: zoneChat(user) });
  });
}
