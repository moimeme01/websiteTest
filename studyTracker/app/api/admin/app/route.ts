import { logEvent, saveAppSettings, type AppSettings } from "@/lib/db";
import { fail, ok, withAdmin } from "@/lib/api";

/** Site settings: who can sign up, invite code, announcement. */
export async function PUT(req: Request) {
  return withAdmin(req, async (admin) => {
    const b = await req.json();
    const patch: Partial<AppSettings> = {};
    if ("signup" in b) {
      if (!["open", "code", "closed"].includes(b.signup)) return fail("Unknown choice");
      patch.signup = b.signup;
    }
    if ("inviteCode" in b) patch.inviteCode = String(b.inviteCode).trim().slice(0, 40);
    if (patch.signup === "code" && !patch.inviteCode) return fail("Give an invite code.");
    if ("announcement" in b) patch.announcement = String(b.announcement).trim().slice(0, 300);
    saveAppSettings(patch);
    logEvent("admin", admin.username, "announcement" in patch ? "Changed the announcement" : "Changed who can sign up");
    return ok();
  });
}
