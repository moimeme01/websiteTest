import { pictureOf } from "@/lib/postcards";
import { fail, type IdParams } from "@/lib/api";

export const dynamic = "force-dynamic";

/** The picture of a postcard, for the apps that show the link. They have no login. */
export async function GET(_: Request, { params }: IdParams) {
  const picture = pictureOf((await params).id.replace(/\.jpg$/, ""));
  if (!picture) return fail("This postcard is gone.", 404);
  return new Response(new Uint8Array(picture), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
}
