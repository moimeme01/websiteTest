/**
 * PLANE MODELS
 * ------------
 * Every plane class (see `planes.ts`) has 5 models. Each week picks one of
 * its class's models at random (always the same one for the same week), so
 * your airport fills with different planes.
 *
 * All sizes are in "island units" (the island is 340 × 175). Rough guide:
 *   level 1 ≈ 7 long, level 2 ≈ 10, level 3 ≈ 12, level 4 ≈ 15, level 5 ≈ 18.
 *
 * Fields:
 *  - length / width / height: the fuselage.
 *  - wing.pos: where the wing root starts, as a fraction of the length from the nose.
 *  - wing.span: HALF wingspan. wing.chord: wing depth at the root.
 *  - wing.sweep: how far back the tip sits (0 = straight, 0.6 = jet airliner).
 *  - wing.mount: "low" or "high". biplane: adds a second wing. winglets: small tips.
 *  - engines.kind: "nose-prop" | "wing-prop" | "wing-jet" | "rear-jet"
 *    (count: how many; a rear-jet with 3 adds one on top of the tail).
 *  - tail: "low" (classic) or "t" (T-tail, stabiliser on top of the fin).
 *  - hump: 747-style upper deck, as a fraction of the length (0 = none).
 *  - doubleDeck: A380-style full-length upper deck (two rows of windows and doors).
 *  - colors: body (top), belly, stripe (window line), fin, engine (optional).
 *
 * Copy a model and change the numbers to make your own.
 */

export type PlaneModel = {
  id: string;
  name: string;
  length: number;
  width: number;
  height: number;
  wing: { pos: number; span: number; chord: number; sweep: number; mount: "low" | "high"; biplane?: boolean; winglets?: boolean };
  engines: { kind: "nose-prop" | "wing-prop" | "wing-jet" | "rear-jet" | "internal"; count: number };
  /** "twin": two fins (fighters); "delta": fin only, no tailplane. */
  tail: "low" | "t" | "twin" | "delta";
  hump?: number;
  /** War mode only (see lib/war.ts): military paint, uniforms, no passengers. */
  military?: boolean;
  /** Fighter / jet trainer body: long pointed nose, flat tail with nozzles. */
  fighter?: boolean;
  /** Bubble canopy over the cockpit (trainers, fighters). */
  canopy?: boolean;
  /** Radar dome on struts above the body (early warning). */
  rotodome?: boolean;
  /** Rear cargo ramp under an upswept tail (military transports). */
  ramp?: boolean;
  /** Only for holiday weeks without study (see lib/holiday.ts): "winter" wears a gift bow, "summer" stands on floats. */
  holiday?: "winter" | "summer";
  doubleDeck?: boolean;
  windows?: boolean;
  colors: { body: string; belly: string; stripe: string; fin: string; engine?: string };
};

