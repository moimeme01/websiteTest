/**
 * AIRLINES AND LIVERIES
 * ---------------------
 * Every plane gets an operator (an airline, a flying club or a cargo company)
 * and a registration. Both are picked from the week, so the same week always
 * keeps the same paint job and the same tail number.
 *
 * All names are made up. Colours are hex strings:
 *  - body: upper fuselage, belly: lower fuselage
 *  - stripe / stripe2: the two cheatlines along the windows
 *  - fin: tail colour, logo: the mark painted on the tail
 *  - text: colour of the name painted on the fuselage
 *  - logo: a picture of config/stickers.ts
 *
 * Copy an entry and change the values to add your own.
 */

import { pickForWeek } from "./plane-models";
import { branchStyle, type WarTag } from "@/lib/war";
import { lookOf, splitSeed, type OwnPaint } from "@/lib/paint";

export type Airline = {
  id: string;
  name: string;
  /** Short name painted on the fuselage (keep it under 12 letters). */
  short: string;
  kind: "airline" | "club" | "cargo" | "military";
  colors: { body: string; belly: string; stripe: string; stripe2: string; fin: string; logo: string; text: string };
  logo: string;
};

export const AIRLINES: Airline[] = [
  // Airlines: turboprops, regional jets, airliners, jumbos
  { id: "skylark", name: "Skylark Air", short: "SKYLARK", kind: "airline", logo: "swallow", colors: { body: "#f6f6f2", belly: "#dfe3e8", stripe: "#1f4e9c", stripe2: "#58a6e0", fin: "#1f4e9c", logo: "#ffffff", text: "#1f4e9c" } },
  { id: "ardenne", name: "Ardenne Aero", short: "ARDENNE", kind: "airline", logo: "gem", colors: { body: "#f6f6f2", belly: "#2d5a3a", stripe: "#2d5a3a", stripe2: "#c9a227", fin: "#2d5a3a", logo: "#c9a227", text: "#2d5a3a" } },
  { id: "coral", name: "Coral Wings", short: "CORAL", kind: "airline", logo: "sun", colors: { body: "#fbfbf8", belly: "#fbfbf8", stripe: "#e2574c", stripe2: "#f4a259", fin: "#e2574c", logo: "#ffffff", text: "#e2574c" } },
  { id: "nordlys", name: "Nordlys Air", short: "NORDLYS", kind: "airline", logo: "star", colors: { body: "#f4f6f8", belly: "#1b2a49", stripe: "#1b2a49", stripe2: "#3fb8a0", fin: "#1b2a49", logo: "#3fb8a0", text: "#1b2a49" } },
  { id: "lumen", name: "Lumen Airlines", short: "LUMEN", kind: "airline", logo: "moon", colors: { body: "#ffffff", belly: "#c7ccd3", stripe: "#7a2f8f", stripe2: "#e7b416", fin: "#7a2f8f", logo: "#e7b416", text: "#7a2f8f" } },
  { id: "brabant", name: "Brabant Air", short: "BRABANT", kind: "airline", logo: "shield", colors: { body: "#f6f6f2", belly: "#f6f6f2", stripe: "#c8372d", stripe2: "#1d1d1b", fin: "#c8372d", logo: "#f4c430", text: "#1d1d1b" } },
  { id: "sunpeak", name: "Sunpeak", short: "SUNPEAK", kind: "airline", logo: "sun", colors: { body: "#fff8ec", belly: "#f08a24", stripe: "#f08a24", stripe2: "#ffd23f", fin: "#f08a24", logo: "#ffd23f", text: "#c4561a" } },
  { id: "meuse", name: "Meuse Express", short: "MEUSE", kind: "airline", logo: "wave", colors: { body: "#eef3f7", belly: "#4fa3d1", stripe: "#0f5f8c", stripe2: "#4fa3d1", fin: "#0f5f8c", logo: "#ffffff", text: "#0f5f8c" } },
  // Cargo: used by freighters
  { id: "polaris", name: "Polaris Cargo", short: "POLARIS", kind: "cargo", logo: "star", colors: { body: "#8a9099", belly: "#5d636b", stripe: "#f4c430", stripe2: "#1d1d1b", fin: "#f4c430", logo: "#1d1d1b", text: "#f4c430" } },
  { id: "hexa", name: "Hexa Freight", short: "HEXA", kind: "cargo", logo: "gem", colors: { body: "#f2f2ee", belly: "#a3281c", stripe: "#a3281c", stripe2: "#1d1d1b", fin: "#a3281c", logo: "#ffffff", text: "#a3281c" } },
  // Flying clubs: small piston planes (they keep the model's own colours)
  { id: "aeroclub", name: "Louvain Aero Club", short: "AERO CLUB", kind: "club", logo: "wings", colors: { body: "", belly: "", stripe: "", stripe2: "", fin: "", logo: "#ffffff", text: "#1d1d1b" } },
  { id: "flightschool", name: "Wavre Flight School", short: "SCHOOL", kind: "club", logo: "compass", colors: { body: "", belly: "", stripe: "", stripe2: "", fin: "", logo: "#ffffff", text: "#1d1d1b" } },
];

