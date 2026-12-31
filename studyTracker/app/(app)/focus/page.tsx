import { requireUser } from "@/lib/auth";
import FocusView from "./FocusView";
import { dashboardStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

export default async function FocusPage() {
  const { id: uid } = await requireUser();
  const s = dashboardStats(uid);
  const cur = s.year.current;
  return (
    <FocusView
      baseMs={s.plane.hoursMs}
      classes={s.plane.classes}
      seed={s.plane.seed}
      weekKey={s.plane.weekKey}
      weekStartIso={s.plane.weekStartIso}
      status={s.plane.status}
      war={s.plane.war}
      gate={cur ? `Week ${cur.number} · Gate ${cur.code}` : "No terminal open this week"}
    />
  );
}
