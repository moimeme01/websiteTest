import { HttpError } from "@/lib/auth";
import { MAX_BYTES, sendVoice, voicesFor } from "@/lib/voice";
import { ok, withUser } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Send a voice message to everybody at the zone, or in the lounge when I am in it. The body is the WAV file made by lib/radio-voice.ts. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const tooLong = () => new HttpError("This recording is too long.", 413);
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) throw tooLong();
    // Read piece by piece, so a wrong length in the header can't fill the memory.
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const p of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
      size += p.length;
      if (size > MAX_BYTES) throw tooLong();
      parts.push(p);
    }
    sendVoice(user, Buffer.concat(parts));
    return ok({ voices: voicesFor(user.id) });
  });
}
