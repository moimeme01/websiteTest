import { ok, withUser } from "@/lib/api";
import { deleteIsland, dropGuest, islandInfo, renameIsland } from "@/lib/private-islands";
import { inviteToKept } from "@/lib/zone-invites";

export const dynamic = "force-dynamic";

/** `?id=`: a private island that stays, and who may come. */
export async function GET(req: Request) {
  return withUser(req, ({ id }) => ok(islandInfo(id, new URL(req.url).searchParams.get("id"))));
}

/** With `id`. Of the owner: `name`, `invite: username`, `remove: username`, `delete: true`. Of everybody else: `leave: true`. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const b = await req.json();
    if (b.delete || b.leave) {
      if (b.delete) deleteIsland(user, b.id);
      else dropGuest(user, b.id, user.username);
      return ok();
    }
    if (b.name !== undefined) renameIsland(user, b.id, b.name);
    if (b.invite) inviteToKept(user, b.id, b.invite);
    if (b.remove) dropGuest(user, b.id, b.remove);
    return ok(islandInfo(user.id, b.id));
  });
}
