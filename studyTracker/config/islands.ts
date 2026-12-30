/**
 * The islands. Every account gets one of these shapes when it is created and
 * keeps it. The land always has room for the whole airport of the current
 * terminal; when a new terminal opens, the same island gets bigger.
 *
 * Places are given from the middle of the airport: x and y go from -1 to 1
 * between its edges (more than 1 = outside), sizes are in island units (a
 * terminal is 18 units wide). On screen, x goes down to the right and y goes
 * down to the left, so (-1, -1) is at the top and (1, 1) at the bottom.
 */
export type Spot = [x: number, y: number];
export type IslandShape = {
  name: string;
  /** Grass around the airport, and how ragged the coast is. */
  margin: number;
  rough: number;
  /** Size of the bumps of the coast (small = many little ones). */
  grain?: number;
  /** Extra land: from one spot to another, with a radius at each end. */
  land?: [from: Spot, to: Spot, r0: number, r1: number][];
  /** Water cut into the land, written the same way. It never reaches the airport. */
  bays?: [from: Spot, to: Spot, r0: number, r1: number][];
  /** Small islands around: spot and radius. */
  islets?: [at: Spot, r: number][];
  /** The runway is on its own island, behind a strait with a taxiway bridge. */
  strait?: boolean;
  /** Share of the coast with a beach, 0 to 1. */
  beach: number;
  /** Second runway, from the second terminal on: next to the first one, or across it. */
  second: "parallel" | "cross";
  /** Lakes on the land: spot and radius. */
  lakes?: [at: Spot, r: number][];
  /** Wooden bridges from these islets to the nearest coast. */
  bridges?: Spot[];
  sights?: [kind: "volcano" | "mountain" | "hill" | "lighthouse" | "village" | "pier" | "windmills" | "boat" | "rocks" | "palms", at: Spot][];
  /** Trees: 0 (bare) to 1 (forest). */
  trees: number;
};

