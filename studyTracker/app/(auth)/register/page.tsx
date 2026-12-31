import { redirect } from "next/navigation";
import AuthForm from "../AuthForm";
import { currentUser, realUserCount, unclaimedSessions } from "@/lib/auth";
import { getAppSettings } from "@/lib/db";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** `?code=`: from the link of an invitation. */
export default async function RegisterPage({ searchParams }: Props) {
  const { code } = await searchParams;
  if (await currentUser()) redirect("/");
  const first = realUserCount() === 0;
  const { signup } = getAppSettings();
  return <AuthForm mode="register" invite={typeof code === "string" ? code.slice(0, 40) : ""} first={first} oldSessions={first ? unclaimedSessions() : 0} needCode={!first && signup === "code"} closed={!first && signup === "closed"} />;
}
