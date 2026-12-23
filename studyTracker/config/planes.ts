/**
 * PLANE CLASSES
 * -------------
 * Each week builds ONE plane. Its size depends on how many hours you studied
 * that week (Monday 00:00 → Sunday 23:59).
 *
 * Edit this list to change the steps. Rules:
 *  - Keep it sorted by `minHours`, smallest first.
 *  - The first class should start at 0.
 *  - `size` (1–5) controls how big the pixel plane is drawn on the island.
 *  - A week with 0 hours never gets a plane: it gets the easter egg instead
 *    (see `EMPTY_WEEK` below).
 *
 * The values here are the defaults. You can also override the thresholds
 * from Settings → Airport, without touching the code.
 */
export type PlaneClass = {
  id: string;
  name: string;
  /** Minimum hours in the week to reach this class. */
  minHours: number;
  /** Drawing size on the island, 1 (smallest) to 5 (biggest). */
  size: 1 | 2 | 3 | 4 | 5;
};

export const PLANE_CLASSES: PlaneClass[] = [
  { id: "bush", name: "Bush plane", minHours: 0, size: 1 },
  { id: "turboprop", name: "Turboprop", minHours: 5, size: 2 },
  { id: "regional", name: "Regional jet", minHours: 15, size: 3 },
  { id: "airliner", name: "Airliner", minHours: 25, size: 4 },
  { id: "jumbo", name: "Jumbo jet", minHours: 35, size: 5 },
];

/** What a finished week with no study at all leaves at its gate. */
export const EMPTY_WEEK = {
  id: "wreck",
  name: "Wreck",
  description: "No study this week. Something went wrong at this gate…",
};
