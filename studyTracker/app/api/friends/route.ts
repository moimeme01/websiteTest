import { askFriend } from "@/lib/social";
import { ok, withUser } from "@/lib/api";

/** Ask someone to be friends, or accept their request. */
export async function POST(req: Request) {
  return withUser(req, async (user) => ok({ result: askFriend(user, String((await req.json()).username ?? "")) }));
}
