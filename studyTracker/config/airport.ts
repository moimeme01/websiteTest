/**
 * AIRPORT LAYOUT RULES
 * --------------------
 * One island per school year. Each school year has 3 terminals:
 *   T1 = first term, T2 = second term, T3 = summer.
 * Each month inside a terminal's dates gets one round satellite (A, B, C…),
 * and each week gets one gate on the satellite of the month of its Monday.
 *
 * These are the default terminal dates used when a new school year is
 * created. You can change the real dates per year in Settings → Airport.
 * Format: [month (1-12), day].
 */
export const DEFAULT_TERMINALS: { name: string; start: [number, number]; end: [number, number] }[] = [
  { name: "Terminal 1", start: [9, 1], end: [1, 31] },
  { name: "Terminal 2", start: [2, 1], end: [6, 30] },
  { name: "Terminal 3", start: [7, 1], end: [8, 31] },
];

/** A school year starts in this month (September). */
export const SCHOOL_YEAR_START_MONTH = 9;

/** Default goals for a fresh install. */
export const DEFAULT_DAILY_GOAL_MIN = 4 * 60 + 30;
export const DEFAULT_WEEKLY_GOAL_H = 32;
