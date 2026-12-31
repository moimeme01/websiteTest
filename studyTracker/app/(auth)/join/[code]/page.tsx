import { redirect } from "next/navigation";

/** The short link of an invitation: the sign-up form with the code filled in. */
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // The code arrives as it is in the address.
  let plain = code;
  try {
    plain = decodeURIComponent(code);
  } catch {
    /* not encoded */
  }
  redirect(`/register?code=${encodeURIComponent(plain)}`);
}
