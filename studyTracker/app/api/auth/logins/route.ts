import { currentTokenHash, dropLogins } from "@/lib/auth";
import { ok, withUser } from "@/lib/api";

/** Log out every other device. */
export async function DELETE(req: Request) {
  return withUser(req, async (user) => {
    dropLogins(user.id, await currentTokenHash());
    return ok();
  });
}
