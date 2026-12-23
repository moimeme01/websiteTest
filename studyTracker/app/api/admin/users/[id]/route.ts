import { dropLogins, setPassword, tempPassword, userById } from "@/lib/auth";
import { db, logEvent } from "@/lib/db";
import { stopTimer } from "@/lib/data";
import { fail, ok, withAdmin, type IdParams } from "@/lib/api";

/** Admin actions on one account. */
export async function POST(req: Request, { params }: IdParams) {
  return withAdmin(req, async (admin) => {
    const u = userById(Number((await params).id));
    if (!u) return fail("Account not found", 404);
    const { action } = await req.json();
    const self = u.id === admin.id;
    const log = (detail: string) => logEvent("admin", admin.username, `${detail}: ${u.username}`);
    const set = (sql: string) => db().prepare(`UPDATE users SET ${sql} WHERE id = ?`).run(u.id);
    if (u.is_demo && action !== "delete") return fail("This is an example friend.");
    switch (action) {
      case "reset-password": {
        if (self) return fail("Change your own password in Settings.");
        const password = tempPassword();
        await setPassword(u.id, password, true);
        dropLogins(u.id);
        log("Reset the password of");
        return ok({ password });
      }
      case "make-admin":
        set("role = 'admin'");
        log("Made admin");
        return ok();
      case "make-user":
        if (self) return fail("You can't remove your own admin rights.");
        set("role = 'user'");
        log("Removed admin rights of");
        return ok();
      case "disable":
        if (self) return fail("You can't switch off your own account.");
        set("disabled = 1");
        dropLogins(u.id);
        log("Switched off");
        return ok();
      case "enable":
        set("disabled = 0");
        log("Switched on");
        return ok();
      case "logout":
        if (self) return fail("Use Settings → Account to log out your other devices.");
        dropLogins(u.id);
        log("Logged out all devices of");
        return ok();
      case "stop-timer":
        stopTimer(u.id);
        log("Stopped the running session of");
        return ok();
      case "delete":
        if (self) return fail("Delete your own account in Settings.");
        db().prepare("DELETE FROM users WHERE id = ?").run(u.id);
        log("Deleted");
        return ok();
      default:
        return fail("Unknown action");
    }
  });
}
