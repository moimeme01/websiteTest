import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { db, logEvent } from "@/lib/db";
import { withAdmin } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Download the whole database (every account). */
export async function GET(req: Request) {
  return withAdmin(req, async (admin) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "airport-"));
    try {
      const file = path.join(dir, "copy.db");
      db().prepare("VACUUM INTO ?").run(file);
      logEvent("admin", admin.username, "Downloaded a database backup");
      return new Response(new Uint8Array(fs.readFileSync(file)), {
        headers: { "Content-Type": "application/vnd.sqlite3", "Content-Disposition": `attachment; filename="airport-${new Date().toISOString().slice(0, 10)}.db"` },
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
