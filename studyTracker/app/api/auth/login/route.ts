import { login, startLogin } from "@/lib/auth";
import { logEvent } from "@/lib/db";
import { handle, ok } from "@/lib/api";

export async function POST(req: Request) {
  return handle(req, async () => {
    const b = await req.json();
    const user = await login(b);
    await startLogin(user, b.remember !== false);
    logEvent("login", user.username);
    return ok({ username: user.username });
  });
}
