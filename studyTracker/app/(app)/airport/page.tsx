import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import AirportView from "./AirportView";
import { getYear } from "@/lib/airport";
import { getSettings, planeClasses } from "@/lib/data";
import { toIsoModel } from "@/lib/model";

export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function AirportPage({ searchParams }: { searchParams: SP }) {
  const { id: uid } = await requireUser();
  const sp = await searchParams;
  const settings = getSettings(uid);
  const year = getYear(uid, typeof sp.year === "string" ? sp.year : undefined);
  return (
    <>
      <PageHeader title="Airport" />
      <AirportView
        year={year}
        model={toIsoModel(year)}
        years={settings.schoolYears.map((y) => ({ id: y.id, label: y.label }))}
        classes={planeClasses(settings).map((c) => ({ id: c.id, name: c.name, minHours: c.minHours, size: c.size }))}
      />
    </>
  );
}
