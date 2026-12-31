import { headers } from "next/headers";
import { currentTokenHash } from "@/lib/auth";
import { push, pushKey, subscribe, unsubscribe } from "@/lib/push";
import { fail, ok, withUser } from "@/lib/api";

export const dynamic = "force-dynamic";

/** The public key a browser needs to allow alerts. */
export async function GET(req: Request) {
  return withUser(req, () => ok({ key: pushKey() }));
}

/** `subscribe`: this browser wants alerts. `unsubscribe: endpoint`: not any more. `test: endpoint`: send one now. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const b = await req.json();
    if (b.subscribe) {
      const h = await headers();
      const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
      subscribe(user.id, await currentTokenHash(), `https://${host}`, b.subscribe);
    } else if (b.unsubscribe) unsubscribe(user.id, b.unsubscribe);
    else if (b.test) {
      const n = await push(user.id, { title: "Alerts work", body: "You will get one like this when your break is over.", url: "/settings?tab=Session", tag: "test" }, 60, String(b.test));
      if (!n) return fail("The alert could not be sent. Switch alerts off and on again.");
    }
    return ok();
  });
}
