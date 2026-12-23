import PageHeader from "@/components/PageHeader";
import WorldView from "./WorldView";
import { requireUser } from "@/lib/auth";
import { friendsOf, requestsOf, worldAirport } from "@/lib/social";

export const dynamic = "force-dynamic";

export default async function WorldPage() {
  const user = await requireUser();
  const friends = friendsOf(user.id);
  return (
    <>
      <PageHeader title="Friends" />
      <WorldView airports={[worldAirport(user, user.id), ...friends.map((f) => worldAirport(f, user.id))]} requests={requestsOf(user.id)} username={user.username} />
    </>
  );
}