export const ISLANDS: IslandShape[] = [
  {
    name: "Crescent Bay", margin: 8, rough: 5, beach: 0.7, second: "parallel", trees: 0.5,
    land: [[[1.0, -0.6], [1.5, 0.55], 22, 9], [[-0.7, 0.9], [0.35, 1.55], 22, 9]],
    islets: [[[1.42, 1.3], 7]],
    sights: [["lighthouse", [1.5, 0.5]], ["boat", [1.25, 1.12]], ["palms", [0.3, 1.52]]],
  },
  {
    name: "Twin Strait", margin: 8, rough: 6, beach: 0.3, second: "parallel", trees: 0.6, strait: true,
    islets: [[[1.35, -0.62], 9], [[-1.3, -0.45], 7]],
    land: [[[-0.6, 0.7], [-1.1, 0.95], 26, 14]],
    sights: [["lighthouse", [1.35, -0.62]], ["boat", [1.3, -0.2]], ["village", [-1.05, 0.9]]],
  },
  {
    name: "Scattered Isles", margin: 6, rough: 7, grain: 22, beach: 0.6, second: "cross", trees: 0.45,
    islets: [[[1.3, 0.2], 13], [[1.42, 0.75], 8], [[1.1, 1.2], 11], [[0.45, 1.38], 14], [[-0.35, 1.3], 8], [[-1.32, 0.5], 12], [[-1.35, -0.25], 7], [[1.25, -0.6], 9]],
    bridges: [[1.3, 0.2], [0.45, 1.38]],
    sights: [["village", [0.45, 1.38]], ["palms", [1.3, 0.2]], ["palms", [1.1, 1.2]], ["boat", [0.85, 1.42]], ["lighthouse", [-1.32, 0.5]]],
  },
  {
    name: "Blue Atoll", margin: 7, rough: 4, beach: 1, second: "parallel", trees: 0.25,
    land: [[[0.7, -0.75], [1.45, -0.35], 12, 8], [[1.45, -0.35], [1.62, 0.35], 8, 7], [[1.62, 0.35], [1.35, 0.95], 7, 8], [[0.3, 1.1], [0.95, 1.28], 12, 7]],
    islets: [[[1.3, 0.3], 6]],
    sights: [["palms", [1.5, -0.2]], ["palms", [1.45, 0.75]], ["palms", [1.3, 0.3]], ["boat", [1.22, 0.62]], ["palms", [0.8, 1.22]]],
  },
  {
    name: "The Hook", margin: 8, rough: 5, beach: 0.45, second: "cross", trees: 0.6,
    land: [[[-0.6, 0.75], [-0.75, 1.35], 24, 14], [[-0.75, 1.35], [-0.1, 1.62], 14, 10], [[-0.1, 1.62], [0.5, 1.5], 10, 7]],
    islets: [[[0.85, 1.36], 5]],
    sights: [["lighthouse", [0.48, 1.5]], ["boat", [0.0, 1.3]], ["village", [-0.72, 1.3]]],
  },
  {
    name: "Volcano Island", margin: 11, rough: 7, beach: 0.2, second: "cross", trees: 0.75,
    land: [[[-0.3, -1.1], [-0.25, -1.62], 40, 42], [[0.7, 0.8], [0.95, 0.95], 26, 16]],
    islets: [[[-1.45, 0.45], 8], [[1.35, -0.7], 7]],
    sights: [["volcano", [-0.25, -1.62]], ["rocks", [1.35, 0.4]], ["palms", [1.0, 0.95]]],
  },
  {
    name: "Fjordland", margin: 27, rough: 8, grain: 20, beach: 0, second: "parallel", trees: 0.9,
    land: [[[-0.3, -1.1], [-0.3, -1.4], 34, 32]],
    bays: [[[1.6, -0.35], [0.95, -0.3], 10, 4], [[1.6, 0.35], [0.9, 0.42], 11, 4], [[1.05, 1.5], [0.72, 0.98], 10, 4], [[0.1, 1.6], [0.2, 0.98], 11, 4], [[-0.75, 1.5], [-0.62, 0.9], 10, 4], [[-1.6, 0.25], [-1.0, 0.2], 10, 4]],
    sights: [["mountain", [-1.2, -0.1]], ["mountain", [-0.3, -1.38]], ["boat", [1.18, 0.38]]],
  },
  {
    name: "Long Boot", margin: 8, rough: 5, beach: 0.4, second: "parallel", trees: 0.55,
    land: [[[0.8, 0.3], [1.55, 0.35], 32, 24], [[1.55, 0.35], [1.7, 0.85], 24, 15], [[1.5, 0.1], [1.45, -0.2], 18, 12]],
    islets: [[[1.72, 1.32], 6]],
    sights: [["windmills", [1.45, 0.25]], ["village", [1.62, 0.72]], ["boat", [1.2, 0.95]]],
  },
  {
    name: "Starfish", margin: 6, rough: 3, beach: 0.85, second: "cross", trees: 0.35,
    land: [[[-0.5, -0.8], [-0.9, -1.45], 24, 6], [[0.6, -0.7], [1.45, -0.95], 24, 6], [[0.8, 0.4], [1.62, 0.6], 26, 6], [[0.2, 0.8], [0.35, 1.68], 26, 6], [[-0.8, 0.4], [-1.55, 0.75], 26, 6]],
    sights: [["lighthouse", [-0.86, -1.38]], ["palms", [1.4, 0.55]], ["palms", [0.32, 1.45]], ["palms", [-1.35, 0.65]], ["palms", [1.25, -0.9]]],
  },
  {
    name: "Old Harbour", margin: 13, rough: 3, beach: 0.1, second: "parallel", trees: 0.45,
    land: [[[-0.8, 0.8], [-0.7, 1.35], 18, 10], [[0.6, 0.85], [0.75, 1.35], 18, 10], [[0.75, 1.35], [0.4, 1.45], 8, 6]],
    sights: [["village", [-0.72, 1.22]], ["pier", [0.0, 1.0]], ["boat", [0.12, 1.32]], ["boat", [-0.3, 1.3]], ["lighthouse", [0.42, 1.45]], ["village", [0.72, 1.2]]],
  },
  {
    name: "Sandbank Keys", margin: 5, rough: 4, beach: 1, second: "parallel", trees: 0.2,
    islets: [[[1.28, -0.4], 8], [[1.36, -0.12], 9], [[1.4, 0.18], 10], [[1.38, 0.48], 9], [[1.28, 0.78], 8], [[1.1, 1.05], 7]],
    land: [[[-0.7, 0.8], [-1.25, 0.95], 16, 7]],
    bridges: [[1.4, 0.18]],
    sights: [["palms", [1.36, -0.12]], ["palms", [1.4, 0.18]], ["palms", [1.38, 0.48]], ["boat", [1.7, 0.4]], ["palms", [1.1, 1.05]]],
  },
  {
    name: "Butterfly", margin: 7, rough: 5, beach: 0.35, second: "cross", trees: 0.65,
    land: [[[-0.7, 0.55], [-1.15, 1.0], 28, 30], [[0.75, -0.45], [1.3, -0.8], 28, 30], [[0.85, 0.35], [1.3, 0.5], 18, 17], [[0.35, 0.9], [0.4, 1.25], 18, 17]],
    sights: [["hill", [1.32, -0.86]], ["village", [-1.12, 0.98]], ["boat", [1.0, 1.15]], ["windmills", [1.25, 0.45]]],
  },
  {
    name: "Mirror Lake", margin: 13, rough: 6, beach: 0.25, second: "parallel", trees: 0.85,
    land: [[[0.85, 0.05], [1.45, 0.15], 40, 36]],
    lakes: [[[1.42, 0.12], 19]],
    islets: [[[0.75, 1.32], 9]],
    sights: [["hill", [1.32, -0.42]], ["boat", [1.42, 0.14]], ["rocks", [-1.25, 0.6]]],
  },
  {
    name: "Three Sisters", margin: 7, rough: 6, beach: 0.45, second: "parallel", trees: 0.6, strait: true,
    islets: [[[1.52, 0.35], 27], [[0.35, 1.5], 22], [[1.4, 1.15], 8]],
    bridges: [[1.52, 0.35], [0.35, 1.5]],
    sights: [["mountain", [1.55, 0.3]], ["village", [0.35, 1.5]], ["boat", [1.0, 1.05]], ["boat", [-1.2, -0.2]]],
  },
];
