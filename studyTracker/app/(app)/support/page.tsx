import PageHeader from "@/components/PageHeader";
import SupportView from "./SupportView";
import { requireUser } from "@/lib/auth";
import { supportPhone } from "@/lib/mail";
import { lastEmail } from "@/lib/support";

export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="Support" />
      <SupportView email={lastEmail(user.id)} phone={supportPhone()} />
    </>
  );
}
