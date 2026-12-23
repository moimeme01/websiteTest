import { dropFriend } from "@/lib/social";
import { ok, withUser, type NameParams } from "@/lib/api";

export async function DELETE(req: Request, { params }: NameParams) {
  return withUser(req, async (user) => {
    dropFriend(user, (await params).username);
    return ok();
  });
}
