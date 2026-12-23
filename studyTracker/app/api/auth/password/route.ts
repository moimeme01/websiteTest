import { currentTokenHash, dropLogins, setPassword, validPassword, verifyOwnPassword } from "@/lib/auth";
import { logEvent } from "@/lib/db";
import { ok, withUser } from "@/lib/api";

/** Change your own password. Your other devices are logged out. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const { current, password } = await req.json();
    const next = validPassword(password);
    await verifyOwnPassword(user, current);
    await setPassword(user.id, next);
    dropLogins(user.id, await currentTokenHash());
    logEvent("password", user.username, "Changed their password");
    return ok();
  });
}
