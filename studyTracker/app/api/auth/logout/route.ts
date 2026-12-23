import { endLogin } from "@/lib/auth";
import { handle, ok } from "@/lib/api";

export async function POST(req: Request) {
  return handle(req, async () => {
    await endLogin();
    return ok();
  });
}
