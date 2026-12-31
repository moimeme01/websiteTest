import { redirect } from "next/navigation";
import ForgotForm from "./ForgotForm";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** `?code=1`: from the mail with the code. */
export default async function ForgotPage({ searchParams }: Props) {
  if (await currentUser()) redirect("/");
  return <ForgotForm hasCode={(await searchParams).code === "1"} />;
}
