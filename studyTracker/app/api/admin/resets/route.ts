import { approveReset, refuseReset } from "@/lib/resets";
import { fail, ok, withAdmin } from "@/lib/api";

/** Answer to a forgotten password. A yes needs `asked`: the admin asked the person themselves. */
export async function POST(req: Request) {
  return withAdmin(req, async (admin) => {
    const { id, action, asked } = await req.json();
    if (action === "refuse") {
      refuseReset(admin, Number(id));
      return ok();
    }
    if (action !== "approve") return fail("Unknown action");
    if (asked !== true) return fail("Ask the person first, then tick the box.");
    return ok(await approveReset(admin, Number(id)));
  });
}
