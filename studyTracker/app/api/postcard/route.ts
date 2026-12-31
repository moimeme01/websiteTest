import { HttpError } from "@/lib/auth";
import { newPostcard, savePicture, MAX_PICTURE } from "@/lib/postcards";
import { worldAirport } from "@/lib/social";
import { ok, withUser } from "@/lib/api";
import type { PostcardStart } from "@/components/Postcard";

export const dynamic = "force-dynamic";

/** A new postcard: its place in the link, and what is on the photo. */
export async function POST(req: Request) {
  return withUser(req, (user) => {
    const { model, plane } = worldAirport(user, user.id);
    return ok({ id: newPostcard(user), name: user.name, model, plane } satisfies PostcardStart);
  });
}

/** The picture (`id`, `words`, `picture`: a JPEG in base64), drawn by the browser. */
export async function PUT(req: Request) {
  return withUser(req, async (user) => {
    if (Number(req.headers.get("content-length") ?? Infinity) > MAX_PICTURE * 1.4 + 4000) throw new HttpError("This picture is too big.", 413);
    const { id, words, picture } = await req.json();
    savePicture(user, String(id), String(words ?? ""), Buffer.from(String(picture ?? ""), "base64"));
    return ok();
  });
}
