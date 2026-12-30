import { voiceSound } from "@/lib/voice";
import { withUser, type IdParams } from "@/lib/api";

export const dynamic = "force-dynamic";

/** The sound of one message. The browser may not keep a copy: it is erased after a day. */
export async function GET(req: Request, { params }: IdParams) {
  const { id } = await params;
  return withUser(req, (user) => new Response(new Uint8Array(voiceSound(user.id, Number(id))), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } }));
}
