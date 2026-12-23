import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import SessionsView from "./SessionsView";
import { listActivities, listCourses, listSessions } from "@/lib/data";

export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function SessionsPage({ searchParams }: { searchParams: SP }) {
  const { id: uid } = await requireUser();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const filter = { q: one("q"), courseId: Number(one("course")) || undefined, from: one("from"), to: one("to") };
  const sessions = listSessions(uid, filter);
  return (
    <>
      <PageHeader title="Sessions" />
      <SessionsView
        sessions={sessions}
        courses={listCourses(uid).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
        activities={listActivities(uid).map((a) => ({ id: a.id, name: a.name }))}
        filter={{ q: filter.q, course: one("course"), from: filter.from, to: filter.to }}
        page={Math.max(1, Number(one("page")) || 1)}
      />
    </>
  );
}
