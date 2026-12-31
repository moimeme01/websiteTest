import { ok, withUser } from "@/lib/api";
import { diaryPage, readDiary, unreadPage } from "@/lib/diary";

export const dynamic = "force-dynamic";

const placeOf = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** The logbook of a place (`?place=`: the number of an island, or 0: the friends' zone). `&new=1`: only if it has a page I have not read. Else the page of `&day=`, or the newest. */
export async function GET(req: Request) {
  return withUser(req, ({ id }) => {
    const q = new URL(req.url).searchParams;
    const place = placeOf(q.get("place"));
    if (q.has("new")) return ok({ unread: unreadPage(id, place) });
    return ok({ page: diaryPage(id, place, q.get("day") ?? undefined) ?? diaryPage(id, place) });
  });
}

/** I have read this page: `place`, `day`. */
export async function POST(req: Request) {
  return withUser(req, async ({ id }) => {
    const b = await req.json();
    readDiary(id, placeOf(b.place), b.day);
    return ok();
  });
}
