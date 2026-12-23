import { checkUsername } from "@/lib/auth";
import { handle, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Sign-up page: is this username free? `?u=name` */
export async function GET(req: Request) {
  return handle(req, async () => ok(await checkUsername(new URL(req.url).searchParams.get("u") ?? "")));
}
