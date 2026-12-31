import { startLogin } from "@/lib/auth";
import { handle, ok } from "@/lib/api";
import { askReset, finishReset } from "@/lib/resets";

/** Forgotten password. With a `code`: choose a new password. Without: ask the admin for a code. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const b = await req.json();
    if (b.code !== undefined) {
      await startLogin(await finishReset(b), true);
      return ok();
    }
    await askReset(b, req.headers.get("user-agent") ?? "");
    return ok();
  });
}
