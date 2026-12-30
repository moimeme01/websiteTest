/**
 * Makes config/airports.json and public/geo/world.json, the airports and the
 * map of the journey. You only need this to refresh them:
 *
 *   curl -LO https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv
 *   npm pack world-atlas@2 topojson-client@3     (and unpack both)
 *   node scripts/build-airports.mjs airports.csv <world-atlas>/countries-50m.json <topojson-client>/dist/topojson-client.js
 *
 * Airports: OurAirports (public domain). Map: Natural Earth (public domain).
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [csv, atlas, topo] = process.argv.slice(2);
const { feature } = createRequire(import.meta.url)(path.resolve(topo));

const cells = (line) => {
  const out = [];
  let s = "";
  let quoted = false;
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) out.push(s), (s = "");
    else s += c;
  }
  return [...out, s];
};
const [head, ...lines] = fs.readFileSync(csv, "utf8").trim().split("\n");
const H = cells(head);
/** The city people know, where the list names the small town around the airport. */
const CITY = {"ACE": "Lanzarote", "ADB": "Izmir", "ANU": "Antigua", "ATH": "Athens", "AVV": "Melbourne Avalon", "BAH": "Bahrain", "BDJ": "Banjarmasin", "BEM": "Beni Mellal", "BGY": "Bergamo", "BJX": "León", "BNX": "Banja Luka", "BRU": "Brussels", "BSL": "Basel", "BVC": "Boa Vista", "BWA": "Lumbini", "CAY": "Cayenne", "CCK": "Cocos Islands", "CFU": "Corfu", "CGN": "Cologne", "CHQ": "Chania", "COV": "Adana", "CRK": "Clark", "DJE": "Djerba", "DJJ": "Jayapura", "DPS": "Bali", "DSY": "Dara Sakor", "DWC": "Dubai", "DXN": "Noida", "EBL": "Erbil", "ECN": "Nicosia", "EDI": "Edinburgh", "EDO": "Balıkesir", "EFL": "Kefalonia", "EIS": "Tortola", "ENU": "Enugu", "ESM": "Esmeraldas", "EUN": "Laayoune", "EVE": "Harstad-Narvik", "FKB": "Karlsruhe", "FLR": "Florence", "FMO": "Münster", "FRA": "Frankfurt", "FSZ": "Shizuoka", "FUE": "Fuerteventura", "GJL": "Jijel", "GOA": "Genoa", "GOI": "Goa", "GOX": "Goa Mopa", "GRZ": "Graz", "GWD": "Gwadar", "HEA": "Herat", "HHN": "Frankfurt-Hahn", "IAR": "Yaroslavl", "IBR": "Ibaraki", "IKU": "Issyk-Kul", "ILO": "Iloilo", "IOM": "Isle of Man", "IPC": "Easter Island", "ISB": "Islamabad", "JRO": "Kilimanjaro", "JTR": "Santorini", "KCZ": "Kochi", "KGS": "Kos", "KIH": "Kish", "KLU": "Klagenfurt", "KNO": "Medan", "KOA": "Kona", "KOS": "Sihanoukville", "KRK": "Kraków", "KSA": "Kosrae", "KSF": "Kassel", "KUL": "Kuala Lumpur", "KUT": "Kutaisi", "LEJ": "Leipzig", "LIL": "Lille", "LIN": "Milan Linate", "LJU": "Ljubljana", "LLW": "Lilongwe", "LOP": "Lombok", "LPA": "Gran Canaria", "LXA": "Lhasa", "LYS": "Lyon", "MAH": "Menorca", "MAJ": "Majuro", "MCY": "Sunshine Coast", "MFM": "Macau", "MLA": "Malta", "MNI": "Montserrat", "MRS": "Marseille", "MRU": "Mauritius", "MVD": "Montevideo", "MXP": "Milan Malpensa", "MZG": "Penghu", "NAP": "Naples", "NCL": "Newcastle", "NGO": "Nagoya", "NOC": "Knock", "NTL": "Newcastle", "NUM": "Neom", "NYO": "Stockholm Skavsta", "OCS": "Corisco", "OSR": "Ostrava", "OST": "Ostend", "OTP": "Bucharest", "OUD": "Oujda", "OVD": "Asturias", "PAD": "Paderborn", "PIE": "St. Petersburg", "PMV": "Margarita Island", "PQC": "Phu Quoc", "RAR": "Rarotonga", "RIY": "Mukalla", "RMU": "Murcia", "ROP": "Rota", "ROR": "Palau", "RSI": "Red Sea", "RTB": "Roatán", "SAG": "Shirdi", "SAW": "Istanbul Sabiha Gökçen", "SCR": "Sälen", "SCU": "Santiago de Cuba", "SDJ": "Sendai", "SEZ": "Seychelles", "SFS": "Subic Bay", "SHO": "Manzini", "SID": "Sal", "SKP": "Skopje", "SPX": "Giza", "STI": "Santiago de los Caballeros", "SVD": "Saint Vincent", "SZB": "Kuala Lumpur Subang", "TAB": "Tobago", "TIA": "Tirana", "TKK": "Chuuk", "TRN": "Turin", "TRS": "Trieste", "TRW": "Tarawa", "TZL": "Tuzla", "USM": "Koh Samui", "UVF": "Saint Lucia", "UYU": "Uyuni", "VAV": "Vava'u", "VCE": "Venice", "VRA": "Varadero", "VRN": "Verona", "VVO": "Vladivostok", "VXE": "São Vicente", "WLS": "Wallis", "WMI": "Warsaw Modlin", "XNN": "Xining", "YAP": "Yap", "YNY": "Yangyang", "ZAG": "Zagreb"};
const airports = lines
  .map((l) => Object.fromEntries(cells(l).map((v, i) => [H[i], v])))
  .filter((r) => r.type === "large_airport" && r.scheduled_service === "yes" && /^[A-Z]{3}$/.test(r.iata_code) && r.iata_code !== "XXX") // XXX: a joke at the North Pole
  // [code, latitude, longitude, country, city]
  .map((r) => [r.iata_code, +(+r.latitude_deg).toFixed(2), +(+r.longitude_deg).toFixed(2), r.iso_country, CITY[r.iata_code] ?? (r.municipality || r.name).split(/[,(/]/)[0].trim()])
  .sort((a, b) => (a[0] < b[0] ? -1 : 1));

/** Leave out points closer than `d` degrees to the last one kept. */
const thin = (ring, d) => {
  const out = [ring[0]];
  for (const p of ring.slice(1, -1)) if (Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) >= d) out.push(p);
  return out;
};
const area = (r) => Math.abs(r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2);
/** Across the 180° line: keep going instead of jumping to the other side. */
const unroll = (r) => {
  let last = r[0][0];
  return r.map(([x, y]) => {
    while (x - last > 180) x -= 360;
    while (x - last < -180) x += 360;
    last = x;
    return [x, y];
  });
};
const inside = ([x, y], r) => {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
  return on;
};
const world = JSON.parse(fs.readFileSync(atlas));
const countries = feature(world, world.objects.countries).features.flatMap((f) => {
  if (f.properties.name === "Antarctica") return [];
  const rings = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => unroll(p[0])).sort((a, b) => area(b) - area(a));
  // The country code is the one of the airports that stand on it.
  const votes = {};
  for (const a of airports) if (rings.some((r) => inside([a[2], a[1]], r))) votes[a[3]] = (votes[a[3]] ?? 0) + 1;
  // (Kinshasa and Brazzaville stand on two sides of one river, too close for this map.)
  const code = f.properties.name === "Congo" ? "CG" : (Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "");
  const kept = rings.filter((r, i) => i === 0 || area(r) > 0.03).map((r) => thin(r, area(r) > 200 ? 0.22 : 0.09).flatMap(([x, y]) => [Math.round(x * 20) / 20, Math.round(y * 20) / 20])).filter((r) => r.length >= 6);
  return kept.length ? [[code, kept]] : [];
});
// An airport built on the sea, or on an island too small for this map: the nearest land without a code is its country.
for (const a of airports) {
  if (countries.some((c) => c[0] === a[3])) continue;
  let best = null;
  for (const c of countries) if (!c[0]) for (const r of c[1]) for (let i = 0; i < r.length; i += 2) {
    const d = Math.hypot(r[i] - a[2], r[i + 1] - a[1]);
    if (d < 0.8 && (!best || d < best.d)) best = { c, d };
  }
  if (best) best.c[0] = a[3];
}
const root = path.join(import.meta.dirname, "..");
fs.writeFileSync(path.join(root, "config/airports.json"), "[\n" + airports.map((a) => JSON.stringify(a)).join(",\n") + "\n]\n");
fs.mkdirSync(path.join(root, "public/geo"), { recursive: true });
fs.writeFileSync(path.join(root, "public/geo/world.json"), JSON.stringify(countries));
const seen = new Set(countries.map((c) => c[0]));
console.log(airports.length, "airports,", countries.length, "countries. Airports of a country that is not on the map:", [...new Set(airports.map((a) => a[3]))].filter((c) => !seen.has(c)).join(" "));
