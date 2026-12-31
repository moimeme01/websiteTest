import PageHeader from "@/components/PageHeader";
import WorldView from "./WorldView";
import { requireUser } from "@/lib/auth";
import { privateIslands, zoneState } from "@/lib/friends-zone";
import { friendsOf, requestsOf, worldAirport } from "@/lib/social";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function WorldPage({ searchParams }: Props) {
  const user = await requireUser();
  const friends = friendsOf(user.id);
  const { visit, zone, island, meet } = await searchParams;
  return (
    <>
      <PageHeader title="Friends" />
      <WorldView airports={[worldAirport(user, user.id), ...friends.map((f) => worldAirport(f, user.id))]} requests={requestsOf(user.id)} username={user.username} flyTo={typeof visit === "string" ? visit : null} zone={zoneState(user.id, null)} islands={privateIslands(user.id)} toZone={zone === "start" || zone === "fly" ? zone : null} toIsland={island === "new" ? "new" : Number(island) || null} meet={typeof meet === "string" ? meet : null} />
    </>
  );
}
