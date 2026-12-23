/**
 * CALENDAR COLOURS (Analytics)
 * ----------------------------
 * The colour of a day depends on YOUR average, not on your best day:
 * light shades = your average or less, dark shades = more than your average.
 * The average counts only the days you studied, like "Daily average" on the
 * dashboard. Edit the shades or the steps here; the legends follow.
 */

/** A day without any study. */
export const HEAT_NONE = "#e9e9e4";
/** Up to your average, from less to more. */
export const HEAT_BELOW = ["#eea867", "#dc8437"];
/** More than your average, from less to more. */
export const HEAT_ABOVE = ["#b04c14", "#7d2f08", "#461603"];
/** Hours: limits between the five shades, as multiples of your average. Keep the 1. */
const HOUR_STEPS = [0.5, 1, 1.5, 2];

export type HeatStep = { color: string; label: string; above: boolean };
export type HeatScale = { average: number; steps: HeatStep[]; colorOf: (v: number) => string };

const averageOf = (values: number[]) => {
  const on = values.filter((v) => v > 0);
  return on.length ? on.reduce((a, v) => a + v, 0) / on.length : 0;
};

/** Scale for study time. A step goes up to and including its limit. */
export function hoursScale(values: number[], fmt: (ms: number) => string): HeatScale {
  const average = averageOf(values);
  const colors = [...HEAT_BELOW, ...HEAT_ABOVE];
  const limits = HOUR_STEPS.map((r) => r * average);
  const steps = colors.map((color, i) => ({
    color,
    above: i >= HEAT_BELOW.length,
    label: i === 0 ? `up to ${fmt(limits[0])}` : i === limits.length ? `over ${fmt(limits[i - 1])}` : `${fmt(limits[i - 1])} – ${fmt(limits[i])}`,
  }));
  const colorOf = (v: number) => {
    if (v <= 0) return HEAT_NONE;
    const i = limits.findIndex((l) => v <= l);
    return colors[i < 0 ? colors.length - 1 : i];
  };
  return { average, steps: average ? steps : [], colorOf };
}

/** Scale for whole numbers (sessions): each step is a real count, such as 1, 2, 3, 4, 5+. */
export function countScale(values: number[]): HeatScale {
  const average = averageOf(values);
  const top = Math.floor(average); // highest count that is not more than the average
  const mid = Math.floor(top / 2);
  const range = (a: number, b: number) => (a === b ? `${a}` : `${a} – ${b}`);
  const below =
    top <= 1
      ? [{ to: top, color: HEAT_BELOW[1], label: "1" }]
      : [
          { to: mid, color: HEAT_BELOW[0], label: range(1, mid) },
          { to: top, color: HEAT_BELOW[1], label: range(mid + 1, top) },
        ];
  const above = HEAT_ABOVE.map((color, i) => {
    const last = i === HEAT_ABOVE.length - 1;
    return { to: last ? Infinity : top + 1 + i, color, label: `${top + 1 + i}${last ? "+" : ""}` };
  });
  const all = [...below.map((s) => ({ ...s, above: false })), ...above.map((s) => ({ ...s, above: true }))];
  return {
    average,
    steps: average ? all.map(({ color, label, above }) => ({ color, label, above })) : [],
    colorOf: (v) => (v <= 0 ? HEAT_NONE : all.find((s) => v <= s.to)!.color),
  };
}
