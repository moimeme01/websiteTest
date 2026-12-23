import { exportAll, finishedSessions } from "@/lib/data";
import { withUser } from "@/lib/api";
import { fmtDate, fmtTime } from "@/lib/time";

export const dynamic = "force-dynamic";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  return withUser(req, ({ id: uid }) => {
    const format = new URL(req.url).searchParams.get("format") ?? "json";
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "csv") {
      const rows = finishedSessions(uid).map((s) => {
        const start = new Date(s.start_at);
        const end = new Date(s.end_at!);
        return [fmtDate(start), fmtTime(start), fmtTime(end), Math.round(s.duration_ms / 60000), s.course_name, s.activity_name, s.notes];
      });
      const csv = [["date", "start", "end", "minutes", "course", "activity", "notes"], ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
      return new Response(csv, {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sessions-${stamp}.csv"` },
      });
    }
    return new Response(JSON.stringify(exportAll(uid), null, 2), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="airport-backup-${stamp}.json"` },
    });
  });
}
