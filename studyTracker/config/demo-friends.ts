/**
 * EXAMPLE FRIENDS
 * ---------------
 * Invented students, so the world view is alive while you are the first real
 * user. They live in other time zones, study real-looking hours (see
 * lib/demo.ts), and some are in a blocus. Nobody can log in as them. Remove
 * or bring them back from the Admin page.
 *
 *  - hours: study hours in a normal week. weeks: how long ago they joined.
 *  - skip: chance that a week has no study at all (a wreck at the gate).
 *  - tz: hours from UTC. wake: the hour they start studying.
 *  - blocus: days from today to the start and the end (negative = past).
 */
export type DemoFriend = {
  username: string;
  name: string;
  city: string;
  tz: number;
  wake: number;
  hours: number;
  weeks: number;
  skip: number;
  courses: [string, string][];
  blocus?: { name: string; from: number; to: number; country: string; colors: [string, string, string]; stripes?: "v" | "h"; branches: string[] };
  /** What they answer in the chat, next to the common lines in lib/demo.ts. */
  says: string[];
};

const BE: [string, string, string] = ["#1d1d1b", "#f4c430", "#c8372d"];

export const DEMO_FRIENDS: DemoFriend[] = [
  { username: "emma.laurent", name: "Emma Laurent", city: "Brussels", tz: 1, wake: 8, hours: 40, weeks: 17, skip: 0, courses: [["Anatomy", "#e7a77a"], ["Physiology", "#9bd3a4"], ["Biochemistry", "#8fa9bf"], ["Histology", "#c7aee0"]], blocus: { name: "Christmas blocus", from: -9, to: 30, country: "Belgium", colors: BE, branches: ["Medical Corps", "Air Force", "Navy", "Army"] }, says: ["206 bones and I still mix up the ones in the wrist.", "Anatomy flashcards again. Send coffee."] },
  { username: "noah.p", name: "Noah Peeters", city: "Leuven", tz: 1, wake: 9, hours: 31, weeks: 15, skip: 0.05, courses: [["Structural analysis", "#8fa9bf"], ["Fluid mechanics", "#7cc3c9"], ["Materials", "#e0c55a"]], blocus: { name: "January blocus", from: -2, to: 34, country: "Belgium", colors: BE, branches: ["Navy", "Special Forces", "Air Force"] }, says: ["My beam bends the wrong way. Again.", "Fluid mechanics: everything flows except my motivation."] },
  { username: "yuki.t", name: "Yuki Tanaka", city: "Tokyo", tz: 9, wake: 7, hours: 37, weeks: 16, skip: 0, courses: [["Algorithms", "#9bd3a4"], ["Operating systems", "#8fa9bf"], ["Machine learning", "#c7aee0"], ["Statistics", "#e0c55a"]], says: ["Two more tests to make green, then ramen.", "It is late in Tokyo but the runway lights are on."] },
  { username: "olivia.tremblay", name: "Olivia Tremblay", city: "Montreal", tz: -5, wake: 9, hours: 17, weeks: 14, skip: 0.12, courses: [["Cognitive psychology", "#e7a77a"], ["Research methods", "#8fa9bf"], ["Neuroscience", "#c7aee0"]], says: ["Snow on the runway here, but we are open.", "I am reading a paper about procrastination. Very slowly."] },
  { username: "arjun.m", name: "Arjun Mehta", city: "Bangalore", tz: 5.5, wake: 6, hours: 43, weeks: 17, skip: 0, courses: [["Real analysis", "#8fa9bf"], ["Topology", "#c7aee0"], ["Probability", "#e0c55a"], ["Number theory", "#e7a77a"]], blocus: { name: "Finals", from: -62, to: -38, country: "India", colors: ["#ff9933", "#ffffff", "#138808"], stripes: "h", branches: ["Air Force", "Navy", "Army"] }, says: ["For every epsilon there is a delta. And a tea.", "I only need the jumbo for the legroom."] },
  { username: "mateo.g", name: "Mateo García", city: "Madrid", tz: 1, wake: 10, hours: 20, weeks: 13, skip: 0.1, courses: [["Quantum physics", "#c7aee0"], ["Optics", "#e0c55a"], ["Electromagnetism", "#8fa9bf"]], blocus: { name: "Exámenes de enero", from: -5, to: 25, country: "Spain", colors: ["#c60b1e", "#ffc400", "#c60b1e"], stripes: "h", branches: ["Ejército del Aire", "Armada", "Ejército de Tierra"] }, says: ["I am both studying and not studying until you look.", "¡Hola! Good landing."] },
  { username: "sofia.r", name: "Sofia Rossi", city: "Rome", tz: 1, wake: 10, hours: 9, weeks: 15, skip: 0.25, courses: [["Art history", "#e7a77a"], ["Archaeology", "#e0c55a"], ["Latin", "#9bd3a4"]], says: ["Please ignore the wrecks. They are archaeology now.", "Rome was not built in one session."] },
  { username: "liam.oc", name: "Liam O'Connor", city: "Dublin", tz: 0, wake: 11, hours: 5, weeks: 6, skip: 0.2, courses: [["Modern history", "#9bd3a4"], ["Politics", "#8fa9bf"]], says: ["My Piper is small but it has character.", "I will start on Monday. Probably."] },
  { username: "zoe.w", name: "Zoe Williams", city: "Sydney", tz: 11, wake: 7, hours: 27, weeks: 12, skip: 0.05, courses: [["Marine biology", "#7cc3c9"], ["Ecology", "#9bd3a4"], ["Genetics", "#e7a77a"]], says: ["Summer here. Studying next to the window hurts.", "Did you know octopuses have three hearts?"] },
  { username: "jonas.w", name: "Jonas Weber", city: "Berlin", tz: 1, wake: 8, hours: 26, weeks: 10, skip: 0.08, courses: [["Microeconomics", "#e0c55a"], ["Econometrics", "#8fa9bf"], ["Finance", "#9bd3a4"]], blocus: { name: "Klausurphase", from: -40, to: -20, country: "Germany", colors: ["#1d1d1b", "#dd0000", "#ffce00"], stripes: "h", branches: ["Luftwaffe", "Marine", "Heer"] }, says: ["My hours have increasing returns today.", "Gate kept those camouflage nets after the exams. I like them."] },
  { username: "amara.o", name: "Amara Okafor", city: "Lagos", tz: 1, wake: 6, hours: 33, weeks: 9, skip: 0, courses: [["Pharmacology", "#e7a77a"], ["Organic chemistry", "#9bd3a4"], ["Toxicology", "#c7aee0"]], says: ["Organic chemistry: drawing hexagons since 7 this morning.", "One more hour and I get the next plane."] },
  { username: "chloe.d", name: "Chloé Dubois", city: "Liège", tz: 1, wake: 10, hours: 14, weeks: 8, skip: 0.1, courses: [["Architecture studio", "#e0c55a"], ["Building physics", "#8fa9bf"], ["Drawing", "#e7a77a"]], blocus: { name: "Jury weeks", from: 6, to: 27, country: "Belgium", colors: BE, branches: ["Engineers", "Air Force"] }, says: ["I redrew your terminal in my head. It needs a skylight.", "The model is due Friday. The glue is not dry."] },
  { username: "maya.s", name: "Maya Silva", city: "São Paulo", tz: -3, wake: 8, hours: 23, weeks: 11, skip: 0.06, courses: [["Journalism", "#e7a77a"], ["Media law", "#8fa9bf"], ["Photography", "#e0c55a"]], says: ["Breaking news: someone landed at my gate!", "Deadline tonight, of course."] },
  { username: "mia.a", name: "Mia Andersen", city: "Copenhagen", tz: 1, wake: 9, hours: 8, weeks: 2, skip: 0, courses: [["Graphic design", "#c7aee0"], ["Typography", "#1d1d1b"]], says: ["I just opened my airport. It still smells of paint.", "The sign on your gate is nicely kerned."] },
];
