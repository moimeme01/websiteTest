import { pulse } from "@/lib/social";
import { ok, withUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withUser(req, ({ id }) => ok(pulse(id)));
}
