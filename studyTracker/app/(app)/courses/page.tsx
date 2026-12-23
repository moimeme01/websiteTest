import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import CoursesView from "./CoursesView";
import { coursesStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  const { id: uid } = await requireUser();
  const s = coursesStats(uid);
  return (
    <>
      <PageHeader title="Courses" />
      <CoursesView courses={s.courses} activities={s.activities} totalUses={s.totalUses} />
    </>
  );
}
