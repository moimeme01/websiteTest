import SignUp from "../../SignUp";
import { linkPreview, plainCode } from "@/lib/postcards";

export const dynamic = "force-dynamic";

/** The link of an invitation without a postcard: the sign-up form with the code filled in. */
export const generateMetadata = () => linkPreview();

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  return <SignUp invite={plainCode((await params).code)} />;
}