export const PLANE_MODELS: Record<string, PlaneModel[]> = {
  /* ---------- Level 1: small piston planes ---------- */
  bush: [
    {
      id: "cub",
      name: "Cub (Piper-style high wing)",
      length: 6.4, width: 1.2, height: 1.3,
      wing: { pos: 0.22, span: 5.6, chord: 1.6, sweep: 0, mount: "high" },
      engines: { kind: "nose-prop", count: 1 },
      tail: "low", windows: false,
      colors: { body: "#f4c430", belly: "#f4c430", stripe: "#1d1d1b", fin: "#f4c430" },
    },
    {
      id: "tourer",
      name: "Tourer (Cherokee-style low wing)",
      length: 6.8, width: 1.3, height: 1.2,
      wing: { pos: 0.3, span: 5.2, chord: 1.6, sweep: 0, mount: "low" },
      engines: { kind: "nose-prop", count: 1 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#c8372d", stripe: "#c8372d", fin: "#c8372d" },
    },
    {
      id: "skyhopper",
      name: "Skyhopper (Cessna-style high wing)",
      length: 7, width: 1.3, height: 1.4,
      wing: { pos: 0.25, span: 5.8, chord: 1.5, sweep: 0, mount: "high" },
      engines: { kind: "nose-prop", count: 1 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#f5f5f0", stripe: "#2b5ea8", fin: "#2b5ea8" },
    },
    {
      id: "arrow",
      name: "Arrow (T-tail sport plane)",
      length: 7.2, width: 1.2, height: 1.2,
      wing: { pos: 0.32, span: 5, chord: 1.5, sweep: 0.05, mount: "low" },
      engines: { kind: "nose-prop", count: 1 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#2f9e62", stripe: "#2f9e62", fin: "#2f9e62" },
    },
    {
      id: "biplane",
      name: "Stunt biplane",
      length: 6.2, width: 1.2, height: 1.3,
      wing: { pos: 0.2, span: 4.8, chord: 1.5, sweep: 0, mount: "low", biplane: true },
      engines: { kind: "nose-prop", count: 1 },
      tail: "low", windows: false,
      colors: { body: "#c8372d", belly: "#c8372d", stripe: "#f5f5f0", fin: "#f5f5f0" },
    },
  ],

  /* ---------- Level 2: twin turboprops ---------- */
  turboprop: [
    {
      id: "islander",
      name: "Islander (high-wing commuter)",
      length: 9, width: 1.6, height: 1.7,
      wing: { pos: 0.3, span: 7, chord: 1.8, sweep: 0, mount: "high" },
      engines: { kind: "wing-prop", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#f5f5f0", stripe: "#e07a2c", fin: "#e07a2c" },
    },
    {
      id: "atr",
      name: "Hopper 70 (ATR-style)",
      length: 10.4, width: 1.8, height: 1.9,
      wing: { pos: 0.36, span: 7.6, chord: 1.8, sweep: 0, mount: "high" },
      engines: { kind: "wing-prop", count: 2 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#d7dbe0", stripe: "#2b5ea8", fin: "#2b5ea8" },
    },
    {
      id: "dash",
      name: "Dash Q (long high wing)",
      length: 10.8, width: 1.8, height: 1.9,
      wing: { pos: 0.34, span: 8.2, chord: 1.7, sweep: 0, mount: "high" },
      engines: { kind: "wing-prop", count: 2 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#7a2f8f", stripe: "#7a2f8f", fin: "#7a2f8f" },
    },
    {
      id: "kingair",
      name: "Crown Air (low-wing business twin)",
      length: 8.8, width: 1.5, height: 1.6,
      wing: { pos: 0.34, span: 6.4, chord: 1.8, sweep: 0.05, mount: "low" },
      engines: { kind: "wing-prop", count: 2 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#1d3557", stripe: "#c9a227", fin: "#1d3557" },
    },
    {
      id: "saab",
      name: "Nordic 340 (low-wing regional)",
      length: 9.8, width: 1.7, height: 1.8,
      wing: { pos: 0.36, span: 7, chord: 1.8, sweep: 0.03, mount: "low" },
      engines: { kind: "wing-prop", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#f5f5f0", stripe: "#2f9e62", fin: "#2f9e62" },
    },
  ],

  /* ---------- Level 3: regional jets ---------- */
  regional: [
    {
      id: "crj",
      name: "City Jet 700 (rear engines, T-tail)",
      length: 12, width: 1.8, height: 1.9,
      wing: { pos: 0.4, span: 7, chord: 2.2, sweep: 0.45, mount: "low", winglets: true },
      engines: { kind: "rear-jet", count: 2 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#d7dbe0", stripe: "#c8372d", fin: "#c8372d" },
    },
    {
      id: "ejet",
      name: "E-Jet 175 (engines under the wing)",
      length: 12.4, width: 2, height: 2,
      wing: { pos: 0.38, span: 7.4, chord: 2.4, sweep: 0.45, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#2b5ea8", stripe: "#2b5ea8", fin: "#2b5ea8" },
    },
    {
      id: "jumbolino",
      name: "Whisper 146 (four engines, high wing)",
      length: 12, width: 2.1, height: 2.1,
      wing: { pos: 0.38, span: 7.6, chord: 2.4, sweep: 0.3, mount: "high" },
      engines: { kind: "wing-jet", count: 4 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#f5f5f0", stripe: "#e07a2c", fin: "#e07a2c" },
    },
    {
      id: "fokker",
      name: "Fellow 100 (rear engines, slim)",
      length: 12.6, width: 1.9, height: 2,
      wing: { pos: 0.4, span: 7.2, chord: 2.2, sweep: 0.35, mount: "low" },
      engines: { kind: "rear-jet", count: 2 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#1d3557", stripe: "#1d3557", fin: "#4fa3d1" },
    },
    {
      id: "superjet",
      name: "Steppe 100 (modern regional)",
      length: 12.8, width: 2, height: 2,
      wing: { pos: 0.4, span: 7.6, chord: 2.4, sweep: 0.5, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#f5f5f0", stripe: "#7a2f8f", fin: "#c9a227" },
    },
  ],

  /* ---------- Level 4: airliners ---------- */
  airliner: [
    {
      id: "a320",
      name: "Narrowbody 320 (classic twin)",
      length: 14.6, width: 2.2, height: 2.2,
      wing: { pos: 0.38, span: 8.4, chord: 3, sweep: 0.55, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#2b5ea8", stripe: "#2b5ea8", fin: "#2b5ea8" },
    },
    {
      id: "b737",
      name: "Series 737 (short-hop twin)",
      length: 14.2, width: 2.2, height: 2.2,
      wing: { pos: 0.38, span: 8.2, chord: 3, sweep: 0.55, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#f4c430", stripe: "#e07a2c", fin: "#e07a2c" },
    },
    {
      id: "b757",
      name: "Stretch 757 (long and slim)",
      length: 16, width: 2.2, height: 2.3,
      wing: { pos: 0.36, span: 8.6, chord: 3, sweep: 0.55, mount: "low" },
      engines: { kind: "wing-jet", count: 2 },
      tail: "low",
      colors: { body: "#f5f5f0", belly: "#c8372d", stripe: "#c8372d", fin: "#1d1d1b" },
    },
    {
      id: "trijet",
      name: "Trijet 727 (three tail engines)",
      length: 15, width: 2.2, height: 2.3,
      wing: { pos: 0.36, span: 8, chord: 3, sweep: 0.6, mount: "low" },
      engines: { kind: "rear-jet", count: 3 },
      tail: "t",
      colors: { body: "#f5f5f0", belly: "#b8bcc2", stripe: "#2f9e62", fin: "#2f9e62" },
    },
    {
      id: "md80",
      name: "Cigar 80 (rear twin, long nose)",
      length: 15.6, width: 2.1, height: 2.2,
      wing: { pos: 0.42, span: 7.8, chord: 2.8, sweep: 0.5, mount: "low" },
      engines: { kind: "rear-jet", count: 2 },
      tail: "t",
      colors: { body: "#e8e6df", belly: "#7a2f8f", stripe: "#7a2f8f", fin: "#7a2f8f" },
    },
  ],

  /* ---------- Level 5: jumbo jets (747 family and the A380 double-decker) ---------- */
  jumbo: [
    {
      id: "747-100",
      name: "747 Classic (short hump)",
      length: 17.6, width: 2.9, height: 2.9,
      wing: { pos: 0.34, span: 10, chord: 4, sweep: 0.6, mount: "low" },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", hump: 0.22,
      colors: { body: "#f5f5f0", belly: "#b8bcc2", stripe: "#2b5ea8", fin: "#2b5ea8" },
    },
    {
      id: "747-400",
      name: "747-400 (long hump, winglets)",
      length: 18, width: 2.9, height: 2.9,
      wing: { pos: 0.34, span: 10.6, chord: 4, sweep: 0.6, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", hump: 0.32,
      colors: { body: "#f5f5f0", belly: "#1d3557", stripe: "#c9a227", fin: "#1d3557" },
    },
    {
      id: "747-8",
      name: "747-8 (stretched)",
      length: 19, width: 2.9, height: 2.9,
      wing: { pos: 0.35, span: 10.8, chord: 4.2, sweep: 0.62, mount: "low" },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", hump: 0.34,
      colors: { body: "#f5f5f0", belly: "#e07a2c", stripe: "#e07a2c", fin: "#c8372d" },
    },
    {
      id: "747sp",
      name: "747SP (short body)",
      length: 15.8, width: 2.9, height: 2.9,
      wing: { pos: 0.32, span: 10, chord: 4, sweep: 0.6, mount: "low" },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", hump: 0.3,
      colors: { body: "#f5f5f0", belly: "#2f9e62", stripe: "#2f9e62", fin: "#2f9e62" },
    },
    {
      id: "747f",
      name: "747 Freighter (no windows)",
      length: 18, width: 2.9, height: 2.9,
      wing: { pos: 0.34, span: 10.6, chord: 4, sweep: 0.6, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", hump: 0.2, windows: false,
      colors: { body: "#8a9099", belly: "#5d636b", stripe: "#f4c430", fin: "#f4c430" },
    },
    {
      id: "a380",
      name: "Double Decker 380 (two full decks)",
      length: 20.4, width: 3.3, height: 4.1,
      wing: { pos: 0.34, span: 12.2, chord: 5.4, sweep: 0.55, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", doubleDeck: true,
      colors: { body: "#f5f5f0", belly: "#1d3557", stripe: "#1d3557", fin: "#1d3557" },
    },
    {
      id: "a380plus",
      name: "Double Decker 380+ (big winglets)",
      length: 20.4, width: 3.3, height: 4.1,
      wing: { pos: 0.34, span: 12.6, chord: 5.4, sweep: 0.55, mount: "low", winglets: true },
      engines: { kind: "wing-jet", count: 4 },
      tail: "low", doubleDeck: true,
      colors: { body: "#f5f5f0", belly: "#c8372d", stripe: "#c8372d", fin: "#c8372d" },
    },
  ],
};

/* ---------- War mode: military planes, same levels, same detail ---------- */
const MIL = { body: "#8d969e", belly: "#b4bbc1", stripe: "#2a3138", fin: "#737c85" };

/** Military models used during a blocus (war mode), by class. Paint comes from the army branch. */
export const WAR_MODELS: Record<string, PlaneModel[]> = {
  /* ---------- Level 1: trainers and liaison planes ---------- */
  bush: [
    { id: "m-trainer", name: "Primary trainer (tandem, canopy)", length: 6.8, width: 1.1, height: 1.1, wing: { pos: 0.3, span: 4.8, chord: 1.5, sweep: 0.05, mount: "low" }, engines: { kind: "nose-prop", count: 1 }, tail: "low", canopy: true, military: true, colors: MIL },
    { id: "m-liaison", name: "Liaison spotter (high wing)", length: 6.6, width: 1.2, height: 1.3, wing: { pos: 0.24, span: 5.8, chord: 1.5, sweep: 0, mount: "high" }, engines: { kind: "nose-prop", count: 1 }, tail: "low", military: true, colors: MIL },
    { id: "m-tucano", name: "Turboprop trainer (Tucano-style)", length: 7.6, width: 1.2, height: 1.25, wing: { pos: 0.34, span: 5.2, chord: 1.6, sweep: 0.08, mount: "low" }, engines: { kind: "nose-prop", count: 1 }, tail: "low", canopy: true, military: true, colors: MIL },
    { id: "m-attack", name: "Light attack (armed turboprop)", length: 8.0, width: 1.3, height: 1.3, wing: { pos: 0.34, span: 5.6, chord: 1.7, sweep: 0.1, mount: "low" }, engines: { kind: "nose-prop", count: 1 }, tail: "low", canopy: true, military: true, colors: MIL },
    { id: "m-stol", name: "Utility STOL (Porter-style)", length: 7.2, width: 1.4, height: 1.5, wing: { pos: 0.26, span: 6.2, chord: 1.6, sweep: 0, mount: "high" }, engines: { kind: "nose-prop", count: 1 }, tail: "low", military: true, colors: MIL },
  ],
  /* ---------- Level 2: tactical transports and patrol planes ---------- */
  turboprop: [
    { id: "m-hercules", name: "Tactical airlifter (Hercules-style)", length: 11.5, width: 2.2, height: 2.2, wing: { pos: 0.36, span: 8.6, chord: 2.2, sweep: 0.02, mount: "high" }, engines: { kind: "wing-prop", count: 4 }, tail: "low", ramp: true, windows: false, military: true, colors: MIL },
    { id: "m-casa", name: "Light transport (twin, rear ramp)", length: 10.6, width: 1.9, height: 1.9, wing: { pos: 0.36, span: 7.6, chord: 1.8, sweep: 0.03, mount: "high" }, engines: { kind: "wing-prop", count: 2 }, tail: "low", ramp: true, military: true, colors: MIL },
    { id: "m-orion", name: "Maritime patrol (Orion-style)", length: 12, width: 2, height: 2, wing: { pos: 0.36, span: 8, chord: 2.2, sweep: 0.04, mount: "low" }, engines: { kind: "wing-prop", count: 4 }, tail: "low", military: true, colors: MIL },
    { id: "m-caribou", name: "STOL airlifter (Caribou-style)", length: 10, width: 2, height: 2, wing: { pos: 0.34, span: 8.2, chord: 2, sweep: 0, mount: "high" }, engines: { kind: "wing-prop", count: 2 }, tail: "t", ramp: true, windows: false, military: true, colors: MIL },
    { id: "m-isr", name: "Surveillance twin (ISR, T-tail)", length: 9.6, width: 1.6, height: 1.7, wing: { pos: 0.38, span: 6.8, chord: 1.7, sweep: 0.05, mount: "low" }, engines: { kind: "wing-prop", count: 2 }, tail: "t", military: true, colors: MIL },
  ],
  /* ---------- Level 3: jet trainers and fighters ---------- */
  regional: [
    { id: "m-hawk", name: "Jet trainer (Hawk-style)", length: 10, width: 1.3, height: 1.35, wing: { pos: 0.4, span: 4.6, chord: 2.4, sweep: 0.45, mount: "low" }, engines: { kind: "internal", count: 1 }, tail: "low", fighter: true, canopy: true, military: true, colors: MIL },
    { id: "m-viper", name: "Multirole fighter (Viper-style)", length: 11, width: 1.4, height: 1.4, wing: { pos: 0.42, span: 4.4, chord: 3.4, sweep: 0.85, mount: "low" }, engines: { kind: "internal", count: 1 }, tail: "low", fighter: true, canopy: true, military: true, colors: MIL },
    { id: "m-eagle", name: "Air superiority fighter (twin tail)", length: 12.5, width: 1.9, height: 1.5, wing: { pos: 0.44, span: 5.4, chord: 3.8, sweep: 0.8, mount: "low" }, engines: { kind: "internal", count: 2 }, tail: "twin", fighter: true, canopy: true, military: true, colors: MIL },
    { id: "m-hornet", name: "Carrier fighter (twin tail)", length: 12, width: 1.7, height: 1.45, wing: { pos: 0.44, span: 5.2, chord: 3.4, sweep: 0.65, mount: "low" }, engines: { kind: "internal", count: 2 }, tail: "twin", fighter: true, canopy: true, military: true, colors: MIL },
    { id: "m-delta", name: "Delta fighter (canard style)", length: 11.5, width: 1.6, height: 1.45, wing: { pos: 0.46, span: 4.6, chord: 5, sweep: 1.0, mount: "low" }, engines: { kind: "internal", count: 2 }, tail: "delta", fighter: true, canopy: true, military: true, colors: MIL },
  ],
  /* ---------- Level 4: early warning, tankers, airlifters, bombers ---------- */
  airliner: [
    { id: "m-awacs", name: "Early warning (radar dome)", length: 15, width: 2.2, height: 2.2, wing: { pos: 0.38, span: 8.6, chord: 3.2, sweep: 0.6, mount: "low" }, engines: { kind: "wing-jet", count: 4 }, tail: "low", rotodome: true, windows: false, military: true, colors: MIL },
    { id: "m-tanker", name: "Air refuelling tanker", length: 15.4, width: 2.3, height: 2.3, wing: { pos: 0.38, span: 8.8, chord: 3.2, sweep: 0.55, mount: "low", winglets: true }, engines: { kind: "wing-jet", count: 2 }, tail: "low", windows: false, military: true, colors: MIL },
    { id: "m-atlas", name: "Tactical airlifter (four turboprops)", length: 14, width: 2.6, height: 2.5, wing: { pos: 0.36, span: 10, chord: 2.6, sweep: 0.15, mount: "high" }, engines: { kind: "wing-prop", count: 4 }, tail: "t", ramp: true, windows: false, military: true, colors: MIL },
    { id: "m-poseidon", name: "Maritime patrol jet", length: 14.4, width: 2.2, height: 2.2, wing: { pos: 0.38, span: 8.4, chord: 3, sweep: 0.55, mount: "low", winglets: true }, engines: { kind: "wing-jet", count: 2 }, tail: "low", military: true, colors: MIL },
    { id: "m-lancer", name: "Swing-wing bomber", length: 15.5, width: 2, height: 1.7, wing: { pos: 0.36, span: 7, chord: 3.4, sweep: 1.0, mount: "low" }, engines: { kind: "internal", count: 4 }, tail: "low", fighter: true, military: true, colors: MIL },
  ],
  /* ---------- Level 5: strategic airlifters and heavy bombers ---------- */
  jumbo: [
    { id: "m-globemaster", name: "Strategic airlifter (T-tail, four jets)", length: 17, width: 3, height: 3, wing: { pos: 0.36, span: 10.5, chord: 3.8, sweep: 0.45, mount: "high", winglets: true }, engines: { kind: "wing-jet", count: 4 }, tail: "t", ramp: true, windows: false, military: true, colors: MIL },
    { id: "m-galaxy", name: "Giant airlifter (Galaxy-style)", length: 20, width: 3.3, height: 3.3, wing: { pos: 0.36, span: 12, chord: 4.6, sweep: 0.6, mount: "high" }, engines: { kind: "wing-jet", count: 4 }, tail: "t", ramp: true, windows: false, military: true, colors: MIL },
    { id: "m-bomber", name: "Strategic bomber (eight engines)", length: 18, width: 2.2, height: 2.3, wing: { pos: 0.36, span: 12.5, chord: 4, sweep: 0.6, mount: "high" }, engines: { kind: "wing-jet", count: 8 }, tail: "low", windows: false, military: true, colors: MIL },
    { id: "m-command", name: "Airborne command post (jumbo)", length: 19.2, width: 3.1, height: 3.2, wing: { pos: 0.38, span: 11.2, chord: 5, sweep: 0.62, mount: "low" }, engines: { kind: "wing-jet", count: 4 }, tail: "low", hump: 0.24, windows: false, military: true, colors: MIL },
    { id: "m-condor", name: "Heavy airlifter (Condor-style)", length: 20.4, width: 3.4, height: 3.4, wing: { pos: 0.36, span: 12.4, chord: 4.8, sweep: 0.5, mount: "high" }, engines: { kind: "wing-jet", count: 4 }, tail: "low", ramp: true, windows: false, military: true, colors: MIL },
  ],
};

/* ---------- Holidays: one plane per season, for a holiday week without study ---------- */
export const HOLIDAY_MODELS: Record<"winter" | "summer", PlaneModel> = {
  winter: {
    id: "h-gift", name: "Gift express",
    length: 12, width: 2.4, height: 2.3,
    wing: { pos: 0.36, span: 7.4, chord: 2.1, sweep: 0.05, mount: "low" },
    engines: { kind: "wing-prop", count: 2 },
    tail: "low", holiday: "winter",
    colors: { body: "#c9302c", belly: "#f6f1e6", stripe: "#f3c33c", fin: "#2f7d4a", engine: "#f6f1e6" },
  },
  summer: {
    id: "h-seaplane", name: "Lagoon seaplane",
    length: 11.2, width: 1.9, height: 2,
    wing: { pos: 0.34, span: 7.6, chord: 2, sweep: 0, mount: "high" },
    engines: { kind: "wing-prop", count: 2 },
    tail: "low", holiday: "summer",
    colors: { body: "#fbf6ea", belly: "#f4b93e", stripe: "#1f8f9c", fin: "#1f8f9c", engine: "#f4b93e" },
  },
};
/** Class name shown for them. */
export const HOLIDAY_PLANE = "Holiday plane";

/** Weeks since 1970 for a "yyyy-mm-dd" key (null for other seeds). */
export function weekOrdinal(weekKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekKey);
  if (!m) return null;
  return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / (7 * 86_400_000) + 0.5);
}

function hashStr(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * Pick one of `n` items for a week without repeats: consecutive weeks always
 * differ, and any run of n weeks uses every item once before one comes back.
 * The order is shuffled per school year and per `salt`, so it doesn't feel
 * like a fixed loop. Same week + same salt = same pick, every time.
 */
export function pickForWeek(n: number, weekKey: string, salt: string): number {
  if (n <= 1) return 0;
  const ord = weekOrdinal(weekKey);
  if (ord === null) return hashStr(`${weekKey}|${salt}`) % n;
  // Steps coprime with n walk through every item before repeating.
  const steps = Array.from({ length: n - 1 }, (_, i) => i + 1).filter((st) => gcd(st, n) === 1);
  const yearSeed = hashStr(`${salt}|${Math.floor((ord + 17) / 52)}`);
  const step = steps[yearSeed % steps.length];
  const offset = (yearSeed >>> 8) % n;
  return (((offset + ord * step) % n) + n) % n;
}

/** The model a week gets: the same week always gets the same model, and it differs from the weeks around it. */
export function modelFor(classId: string, weekKey: string, war = false): PlaneModel | null {
  const list = (war ? WAR_MODELS : PLANE_MODELS)[classId];
  if (!list?.length) return null;
  return list[pickForWeek(list.length, weekKey, war ? `war|${classId}` : classId)];
}

/** Every model, peace, war and holidays, by id. */
export function findModel(id: string | null | undefined): PlaneModel | null {
  if (!id) return null;
  for (const group of [PLANE_MODELS, WAR_MODELS]) for (const list of Object.values(group)) for (const m of list) if (m.id === id) return m;
  return Object.values(HOLIDAY_MODELS).find((m) => m.id === id) ?? null;
}
