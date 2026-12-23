import { listLogins, requireUser } from "@/lib/auth";
import PageHeader from "@/components/PageHeader";
import SettingsView from "./SettingsView";
import { getSettings } from "@/lib/data";
import { PLANE_CLASSES } from "@/config/planes";
import { DEFAULT_TERMINALS } from "@/config/airport";
import { dayKey, weekStart } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const s = { ...getSettings(user.id), name: user.name };
  const monday = dayKey(weekStart(new Date()));
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsView
        account={{ username: user.username, admin: user.role === "admin", since: user.created_at, logins: await listLogins(user.id) }}
        settings={s}
        classes={PLANE_CLASSES.map((c) => ({ id: c.id, name: c.name, minHours: c.minHours }))}
        terminalNames={DEFAULT_TERMINALS.map((t) => t.name)}
        weekEnded={!!s.earlyEnds[monday]}
      />
    </>
  );
}
