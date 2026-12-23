import { endLogin, verifyOwnPassword } from "@/lib/auth";
import { db, logEvent } from "@/lib/db";
import { fail, ok, withUser } from "@/lib/api";

/** Delete your own account with everything in it. */
export async function DELETE(req: Request) {
  return withUser(req, async (user) => {
    const { password } = await req.json();
    await verifyOwnPassword(user, password);
    const others = (db().prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND disabled = 0 AND id <> ?").get(user.id) as { n: number }).n;
    if (user.role === "admin" && !others) return fail("You are the only admin. Make someone else admin first.");
    await endLogin();
    db().prepare("DELETE FROM users WHERE id = ?").run(user.id);
    logEvent("account", user.username, "Deleted their account");
    return ok();
  });
}
