import { redirect } from "next/navigation";
import AuthForm from "./AuthForm";
import { currentUser, realUserCount, unclaimedSessions } from "@/lib/auth";
import { getAppSettings } from "@/lib/db";

/** The form for a new account. `invite`: the code from the link of a friend. */
export default async function SignUp({ invite = "" }: { invite?: string }) {
  if (await currentUser()) redirect("/");
  const first = realUserCount() === 0;
  const { signup } = getAppSettings();
  return <AuthForm mode="register" invite={invite.slice(0, 40)} first={first} oldSessions={first ? unclaimedSessions() : 0} needCode={!first && signup === "code"} closed={!first && signup === "closed"} />;
}
