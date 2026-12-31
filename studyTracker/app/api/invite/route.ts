import { getAppSettings } from "@/lib/db";
import { ok, withUser } from "@/lib/api";
import type { SiteInvite } from "@/components/Postcard";

export const dynamic = "force-dynamic";

/** What a friend needs to create an account. The invite code is for everybody who has an account. */
export async function GET(req: Request) {
  return withUser(req, ({ username }) => {
    const { signup, inviteCode } = getAppSettings();
    return ok({ open: signup !== "closed", code: signup === "code" ? inviteCode : "", username } satisfies SiteInvite);
  });
}
