import { redirect } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import VisitView from "./VisitView";
import { requireUser } from "@/lib/auth";
import { refreshDemo } from "@/lib/demo";
import { friendOrThrow, worldAirport } from "@/lib/social";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function VisitPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const name = decodeURIComponent((await params).username);
  let friend;
  try {
    friend = friendOrThrow(user.id, name);
  } catch {
    redirect("/world");
  }
  if (friend.is_demo) refreshDemo();
  return (
    <>
      <PageHeader title={`${friend.name}'s airport`} />
      <VisitView me={worldAirport(user, user.id)} friend={worldAirport(friend, user.id)} landed={(await searchParams).landed === "1"} />
    </>
  );
}
