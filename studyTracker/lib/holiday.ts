/**
 * HOLIDAY PERIODS
 * ---------------
 * A week of holidays is a normal week: same gate, same planes, and hours count
 * the same way. Only a holiday week WITHOUT any study is different: instead of
 * an empty gate or a wreck, a plane made only for the holidays stands there.
 * In winter it is the gift express, in summer the seaplane (config/plane-models.ts).
 *
 * Periods are set in Settings → Airport. Pure code: safe on server and client.
 */

export type HolidayPeriod = {
  id: string;
  /** Shown in the app, e.g. "Christmas holidays". */
  name: string;
  /** First and last day (yyyy-mm-dd). A week counts when any of its days falls inside. */
  start: string;
  end: string;
};

export type HolidaySeason = "winter" | "summer";
export type HolidayTag = { period: string; season: HolidaySeason };

/** Summer runs from April to September, winter from October to March (the month most of the week falls in). */
export function seasonOf(weekKey: string): HolidaySeason {
  const thursday = new Date(`${weekKey}T12:00:00Z`);
  thursday.setUTCDate(thursday.getUTCDate() + 3);
  const month = thursday.getUTCMonth();
  return month >= 3 && month <= 8 ? "summer" : "winter";
}

/** Monday of the week (yyyy-mm-dd) → its holiday, or null. */
export function holidayFor(weekKey: string, periods: HolidayPeriod[] | undefined | null): HolidayTag | null {
  if (!periods?.length) return null;
  const sunday = new Date(`${weekKey}T12:00:00Z`);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  const last = sunday.toISOString().slice(0, 10);
  const p = periods.find((q) => q.start && q.end && last >= q.start && weekKey <= q.end);
  return p ? { period: p.name || "Holidays", season: seasonOf(weekKey) } : null;
}
