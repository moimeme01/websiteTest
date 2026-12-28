/**
 * Invented weeks and planes for the live examples on the Admin page. The junk
 * sessions go through the same code as real ones, and nothing is saved.
 */
import { liveryFor } from "@/config/airlines";
import { modelFor } from "@/config/plane-models";
import { DEFAULT_WEEKLY_GOAL_H } from "@/config/airport";
import { PLANE_CLASSES } from "@/config/planes";
import type { GatePlay } from "@/components/Gate";
import type { Departure } from "@/components/WeekDeparture";
import { weekRecap, type RecapSession } from "./recap";
import { addDays, dayKey, fmtWeekRange, weekStart } from "./time";
import type { WarTag } from "./war";

const H = 3_600_000;
const COURSES = [["Thermodynamics", "#8fa9bf"], ["Linear algebra", "#e0c55a"], ["Mechanics", "#e7a77a"], ["Programming", "#9bd3a4"], ["Economics", "#c7aee0"]];
const WAR: WarTag = { period: "Example blocus", country: "Belgium", branch: "Air Force", week: 1, colors: ["#1d1d1b", "#f4c430", "#c8372d"] };

const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/** Sessions of one week that add up to `hours`. */
function junkWeek(monday: Date, hours: number): RecapSession[] {
  const off = hours < 40 ? pick([0, 1, 2, 3, 4, 5, 6]) : -1; // one day off
  const share = Array.from({ length: 7 }, (_, d) => (d === off ? 0 : between(0.5, 1.6)));
  const sum = share.reduce((a, b) => a + b, 0);
  return share.flatMap((w, d) => {
    const today = (hours * w) / sum;
    if (!today) return [];
    const parts = Array.from({ length: Math.max(1, Math.round(today / between(1.2, 2))) }, () => between(0.6, 1.4));
    const total = parts.reduce((a, b) => a + b, 0);
    let at = addDays(monday, d).getTime() + between(8, 10.5) * H;
    return parts.map((p) => {
      const ms = Math.max(60_000, Math.round(((today * p) / total) * 60) * 60_000);
      const [course_name, course_color] = pick([...COURSES, COURSES[0], COURSES[1]]);
      const s = { start_at: new Date(at).toISOString(), duration_ms: ms, course_name, course_color };
      at += ms + between(0.3, 1) * H;
      return s;
    });
  });
}

export function demoDeparture(classId: string, military: boolean): Departure {
  const i = Math.max(0, PLANE_CLASSES.findIndex((c) => c.id === classId));
  const low = PLANE_CLASSES[i].minHours;
  const high = PLANE_CLASSES[i + 1]?.minHours ?? low + 12;
  // A random recent week, so the plane is not always the same model.
  const monday = addDays(weekStart(new Date()), -7 * (1 + Math.floor(Math.random() * 30)));
  const key = dayKey(monday);
  const before = [1, 2, 3, 4, 5, 6].flatMap((w) => junkWeek(addDays(monday, -7 * w), between(4, 38)));
  const recap = weekRecap({ weekKey: key, range: fmtWeekRange(monday), goalMs: DEFAULT_WEEKLY_GOAL_H * H, sessions: [...before, ...junkWeek(monday, between(low + 1, high - 1))] })!;
  const war = military ? WAR : null;
  const model = modelFor(classId, key, military)!;
  return {
    recap,
    plane: { className: PLANE_CLASSES[i].name, modelName: model.name, registration: liveryFor(key, model, war).registration },
    from: { status: "parked", model: model.id, tier: i, seed: key, code: "C3", war },
    to: { status: "building", model: model.id, tier: i, seed: dayKey(addDays(monday, 7)), code: "C4", war },
  };
}

/** A plane that arrives at its gate, or one that takes the place of the plane of the level below. */
export function demoPlay(kind: "arrive" | "swap", classId: string, military: boolean): GatePlay {
  const { from, plane } = demoDeparture(classId, military);
  const to = { ...from, status: "building" as const };
  if (kind === "arrive") return { kind, to };
  const tier = Math.max(0, to.tier - 1);
  return { kind, from: { ...to, tier, model: modelFor(PLANE_CLASSES[tier].id, to.seed, military)!.id }, to, name: plane.className };
}
