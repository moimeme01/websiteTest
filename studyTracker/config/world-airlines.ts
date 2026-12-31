/**
 * REAL AIRLINES FOR THE PAINT SHOP
 * --------------------------------
 * The 20 biggest airlines of the world by passengers in 2025 (airline groups
 * count once, with their best known airline). The colours follow their real
 * planes. The marks on the tails are the pictures of config/stickers.ts, not
 * the airlines' own logos.
 *
 * Change a colour here and every plane that wears it changes. Keep the ids:
 * they are what the accounts store.
 */
import type { Fill, OwnPaint } from "@/lib/paint";
import { stickerArt } from "./stickers";

export type WorldAirline = { id: string; name: string; paint: OwnPaint };

const WHITE = "#fafaf7";
type More = { wings?: string; engines?: string; title?: string; stripe?: OwnPaint["stripe"]; finish?: OwnPaint["finish"]; size?: number; tail2?: string; /** Bars that go down from the tail over the body. */ sweep?: string[] };
function make(id: string, name: string, [body, belly, stripe, tail]: string[], logo: string, colors: string[], o: More = {}): WorldAirline {
  const art = stickerArt(logo)!;
  const fill = (c: string, c2?: string): Fill => (c2 ? { c, c2, m: "up" } : { c });
  return {
    id,
    name,
    paint: {
      name,
      title: { c: o.title ?? tail, f: 0 },
      finish: o.finish ?? "gloss",
      body: fill(body),
      belly: fill(belly),
      tail: fill(tail, o.tail2),
      wings: fill(o.wings ?? "#d3d6d9"),
      engines: fill(o.engines ?? "#c9ccd1"),
      stripe: o.stripe ?? { id: stripe ? "classic" : "none", c: stripe || WHITE, c2: stripe || WHITE },
      pattern: { id: "none", c: "#1d1d1b", size: 1, strong: 1, on: ["body"], fade: false },
      stickers: [{ a: logo, p: "tail", x: 0.46, y: 0.5, s: o.size ?? 0.5, r: 0, c: art.colors.map((c, i) => colors[i] ?? c), e: 0, m: "both" }],
    },
  };
}

export const WORLD_AIRLINES: WorldAirline[] = [
  make("american", "American Airlines", ["#d5dade", "#c3c9cf", "", "#e8ebee"], "bars", ["#1f4a8f", "#ffffff", "#c8202f"], { title: "#1f3f77", finish: "metal", size: 0.95 }),
  make("ryanair", "Ryanair", [WHITE, "#073590", "#f1c933", "#073590"], "crown", ["#f1c933", "#073590", "#d9a916"]),
  make("delta", "Delta Air Lines", [WHITE, "#10274f", "", "#10274f"], "triangle", ["#e0243f"], { engines: "#10274f" }),
  make("united", "United Airlines", [WHITE, "#a9b0ba", "#0b4bb3", "#0b3a9c"], "globe", ["#0b3a9c", "#5f8fe0"], { tail2: "#2f7fe0", engines: "#0b3a9c" }),
  make("china-southern", "China Southern", [WHITE, "#dfe4ea", "#0a86c8", "#0b5ea8"], "flower", ["#e5202e", "#ffffff", "#a8101c"], { stripe: { id: "classic", c: "#0a86c8", c2: "#e5202e" } }),
  make("southwest", "Southwest Airlines", ["#304cb2", "#304cb2", "", "#d5152e"], "heart", ["#f9b612", "#ffffff"], { title: "#ffffff", engines: "#304cb2", stripe: { id: "slant", c: "#f9b612", c2: "#d5152e" } }),
  make("air-china", "Air China", [WHITE, "#d3d7dc", "#1c4a8c", WHITE], "swallow", ["#e30613", "#e30613", "#e30613"], { title: "#1c4a8c", size: 0.55 }),
  make("china-eastern", "China Eastern", [WHITE, "#eceff2", "", WHITE], "swallow", ["#00227f", "#e50000", "#e50000"], { title: "#00227f", size: 0.62 }),
  make("lufthansa", "Lufthansa", [WHITE, "#e9ecef", "", "#05164d"], "ring", ["#ffffff"], { size: 0.42 }),
  make("indigo", "IndiGo", [WHITE, "#1b2a9b", "", "#1b2a9b"], "jet", ["#ffffff", "#ffffff", "#c9d2ff"], { engines: "#1b2a9b" }),
  make("british", "British Airways", [WHITE, "#13265c", "", "#13265c"], "bars", ["#c8202f", "#ffffff", "#2f56b0"], { engines: "#13265c", size: 0.95 }),
  make("air-france", "Air France", [WHITE, WHITE, "", "#f4f4f0"], "bars", ["#0b1f5c", "#0b1f5c", "#e1000f"], { title: "#0b1f5c", size: 0.95 }),
  make("easyjet", "easyJet", [WHITE, WHITE, "", "#ff6600"], "circle", ["#ffffff"], { engines: "#ff6600", stripe: { id: "swoosh", c: "#ff6600", c2: "#ff6600" }, size: 0.36 }),
  make("turkish", "Turkish Airlines", [WHITE, "#c5cad1", "", "#c8102e"], "swallow", ["#ffffff", "#ffffff", "#ffffff"], { size: 0.55 }),
  make("latam", "LATAM", [WHITE, WHITE, "", "#2a0088"], "gem", ["#ed1650", "#ff6a8f", "#b40d3b"], { stripe: { id: "swoosh", c: "#2a0088", c2: "#ed1650" } }),
  make("hainan", "Hainan Airlines", [WHITE, WHITE, "#c8102e", "#c8102e"], "wings", ["#f5b81c", "#c8102e", "#f5b81c"], { size: 0.62 }),
  make("wizz", "Wizz Air", [WHITE, "#c6007e", "#2b1a78", "#c6007e"], "bolt", ["#ffffff", "#f3b7dc"], { engines: "#c6007e" }),
  make("airasia", "AirAsia", ["#e4101f", WHITE, WHITE, "#e4101f"], "star", ["#ffffff", "#ffd5d8"], { title: "#ffffff", engines: "#e4101f" }),
  make("alaska", "Alaska Airlines", [WHITE, WHITE, "", "#01426a"], "mountain", ["#c4e04a", "#ffffff", "#2f9fd0"], { stripe: { id: "wave", c: "#01426a", c2: "#2f9fd0" } }),
  make("qantas", "Qantas", [WHITE, WHITE, "", "#e40000"], "paw", ["#ffffff", "#ffb3b3"], { size: 0.46 }),
];
