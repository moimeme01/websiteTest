import { redirect } from "next/navigation";
import ZoneView from "./ZoneView";
import { requireUser } from "@/lib/auth";
import { zoneState } from "@/lib/friends-zone";
import { worldAirport } from "@/lib/social";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The friends' zone from the inside. You get here by plane, from the friends map. */
export default async function ZonePage({ searchParams }: Props) {
  const user = await requireUser();
  const q = await searchParams;
  const state = zoneState(user.id);
  if (!state.joined && q.landed !== "1") redirect("/world");
  return <ZoneView me={worldAirport(user, user.id)} first={state} landed={q.landed === "1"} start={q.start === "1"} />;
}
