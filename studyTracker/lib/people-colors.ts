/** One colour for each person: over the plane, on the tower radio, on the rug and in the fire. */
import type { RGB } from "./iso";

/** By gate, so two people at the friends' zone never have the same one. As many as MAX_GATES. */
export const PEOPLE: RGB[] = [
  [255, 206, 70], // yellow
  [104, 184, 255], // sky blue
  [255, 128, 108], // coral
  [112, 224, 136], // green
  [198, 146, 255], // violet
  [255, 158, 66], // orange
  [72, 216, 208], // turquoise
  [255, 136, 196], // pink
  [198, 228, 82], // lime
  [140, 156, 255], // indigo
  [232, 200, 158], // sand
  [214, 224, 236], // silver
];
export const colorAt = (gate: number): RGB => PEOPLE[((gate % PEOPLE.length) + PEOPLE.length) % PEOPLE.length];
export const cssAt = (gate: number) => `rgb(${colorAt(gate).join(",")})`;
/** The chat between two gates: the owner of the airport and the visitor. The same on both screens. */
export const HOST = 1;
export const VISITOR = 0;
