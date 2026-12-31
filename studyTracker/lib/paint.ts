/**
 * YOUR PAINT
 * ----------
 * The paint job a user chose for their planes: a real airline
 * (config/world-airlines.ts) or a design of their own, made in the paint shop
 * (components/PaintShop.tsx) and drawn by lib/skin.ts.
 *
 * It counts from the week it was chosen in; planes of older weeks keep what they
 * wore. Army planes and holiday planes have their own paint (config/airlines.ts).
 *
 * Every picture of a plane is made from the `seed` of its week. The paint travels
 * in that seed ("2027-01-04~{…}"), so whoever sees the plane sees its colours:
 * the island, the map, a visit, the friends' zone, the postcard. `seedOf` makes
 * it, `splitSeed` reads it. Pure code: safe on server and client.
 */
import { stickerArt } from "@/config/stickers";
import { WORLD_AIRLINES } from "@/config/world-airlines";

export const PARTS = ["body", "belly", "tail", "wings", "engines"] as const;
export type Part = (typeof PARTS)[number];
export const MIXES = ["along", "up", "slant"] as const;
/** One colour, or a second one that it turns into. */
export type Fill = { c: string; c2?: string; m?: (typeof MIXES)[number] };
export const FINISHES = ["gloss", "matte", "metal", "chrome", "pearl", "glitter"] as const;
export const STRIPES = ["none", "classic", "double", "racing", "swoosh", "zigzag", "slant", "wave"] as const;
export const PATTERNS = ["none", "camo", "tiger", "leopard", "checker", "dots", "stars", "hexagons", "waves", "triangles", "slashes", "drops"] as const;
export const FONTS = ["Bold", "Racing", "Hand", "Typewriter"] as const;

export type Sticker = {
  /** A picture of config/stickers.ts, or "text". */
  a: string;
  /** Where it sticks: body, tail or wings. */
  p: "body" | "tail" | "wings";
  /** Its middle, 0–1: from the nose to the tail (on a wing: from the body to the tip), and from low to high (on a wing: from back to front). */
  x: number;
  y: number;
  /** Size, 1 = as high as that part. */
  s: number;
  /** Turned, in degrees. */
  r: number;
  c: string[];
  /** Edge: none, white or dark. */
  e: 0 | 1 | 2;
  /** On both sides, or only left or right. */
  m: "both" | "left" | "right";
  /** Mirrored. */
  fl?: boolean;
  t?: string;
  f?: number;
};
export type OwnPaint = {
  name: string;
  /** Colour and letters of the name on the body. Null: no name. */
  title: { c: string; f: number } | null;
  finish: (typeof FINISHES)[number];
  body: Fill;
  belly: Fill;
  tail: Fill;
  wings: Fill;
  engines: Fill;
  stripe: { id: (typeof STRIPES)[number]; c: string; c2: string };
  pattern: { id: (typeof PATTERNS)[number]; c: string; size: number; /** 0–1. */ strong: number; on: ("body" | "tail" | "wings")[]; /** It gets lighter towards the nose. */ fade: boolean };
  /** The last one is on top. */
  stickers: Sticker[];
};
/** The id of a real airline, or your own design. */
export type Paint = { airline: string } | OwnPaint;
/** Worn from this Monday (yyyy-mm-dd) on. Null: a random airline every week. */
export type PaintFrom = { from: string; paint: Paint | null };

export const NAME_MAX = 20;
export const TEXT_MAX = 16;
export const MAX_STICKERS = 20;

