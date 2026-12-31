import SignUp from "../SignUp";
import { linkPreview } from "@/lib/postcards";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const text = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** `?card=`: the postcard of an invitation without a code. */
export const generateMetadata = async ({ searchParams }: Props) => linkPreview(text((await searchParams).card));

export default async function RegisterPage({ searchParams }: Props) {
  return <SignUp invite={text((await searchParams).code)} />;
}
