import { redirect } from "next/navigation";
import ZoneView from "./ZoneView";
import { requireUser } from "@/lib/auth";
import { maySee } from "@/lib/private-islands";
import { zoneState } from "@/lib/friends-zone";
import { worldAirport } from "@/lib/social";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The friends' zone from the inside. You get here by plane, from the friends map. */
export default async function ZonePage({ searchParams }: Props) {
  const user = await requireUser();
  const q = await searchParams;
  // Landed: on this island, also when the server gave my place away during a long flight.
  const to = q.landed === "1" ? Number(q.island) || null : undefined;
  if (to && !maySee(user.id, to)) redirect("/world");
  const state = zoneState(user.id, to);
  if (!state.joined && q.landed !== "1") redirect("/world");
  return <ZoneView me={worldAirport(user, user.id)} first={state} landed={q.landed === "1"} start={q.start === "1"} />;
}
