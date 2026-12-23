/**
 * Build progress of this week's plane, piece by piece.
 *
 * While you study, the hangar assembles the NEXT plane class. The hours between
 * your current class and the next one are cut into pieces of about one hour:
 * 0h → 5h to the Turboprop gives 5 pieces, 5h → 15h to the Regional jet gives
 * 10. Each piece adds parts to the plane (see PART_NAMES in lib/iso.ts).
 * Pure code: safe to use on the server and in the browser.
 */
import { modelFor } from "@/config/plane-models";

export type BuildClass = { id: string; name: string; minHours: number; size: number };

const H = 3_600_000;
export const BUILD_PARTS = 10;

export type BuildProgress = {
  /** Class reached this week (null at 0h). */
  current: BuildClass | null;
  /** Class being built (null when the biggest class is reached). */
  next: BuildClass | null;
  /** Model on the stand in the hangar. */
  targetModel: string | null;
  targetSize: number;
  /** Finished plane of the current class (parked outside the hangar). */
  readyModel: string | null;
  pieces: number;
  piecesDone: number;
  /** 0..1 progress inside the current piece. */
  pieceFrac: number;
  /** Parts shown on the plane, 0..10. */
  parts: number;
  msToNextPiece: number;
  msToNextClass: number;
};

export function buildProgress(hoursMs: number, classes: BuildClass[], weekKey: string, war = false): BuildProgress {
  const h = Math.max(0, hoursMs) / H;
  const sorted = [...classes].sort((a, b) => a.minHours - b.minHours);
  let current: BuildClass | null = null;
  if (h > 0) for (const c of sorted) if (h >= c.minHours) current = c;
  const next = sorted.find((c) => c.minHours > h && c.minHours > 0) ?? null;
  const readyModel = current ? (modelFor(current.id, weekKey, war)?.id ?? null) : null;
  if (!next) {
    return {
      current,
      next: null,
      targetModel: readyModel,
      targetSize: current?.size ?? 0,
      readyModel: null,
      pieces: 1,
      piecesDone: 1,
      pieceFrac: 1,
      parts: BUILD_PARTS,
      msToNextPiece: 0,
      msToNextClass: 0,
    };
  }
  const lo = current?.minHours ?? 0;
  const span = Math.max(0.01, next.minHours - lo);
  const pieces = Math.max(1, Math.round(span));
  const per = span / pieces;
  const done = Math.max(0, h - lo);
  const piecesDone = Math.min(pieces, Math.floor(done / per + 1e-9));
  const pieceFrac = Math.min(1, (done - piecesDone * per) / per);
  return {
    current,
    next,
    targetModel: modelFor(next.id, weekKey, war)?.id ?? null,
    targetSize: next.size,
    readyModel,
    pieces,
    piecesDone,
    pieceFrac,
    parts: Math.min(BUILD_PARTS - 1, Math.floor((piecesDone / pieces) * BUILD_PARTS)),
    msToNextPiece: Math.max(0, ((piecesDone + 1) * per - done) * H),
    msToNextClass: Math.max(0, (next.minHours - h) * H),
  };
}
