import { ok, withUser } from "@/lib/api";
import { askSupport, mailSupport } from "@/lib/support";

export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const id = askSupport(user, await req.json(), req.headers.get("user-agent") ?? "");
    // The message is safe in the database: nobody has to wait for the mail server.
    void mailSupport(id).catch((e) => console.error("Support mail:", e));
    return ok();
  });
}