const letters = (v: unknown, max: number) => String(v ?? "").replace(/[^\p{L}\p{N} .,!?&'’+#*:/-]/gu, "").replace(/\s+/g, " ").trimStart().slice(0, max);
export const planeName = (v: unknown) => letters(v, NAME_MAX);
export const stickerText = (v: unknown) => letters(v, TEXT_MAX);

/** A paint that can be stored and drawn, or null. Friends draw it too, so nothing else may pass. */
export function cleanPaint(v: unknown): Paint | null {
  if (!v || typeof v !== "object") return null;
  if ("airline" in v) return WORLD_AIRLINES.some((a) => a.id === v.airline) ? { airline: String(v.airline) } : null;
  const p = v as Partial<OwnPaint>;
  class Bad extends Error {}
  const colour = (c: unknown) => {
    if (typeof c !== "string" || !/^#[0-9a-f]{6}$/i.test(c)) throw new Bad();
    return c.toLowerCase();
  };
  const one = <T,>(list: readonly T[], x: unknown): T => {
    if (!list.includes(x as T)) throw new Bad();
    return x as T;
  };
  const num = (x: unknown, lo: number, hi: number) => {
    if (typeof x !== "number" || !Number.isFinite(x)) throw new Bad();
    return Math.round(Math.min(hi, Math.max(lo, x)) * 1000) / 1000;
  };
  const fill = (f: Fill | undefined): Fill => (f?.c2 ? { c: colour(f.c), c2: colour(f.c2), m: one(MIXES, f.m ?? "along") } : { c: colour(f?.c) });
  try {
    const name = planeName(p.name).trim();
    if (!name) return null;
    if (!Array.isArray(p.stickers) || p.stickers.length > MAX_STICKERS) return null;
    return {
      name,
      title: p.title ? { c: colour(p.title.c), f: num(p.title.f, 0, FONTS.length - 1) | 0 } : null,
      finish: one(FINISHES, p.finish),
      body: fill(p.body),
      belly: fill(p.belly),
      tail: fill(p.tail),
      wings: fill(p.wings),
      engines: fill(p.engines),
      stripe: { id: one(STRIPES, p.stripe?.id), c: colour(p.stripe?.c), c2: colour(p.stripe?.c2) },
      pattern: { id: one(PATTERNS, p.pattern?.id), c: colour(p.pattern?.c), size: num(p.pattern?.size, 0.4, 2.5), strong: num(p.pattern?.strong, 0.1, 1), on: (["body", "tail", "wings"] as const).filter((x) => p.pattern?.on?.includes?.(x)), fade: !!p.pattern?.fade },
      stickers: p.stickers.map((s): Sticker => {
        const art = s.a === "text" ? null : stickerArt(String(s.a));
        const text = stickerText(s.t).trim();
        if (s.a === "text" ? !text : !art) throw new Bad();
        const colors = Array.isArray(s.c) ? s.c : [];
        return {
          a: s.a,
          p: one(["body", "tail", "wings"] as const, s.p),
          x: num(s.x, 0, 1),
          y: num(s.y, 0, 1),
          s: num(s.s, 0.08, 3),
          r: num(s.r, -180, 180),
          c: art ? art.colors.map((c, i) => colour(colors[i] ?? c)) : [colour(colors[0])],
          e: one([0, 1, 2] as const, s.e),
          m: one(["both", "left", "right"] as const, s.m),
          ...(s.fl ? { fl: true } : {}),
          ...(art ? {} : { t: text, f: num(s.f ?? 0, 0, FONTS.length - 1) | 0 }),
        };
      }),
    };
  } catch (e) {
    if (e instanceof Bad || e instanceof TypeError) return null;
    throw e;
  }
}

/** The paint of a week. */
export function paintOf(week: string, list: PaintFrom[] | undefined): Paint | null {
  let hit: PaintFrom | null = null;
  for (const p of list ?? []) if (p.from <= week && (!hit || p.from >= hit.from)) hit = p;
  return hit?.paint ?? null;
}

/** The list after `paint` was chosen in this week. */
export const withPaint = (list: PaintFrom[], week: string, paint: Paint | null): PaintFrom[] => [...list.filter((p) => p.from < week), { from: week, paint }];

export const seedOf = (week: string, paint: Paint | null) => (paint ? `${week}~${JSON.stringify(paint)}` : week);

const read = new Map<string, { base: string; paint: Paint | null }>();
export function splitSeed(seed: string) {
  const i = seed.indexOf("~");
  if (i < 0) return { base: seed, paint: null };
  let hit = read.get(seed);
  if (!hit) {
    let paint: Paint | null = null;
    try {
      paint = cleanPaint(JSON.parse(seed.slice(i + 1)));
    } catch {
      /* not a paint: the random airline */
    }
    if (read.size > 200) read.clear();
    read.set(seed, (hit = { base: seed.slice(0, i), paint }));
  }
  return hit;
}

/** The planes on an island are too small for the stickers: a lighter seed for the whole year. */
export function smallSeed(seed: string) {
  const { base, paint } = splitSeed(seed);
  return paint && !("airline" in paint) ? seedOf(base, { ...paint, stickers: paint.stickers.filter((s) => s.p === "tail").slice(-1) }) : seed;
}

/** The whole design, whichever kind it is. */
export const lookOf = (paint: Paint): OwnPaint => ("airline" in paint ? (WORLD_AIRLINES.find((w) => w.id === paint.airline) ?? WORLD_AIRLINES[0]).paint : paint);
