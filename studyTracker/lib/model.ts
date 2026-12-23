import type { AirportYear } from "./airport";
import type { IsoModel } from "./iso";

/** Strip the airport year down to what the island renderer needs, on its owner's island. */
export function toIsoModel(y: AirportYear, owner: { island_shape: number; island_seed: number }): IsoModel {
  return {
    terminals: y.terminals.map((t) => ({
      name: t.name,
      built: t.built,
      satellites: t.satellites.map((s) => ({
        letter: s.letter,
        month: s.month,
        built: s.built,
        weeks: s.weeks.map((w) => ({ key: w.key, code: w.code, status: w.status, size: w.size, number: w.number, model: w.modelId, war: w.war })),
      })),
    })),
    war: !!y.current?.war,
    island: { shape: owner.island_shape, seed: owner.island_seed },
  };
}
