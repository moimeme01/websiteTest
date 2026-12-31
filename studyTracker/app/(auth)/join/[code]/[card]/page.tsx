import SignUp from "../../../SignUp";
import { linkPreview, plainCode } from "@/lib/postcards";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string; card: string }> };

/** The link of a postcard: the sign-up form with the code filled in. Other apps show the postcard with it. */
export const generateMetadata = async ({ params }: Props) => linkPreview((await params).card);

export default async function JoinPage({ params }: Props) {
  return <SignUp invite={plainCode((await params).code)} />;
}
