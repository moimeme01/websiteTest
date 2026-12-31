import { redirect } from "next/navigation";
import AuthForm from "../AuthForm";
import { currentUser, realUserCount } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** `?check=1`: from the mail about a forgotten password, on to the requests on the Admin page. */
export default async function LoginPage({ searchParams }: Props) {
  const check = (await searchParams).check === "1";
  if (await currentUser()) redirect(check ? "/admin?tab=Messages" : "/");
  if (realUserCount() === 0) redirect("/register");
  return <AuthForm mode="login" next={check ? "/admin?tab=Messages" : undefined} />;
}
