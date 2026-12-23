import { register, startLogin } from "@/lib/auth";
import { addDemoFriends } from "@/lib/demo";
import { handle, ok } from "@/lib/api";

export async function POST(req: Request) {
  return handle(req, async () => {
    const b = await req.json();
    const { user, first } = await register(b);
    // The first user has nobody to visit yet: give them the example friends.
    if (first) addDemoFriends(user.id);
    await startLogin(user, b.remember !== false);
    return ok({ username: user.username, first });
  });
}
