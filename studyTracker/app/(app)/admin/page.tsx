import { redirect } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import AdminView from "./AdminView";
import { adminOverview, adminUsers } from "@/lib/admin";
import { requireUser } from "@/lib/auth";
import { getAppSettings } from "@/lib/db";
import { refreshDemo } from "@/lib/demo";
import { resetInbox } from "@/lib/resets";
import { supportInbox } from "@/lib/support";
import pkg from "@/package.json";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  refreshDemo();
  return (
    <>
      <PageHeader title="Admin" />
      <AdminView me={user.id} users={adminUsers()} overview={adminOverview()} app={getAppSettings()} version={pkg.version} now={Date.now()} inbox={supportInbox()} resets={resetInbox()} />
    </>
  );
}