/** Registration prefix painted on every plane (OO- is Belgium). */
export const REGISTRATION_PREFIX = "OO-";

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Livery = {
  airline: Airline;
  registration: string;
  colors: Airline["colors"];
  /** War mode: roundels, camouflage and the branch the plane flies for. */
  /** A paint chosen in the paint shop: lib/skin.ts draws it. */
  skin?: OwnPaint;
  mil?: { country: string; branch: string; roundel: [string, string, string]; /** The flag on the fin has horizontal stripes. */ flat: boolean; camo: string; mark: string; kind: string };
};

/** Paint of a military plane: the branch's camouflage, your country's roundel and a serial number. */
export function militaryLivery(seed: string, model: { id: string }, war: WarTag | null | undefined): Livery {
  const branch = war?.branch ?? "Air Force";
  const country = war?.country ?? "Belgium";
  const roundel = war?.colors ?? ["#1d1d1b", "#f4c430", "#c8372d"];
  const st = branchStyle(branch);
  const short = country.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 10) || "AIR ARM";
  const airline: Airline = {
    id: `mil-${st.kind}`,
    name: `${country} ${branch}`,
    short,
    kind: "military",
    logo: "circle",
    colors: { body: st.body, belly: st.belly, stripe: st.mark, stripe2: st.camo, fin: st.body, logo: roundel[1], text: st.mark },
  };
  const h = hash(`ser|${seed}|${model.id}`);
  const letters = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const serial = `${letters[h % letters.length]}${letters[Math.floor(h / 23) % letters.length]}-${String(10 + (Math.floor(h / 529) % 90))}`;
  return { airline, registration: serial, colors: airline.colors, mil: { country, branch, roundel, flat: war?.stripes === "h", camo: st.camo, mark: st.mark, kind: st.kind } };
}

/**
 * Paint job for a week's plane. `seed` is usually the week key (yyyy-mm-dd), with
 * the paint its owner chose behind it, if any (lib/paint.ts).
 * Small planes fly for a club and keep their model colours; freighters get a
 * cargo company; everything else gets an airline.
 */
export function liveryFor(key: string, model: { id: string; windows?: boolean; military?: boolean; holiday?: "winter" | "summer"; engines: { kind: string }; colors: { body: string; belly: string; stripe: string; fin: string } }, war?: WarTag | null): Livery {
  const { base: seed, paint } = splitSeed(key);
  if (model.military) return militaryLivery(seed, model, war);
  const h = hash(`${seed}|${model.id}`);
  const small = model.engines.kind === "nose-prop";
  if (model.holiday) {
    const { body, belly, stripe, fin } = model.colors;
    const winter = model.holiday === "winter";
    const colors = { body, belly, stripe, stripe2: winter ? "#ffffff" : "#f4b93e", fin, logo: "#ffffff", text: winter ? "#ffffff" : stripe };
    return { airline: { id: `holiday-${model.holiday}`, name: winter ? "Polar Gifts" : "Lagoon Air", short: winter ? "GIFTS" : "LAGOON", kind: "airline", logo: winter ? "star" : "swallow", colors }, registration: `${REGISTRATION_PREFIX}${winter ? "XMAS" : "SEA"}`, colors };
  }
  const cargo = model.windows === false && !small;
  const pool = AIRLINES.filter((a) => (small ? a.kind === "club" : cargo ? a.kind === "cargo" : a.kind === "airline"));
  // Rotate operators week by week (no airline twice in a row), see pickForWeek.
  const airline = pool[pickForWeek(pool.length, seed, `airline|${small ? "c" : cargo ? "f" : "a"}`)] ?? pool[h % pool.length];
  const letters = "ABCDEFGHIJKLMNOPRSTUVWXYZ";
  let r = hash(`reg|${seed}|${model.id}`);
  let reg = "";
  for (let i = 0; i < 3; i++) {
    reg += letters[r % letters.length];
    r = Math.floor(r / letters.length);
  }
  if (paint) {
    const skin = lookOf(paint);
    const { name } = skin;
    const tail = skin.stickers.findLast((q) => q.p === "tail");
    const colors = { body: skin.body.c, belly: skin.belly.c, stripe: skin.stripe.c, stripe2: skin.stripe.c2, fin: skin.tail.c, logo: tail?.c[0] ?? skin.tail.c, text: skin.title?.c ?? skin.tail.c };
    const plain = name.normalize("NFD").replace(/[^a-zA-Z0-9 .+-]/g, "");
    return { airline: { id: "chosen", name, short: (plain.length > 12 ? plain.split(" ")[0] : plain).toUpperCase() || "AIR", kind: "airline", logo: "star", colors }, registration: REGISTRATION_PREFIX + reg, colors, skin };
  }
  const colors =
    airline.kind === "club"
      ? { body: model.colors.body, belly: model.colors.belly, stripe: model.colors.stripe, stripe2: model.colors.stripe, fin: model.colors.fin, logo: airline.colors.logo, text: model.colors.stripe }
      : airline.colors;
  return { airline, registration: REGISTRATION_PREFIX + reg, colors };
}
