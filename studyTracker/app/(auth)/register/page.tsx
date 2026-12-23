import { redirect } from "next/navigation";
import AuthForm from "../AuthForm";
import { currentUser, realUserCount, unclaimedSessions } from "@/lib/auth";
import { getAppSettings } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  if (await currentUser()) redirect("/");
  const first = realUserCount() === 0;
  const { signup } = getAppSettings();
  return <AuthForm mode="register" first={first} oldSessions={first ? unclaimedSessions() : 0} needCode={!first && signup === "code"} closed={!first && signup === "closed"} />;
}
