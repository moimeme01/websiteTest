/**
 * BLOCUS (WAR) PERIODS
 * --------------------
 * A blocus is the most intense study period of the year (there are about
 * three per year). During one, the airport goes "to war": planes become
 * military planes, crews wear uniforms, and each week flies for a different
 * branch of your own country's army (navy, ground forces, …).
 *
 * Periods are set in Settings → Airport. Pure code: safe on server and client.
 */

/** Vertical (Belgium, France) or horizontal (Germany, Spain). */
export type Stripes = "v" | "h";

export type BlocusPeriod = {
  id: string;
  /** Shown in the app, e.g. "January blocus". */
  name: string;
  /** First and last day (yyyy-mm-dd). A week is at war when any of its days falls inside. */
  start: string;
  end: string;
  /** Your country's name, painted on the planes. */
  country: string;
  /** Flag colours from the pole (or from the top), and the roundel from its edge to its middle (hex). */
  colors: [string, string, string];
  /** How the flag is striped. Not set: vertical. */
  stripes?: Stripes;
  /** Army branches, one per week, in order (they repeat if the period is longer). */
  branches: string[];
};

/** What a week at war flies for. */
export type WarTag = {
  period: string;
  country: string;
  branch: string;
  /** 1-based week inside the period. */
  week: number;
  colors: [string, string, string];
  stripes?: Stripes;
};

/** Monday of the week (yyyy-mm-dd) → war tag, or null in peace time. */
export function warFor(weekKey: string, periods: BlocusPeriod[] | undefined | null): WarTag | null {
  if (!periods?.length) return null;
  const sunday = addDaysKey(weekKey, 6);
  for (const p of periods) {
    // The week is at war when any of its days is inside the period.
    if (!p.start || !p.end || sunday < p.start || weekKey > p.end) continue;
    const firstMonday = mondayOf(p.start);
    const idx = Math.max(0, Math.round((Date.parse(weekKey) - Date.parse(firstMonday)) / (7 * 86_400_000)));
    const branches = p.branches.map((b) => b.trim()).filter(Boolean);
    const branch = branches.length ? branches[idx % branches.length] : "Armed Forces";
    return { period: p.name || "Blocus", country: p.country || "Home", branch, week: idx + 1, colors: p.colors, stripes: p.stripes };
  }
  return null;
}

/**
 * Every period that counts, current list first. `blocusPast` holds the periods
 * taken off the list after they started: their weeks stay military.
 */
export function warPeriods(s: { blocus?: BlocusPeriod[] | null; blocusPast?: BlocusPeriod[] | null }): BlocusPeriod[] {
  return [...(s.blocus ?? []), ...(s.blocusPast ?? [])];
}

/**
 * Called when the list of periods is saved: returns the new `blocusPast`.
 * A started period is kept when it was removed, or when its card was reused
 * for other dates. Changing the dates a bit (still overlapping) is a
 * correction: the new dates simply apply.
 */
export function keepPastPeriods(before: BlocusPeriod[], after: BlocusPeriod[], past: BlocusPeriod[], today: string): BlocusPeriod[] {
  const out = [...past];
  for (const p of before) {
    if (!p.start || !p.end || p.start > today) continue; // never started: nothing to keep
    if (after.some((n) => n.id === p.id && n.start <= p.end && n.end >= p.start)) continue;
    const end = p.end < today ? p.end : today;
    out.push({ ...p, id: `${p.id}-past-${end}`, end });
  }
  return out;
}

function addDaysKey(key: string, n: number) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(key: string) {
  const d = new Date(`${key}T12:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}

export type BranchStyle = {
  kind: "air" | "navy" | "ground" | "marine" | "special";
  /** Camouflage: base, second tone, belly, markings. */
  body: string;
  camo: string;
  belly: string;
  mark: string;
  /** Uniform colour of the crew. */
  uniform: string;
};

/** Paint scheme and uniforms of a branch, guessed from its name (any language). */
export function branchStyle(branch: string): BranchStyle {
  const b = branch.toLowerCase();
  if (/(navy|naval|marine nationale|sea|mer|zee|marina|fleet|flotte)/.test(b)) return { kind: "navy", body: "#5f7183", camo: "#4b5b6b", belly: "#8d9aa6", mark: "#1d2733", uniform: "#2b3a55" };
  if (/(marine|corps|amphib)/.test(b)) return { kind: "marine", body: "#6f7a5a", camo: "#4f5a3e", belly: "#9aa184", mark: "#202418", uniform: "#5a5f3c" };
  if (/(army|ground|land|terre|landmacht|heer|ejército|esercito|infant)/.test(b)) return { kind: "ground", body: "#5d6b3f", camo: "#3e4a2a", belly: "#8e9a6c", mark: "#1d2112", uniform: "#556b2f" };
  if (/(special|commando|forces spéciales|sof|ranger)/.test(b)) return { kind: "special", body: "#3a3d40", camo: "#2a2c2f", belly: "#55595d", mark: "#111214", uniform: "#2f3133" };
  return { kind: "air", body: "#8d969e", camo: "#737c85", belly: "#b4bbc1", mark: "#2a3138", uniform: "#4a5a6a" };
}

/** Default branches offered when you create a period. */
export const DEFAULT_BRANCHES = ["Air Force", "Navy", "Army", "Marines", "Special Forces"];

/** Three blocus periods for a school year (Christmas, Easter, summer). */
export function defaultPeriods(yearStart: number): BlocusPeriod[] {
  const colors: [string, string, string] = ["#1d1d1b", "#f4c430", "#c8372d"];
  return [
    { id: `b${yearStart}-1`, name: "Christmas blocus", start: `${yearStart}-12-14`, end: `${yearStart + 1}-01-24`, country: "Belgium", colors, branches: [...DEFAULT_BRANCHES] },
  ];
}
