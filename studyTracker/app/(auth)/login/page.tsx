import { redirect } from "next/navigation";
import AuthForm from "../AuthForm";
import { currentUser, realUserCount } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  if (realUserCount() === 0) redirect("/register");
  return <AuthForm mode="login" />;
}
