import { fail, ok, withAdmin } from "@/lib/api";
import { mailProblem, sendMail } from "@/lib/mail";
import { dropSupport, mailSupport } from "@/lib/support";

/** Send a test mail, or send a message again. */
export async function POST(req: Request) {
  return withAdmin(req, async () => {
    const { id } = await req.json();
    if (id) return ok({ sent: await mailSupport(Number(id)) });
    try {
      await sendMail({ subject: "[Study tracker] Test", text: "The mail of the Support page works.\n" });
    } catch (e) {
      return fail(mailProblem(e), 502);
    }
    return ok({ sent: true });
  });
}

export async function DELETE(req: Request) {
  return withAdmin(req, async () => {
    dropSupport(Number((await req.json()).id));
    return ok();
  });
}
