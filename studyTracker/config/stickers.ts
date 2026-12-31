/**
 * STICKERS
 * --------
 * The pictures of the paint shop: logos, fun stickers and plain shapes. Each one
 * is made of paths in a square of 100 × 100, drawn from the first to the last.
 * `f` says which colour fills it:
 *   0, 1, 2   the colours of the sticker (the user can change them)
 *   "k", "w"  always dark, always white
 *   "d", "l"  a shadow or a light over what is below
 * `r`: the holes of the path stay open. `s`: a line of this width instead of a fill.
 *
 * Copy an entry and change the paths to add your own.
 */
type Ink = 0 | 1 | 2 | "k" | "w" | "d" | "l";
export type Layer = { d: string; f: Ink; r?: boolean; s?: number };
export type Art = { id: string; name: string; group: "logo" | "fun" | "shape"; colors: string[]; layers: Layer[] };

const n = (v: number) => Math.round(v * 10) / 10;
/** A star or a gear: corners on two circles in turn. */
const star = (points: number, R: number, r: number, cx = 50, cy = 50, turn = -90) =>
  `M${Array.from({ length: points * 2 }, (_, i) => {
    const a = ((turn + (i * 180) / points) * Math.PI) / 180;
    const q = i % 2 ? r : R;
    return `${n(cx + Math.cos(a) * q)} ${n(cy + Math.sin(a) * q)}`;
  }).join("L")}Z`;
const disc = (cx: number, cy: number, r: number, ry = r) => `M${n(cx - r)} ${cy}a${r} ${ry} 0 1 0 ${r * 2} 0a${r} ${ry} 0 1 0 ${-r * 2} 0Z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;
/** The same path turned `times` around the middle, as petals or rays. */
const around = (times: number, make: (dir: (x: number, y: number) => string) => string, from = 0) =>
  Array.from({ length: times }, (_, i) => {
    const a = ((from + (i * 360) / times) * Math.PI) / 180;
    return make((x, y) => `${n(50 + x * Math.cos(a) - y * Math.sin(a))} ${n(50 + x * Math.sin(a) + y * Math.cos(a))}`);
  }).join("");

const L = (d: string, f: Ink, x: Partial<Layer> = {}): Layer => ({ d, f, ...x });
const art = (group: Art["group"], id: string, name: string, colors: string[], ...layers: Layer[]): Art => ({ id, name, group, colors, layers });

export const STICKERS: Art[] = [
  /* ---- Logos ---- */
  art("logo", "star", "Star", ["#f4c430", "#f08a24"], L(star(5, 48, 20, 50, 53), 0), L(Array.from({ length: 5 }, (_, i) => { const a = ((-90 + i * 72) * Math.PI) / 180; const b = a + Math.PI / 5; return `M50 53L${n(50 + Math.cos(a) * 48)} ${n(53 + Math.sin(a) * 48)}L${n(50 + Math.cos(b) * 20)} ${n(53 + Math.sin(b) * 20)}Z`; }).join(""), 1)),
  art("logo", "crown", "Crown", ["#f4c430", "#c8372d", "#e08a1e"], L("M8 28L28 50L50 14L72 50L92 28L84 76H16Z", 0), L("M50 14L72 50L92 28L84 76H50Z", "d"), L("M16 76H84V90H16Z", 2), L(disc(8, 25, 7) + disc(92, 25, 7) + disc(50, 12, 8), 0), L("M50 48L60 60L50 72L40 60Z" + disc(28, 65, 5) + disc(72, 65, 5), 1)),
  art("logo", "bolt", "Lightning", ["#f4c430", "#f08a24"], L("M60 2L16 56H44L34 98L84 38H54Z", 0), L("M60 2L46 44H22L16 56H44L34 98L48 50H30Z", 1)),
  art("logo", "heart", "Heart", ["#e23b4b", "#ff8f9a"], L("M50 92C20 68 4 50 4 31C4 15 16 6 28 6C38 6 46 12 50 21C54 12 62 6 72 6C84 6 96 15 96 31C96 50 80 68 50 92Z", 0), L("M50 92C80 68 96 50 96 31C96 20 90 12 82 8C88 34 74 62 50 92Z", "d"), L("M15 33C15 23 21 17 29 16C32 16 33 20 30 21C24 23 21 28 21 34C21 38 15 38 15 33Z", 1)),
  art("logo", "globe", "Globe", ["#2f7fd0", "#59c07a"], L(disc(50, 50, 46), 0), L("M22 22C34 14 48 14 54 20C52 28 44 28 42 36C34 38 34 46 26 48C16 46 10 40 12 34ZM56 40C66 34 82 34 90 42C94 54 88 68 78 76C70 74 70 64 62 60C54 56 50 46 56 40ZM34 62C42 60 50 66 48 74C46 82 40 88 34 84C30 76 28 66 34 62Z", 1), L("M50 4a46 46 0 0 1 0 92C74 84 78 26 50 4Z", "d"), L("M6 50H94M50 4C24 26 24 74 50 96M50 4C76 26 76 74 50 96", "w", { s: 2.5 })),
  art("logo", "flower", "Flower", ["#f27ba5", "#f4c430", "#d94f83"], L(around(5, (p) => `M${p(0, 6)}C${p(-30, -10)} ${p(-22, -50)} ${p(0, -47)}C${p(22, -50)} ${p(30, -10)} ${p(0, 6)}Z`), 0), L(around(5, (p) => `M${p(0, -8)}C${p(-7, -18)} ${p(-5, -32)} ${p(0, -36)}C${p(5, -32)} ${p(7, -18)} ${p(0, -8)}Z`), 2), L(disc(50, 50, 12), 1)),
  art("logo", "sun", "Sun", ["#f4b72e", "#ffd96b"], L(star(12, 49, 30), 0), L(disc(50, 50, 27), 1), L("M50 23a27 27 0 0 1 0 54C66 66 66 34 50 23Z", 0)),
  art("logo", "moon", "Moon", ["#f6d978", "#ffffff"], L("M62 4A47 47 0 1 0 96 66A38 38 0 0 1 62 4Z", 0), L("M20 34A40 40 0 0 0 60 92A47 47 0 0 1 20 34Z", "d"), L(star(4, 15, 4.5, 77, 27) + star(4, 8, 2.6, 60, 48), 1)),
  art("logo", "mountain", "Mountain", ["#4f6f8f", "#ffffff", "#f4a03a"], L(disc(72, 30, 15), 2), L("M2 88L38 18L58 56L68 42L98 88Z", 0), L("M38 18L58 56L52 88H98L68 42L58 56Z", "d"), L("M38 18L25 43L32 40L37 48L43 40L51 43ZM68 42L59 55L65 54L70 60L78 57Z", 1)),
  art("logo", "wave", "Wave", ["#1f7fc4", "#7fd0ee", "#ffffff"], L("M2 88V62C10 24 44 4 74 16C92 24 98 42 88 54C82 42 68 38 60 46C50 56 58 72 74 72C84 72 92 68 98 64V88Z", 0), L("M2 88V74C14 40 40 22 64 28C46 32 36 52 44 68C52 82 80 86 98 76V88Z", 1), L("M60 14C82 12 98 34 88 54C82 42 68 38 60 46C62 36 72 32 80 35C76 24 70 18 60 14Z" + disc(94, 24, 4) + disc(84, 9, 3), 2)),
  art("logo", "leaf", "Leaf", ["#4faa57", "#2f7d43", "#b7e08a"], L("M94 6C40 4 8 30 14 74C58 86 96 58 94 6Z", 0), L("M94 6C96 58 58 86 14 74Z", 1), L("M4 96C22 66 48 40 82 18M34 58L32 38M48 45L47 27M40 62L60 63M54 50L74 49", 2, { s: 4 })),
  art("logo", "jet", "Jet", ["#e9edf2", "#d9412f", "#8fa3b8"], L("M50 2C56 8 58 20 58 34L96 62V72L58 60L56 82L70 92V98L50 93L30 98V92L44 82L42 60L4 72V62L42 34C42 20 44 8 50 2Z", 0), L("M50 2C56 8 58 20 58 34L96 62V72L58 60L56 82L70 92V98L50 93Z", 2), L("M4 62L20 50V67L4 72ZM96 62L80 50V67L96 72ZM44 82L30 92V98L50 93V78ZM56 82L70 92V98L50 93V78Z", 1), L("M46 16C47 12 53 12 54 16L53 25H47Z", "k")),
  art("logo", "paw", "Paw", ["#8a5a3a", "#e7a9a0"], L("M50 46C68 46 82 66 80 80C78 92 64 90 50 90C36 90 22 92 20 80C18 66 32 46 50 46Z" + disc(14, 44, 11, 14) + disc(86, 44, 11, 14) + disc(35, 21, 12, 16) + disc(65, 21, 12, 16), 0), L("M50 54C62 54 71 68 70 77C68 83 58 82 50 82C42 82 32 83 30 77C29 68 38 54 50 54Z" + disc(14, 45, 6, 8) + disc(86, 45, 6, 8) + disc(35, 22, 6.5, 9) + disc(65, 22, 6.5, 9), 1)),
  art("logo", "anchor", "Anchor", ["#24456f", "#e2b53c"], L("M44 26H56V38H74V48H56V80C70 77 80 68 84 58L74 62L88 42L98 64L92 61C88 82 72 96 50 98C28 96 12 82 8 61L2 64L12 42L26 62L16 58C20 68 30 77 44 80V48H26V38H44Z", 0), L(disc(50, 14, 13) + disc(50, 14, 6), 0, { r: true }), L("M18 30C44 42 30 66 56 66S82 88 70 96", 1, { s: 5 })),
  art("logo", "wings", "Wings", ["#e2b53c", "#c8372d", "#ffffff"], L("M42 44C30 24 14 18 0 18C2 28 6 34 14 38H4C8 47 14 51 22 53H13C19 62 30 66 44 64ZM58 44C70 24 86 18 100 18C98 28 94 34 86 38H96C92 47 86 51 78 53H87C81 62 70 66 56 64Z", 0), L("M44 58C32 58 24 56 18 53H22C30 54 38 52 43 49ZM56 58C68 58 76 56 82 53H78C70 54 62 52 57 49Z", "d"), L("M50 24L70 32V52C70 66 60 76 50 82C40 76 30 66 30 52V32Z", 1), L(star(5, 15, 6.3, 50, 50), 2)),
  art("logo", "swallow", "Swallow", ["#1d3f8f", "#e2503f", "#ffffff"], L("M98 24C86 18 78 22 72 30C58 34 40 22 2 14C14 32 32 44 50 50C40 62 26 72 6 80C22 82 32 80 40 76L32 98C46 90 58 78 66 62C80 56 86 44 86 32Z", 0), L("M86 32C86 44 80 56 66 62C62 56 66 44 76 38Z", 2), L("M98 24C86 18 78 22 74 28C78 34 82 34 86 32Z", 1), L("M2 14C14 32 32 44 50 50C56 46 60 42 62 38C40 34 22 26 2 14Z", "d"), L(disc(83, 26, 1.8), "w")),
  art("logo", "shield", "Shield", ["#1f4e9c", "#f4c430", "#ffffff"], L("M50 2L92 14V46C92 70 74 88 50 98C26 88 8 70 8 46V14Z", 1), L("M50 11L84 21V46C84 65 70 80 50 89C30 80 16 65 16 46V21Z", 0), L("M50 11L84 21V46C84 65 70 80 50 89Z", "d"), L("M16 60L50 34L84 60C82 66 79 71 75 75L50 55L25 75C21 71 18 66 16 60Z", 2)),
  art("logo", "compass", "Compass", ["#22344f", "#e2503f", "#f2e6c4"], L(disc(50, 50, 48), 0), L(disc(50, 50, 41), 2), L(star(4, 36, 7, 50, 50, -45), "d"), L("M50 6L60 50H40Z", 1), L("M50 94L40 50H60Z", 0), L("M6 50L50 41V59ZM94 50L50 59V41Z", 0), L(disc(50, 50, 5), "w")),
  art("logo", "gem", "Gem", ["#39b5d8", "#a5e8f7", "#1b7fa6"], L("M24 12H76L98 40L50 96L2 40Z", 0), L("M24 12L32 40H2ZM76 12L98 40H68ZM50 12L68 40H32Z", 1), L("M68 40H98L50 96ZM76 12L68 40L50 12Z", 2), L("M32 40H68L50 96Z", "l")),
  art("logo", "rocket", "Rocket", ["#eef1f5", "#d9412f", "#f4a62a"], L("M34 72C30 82 34 92 50 99C66 92 70 82 66 72Z", 2), L("M42 74C40 82 44 88 50 92C56 88 60 82 58 74Z", "w"), L("M32 46L12 68V84L36 72ZM68 46L88 68V84L64 72Z", 1), L("M50 1C70 18 74 46 66 74H34C26 46 30 18 50 1Z", 0), L("M50 1C70 18 74 46 66 74H50Z", "d"), L("M50 1C58 8 63 16 66 25H34C37 16 42 8 50 1Z", 1), L(disc(50, 43, 10), "k"), L(disc(50, 43, 7), 2)),

  /* ---- Fun ---- */
  art("fun", "flames", "Flames", ["#f4c430", "#f0701e", "#d9301e"], L("M0 16C22 4 46 12 62 22C76 28 88 20 100 10C98 26 88 36 74 38C84 44 92 42 98 38C94 54 78 58 64 54C74 64 88 64 98 58C92 76 70 80 54 72C62 82 72 86 82 84C62 98 22 94 0 84Z", 2), L("M0 26C20 16 40 22 54 32C64 38 74 36 82 31C76 43 64 45 54 43C62 52 72 52 80 50C70 62 56 62 44 58C50 67 56 72 62 74C44 80 18 80 0 74Z", 1), L("M0 38C16 32 30 36 40 42C34 45 32 47 32 50C36 55 38 58 40 62C28 66 12 66 0 63Z", 0)),
  art("fun", "shark", "Shark mouth", ["#c8202a", "#ffffff", "#7a0f18"], L("M2 44C30 20 70 12 98 18C88 28 82 38 80 50C82 64 88 76 96 86C64 88 28 74 2 44Z", "k"), L("M10 45C34 26 66 18 88 22C80 32 75 40 74 50C75 62 80 72 86 81C58 80 30 68 10 45Z", 2), L("M34 48C48 42 62 42 74 50C70 62 74 66 78 74C60 70 44 62 34 48Z", 0), L("M20 38L30 47L36 29L46 42L53 23L62 38L70 20L76 34L88 22C66 18 38 24 20 38ZM18 53L30 52L34 65L46 57L50 73L60 62L66 78L73 66L86 81C60 80 36 71 18 53Z", 1)),
  art("fun", "eye", "Angry eye", ["#f4c430", "#ffffff"], L("M2 22L98 46C92 74 68 88 44 82C20 76 4 54 2 22Z", "k"), L("M12 34L88 52C80 70 62 78 46 73C28 68 16 54 12 34Z", 1), L(disc(54, 56, 16), 0), L(disc(56, 56, 8), "k"), L(disc(50, 50, 4), "w")),
  art("fun", "skull", "Skull", ["#f4f1e6", "#1d1d1b"], L("M50 4C78 4 94 22 94 46C94 58 88 66 80 70V80C80 86 76 88 72 88V96H62V88H55V96H45V88H38V96H28V88C24 88 20 86 20 80V70C12 66 6 58 6 46C6 22 22 4 50 4Z", 0), L("M50 4C78 4 94 22 94 46C94 58 88 66 80 70V80C80 86 76 88 72 88V96H66C76 74 84 34 50 4Z", "d"), L(disc(31, 48, 13, 14) + disc(69, 48, 13, 14) + "M50 58L58 74H42Z", 1)),
  art("fun", "flag", "Chequered flag", ["#ffffff", "#1d1d1b", "#a9743d"], L("M6 4H14V98H6Z", 2), L("M14 10C34 0 50 22 96 10V66C50 78 34 56 14 66Z", 0), L("M14 10C24 5 32 7 40 10V24C32 21 24 19 14 24ZM62 15C74 16 84 14 96 10V24C84 28 74 30 62 29ZM40 24C48 27 54 28 62 29V43C54 42 48 41 40 38ZM14 38C24 33 32 35 40 38V52C32 49 24 47 14 52ZM62 43C74 44 84 42 96 38V52C84 56 74 58 62 57ZM40 52C48 55 54 56 62 57V71C54 70 48 69 40 66Z", 1)),
  art("fun", "roundel", "Race number plate", ["#ffffff", "#1d1d1b"], L(disc(50, 50, 48), 1), L(disc(50, 50, 42), 0)),
  art("fun", "splash", "Paint splash", ["#e2408f", "#ff9ccb"], L("M48 10C56 2 62 10 60 20C68 24 74 12 84 14C94 18 88 32 78 36C84 44 98 42 98 54C96 64 82 58 76 62C80 74 90 82 82 90C72 96 66 80 58 78C52 84 56 98 44 98C34 96 40 82 34 76C24 78 14 90 6 82C2 72 18 66 20 58C14 50 2 50 2 40C6 30 20 38 26 34C28 24 18 16 26 8C36 4 38 18 44 20C46 18 46 14 48 10Z", 0), L("M34 40C40 32 52 30 56 34C52 38 42 40 38 48C36 52 30 46 34 40Z", 1), L(disc(94, 26, 4) + disc(10, 20, 4) + disc(94, 78, 4), 0)),
  art("fun", "dice", "Dice", ["#d9301e", "#ffffff"], L("M50 2L94 26V74L50 98L6 74V26Z", 0), L("M50 50L94 26V74L50 98Z", "d"), L("M50 2L94 26L50 50L6 26Z", "l"), L(disc(50, 26, 8, 5) + disc(20, 44, 5, 7) + disc(36, 76, 5, 7) + disc(28, 60, 5, 7) + disc(62, 58, 5, 7) + disc(82, 46, 5, 7) + disc(62, 80, 5, 7) + disc(82, 68, 5, 7), 1)),
  art("fun", "eight", "Eight ball", ["#1d1d1b", "#ffffff"], L(disc(50, 50, 48), 0), L(disc(56, 42, 24), 1), L(disc(56, 33, 9) + disc(56, 33, 4) + disc(56, 51, 11) + disc(56, 51, 5), "k", { r: true }), L("M12 44C14 26 26 14 40 10C28 20 20 30 18 44C17 48 12 48 12 44Z", "l")),
  art("fun", "smiley", "Smiley", ["#ffd23f", "#1d1d1b"], L(disc(50, 50, 48), 0), L("M50 2a48 48 0 0 1 0 96C80 84 82 20 50 2Z", "d"), L(disc(34, 38, 7, 10) + disc(66, 38, 7, 10) + "M18 56C24 58 76 58 82 56C80 78 66 88 50 88C34 88 20 78 18 56Z", 1), L("M34 78C42 70 58 70 66 78C56 86 44 86 34 78Z", 0)),
  art("fun", "cherry", "Cherries", ["#d3202f", "#4a8f3c", "#ff8088"], L("M30 62C32 36 46 16 70 6M72 66C74 44 74 24 70 6", 1, { s: 5 }), L("M70 6C82 -2 96 6 98 20C84 24 74 18 70 6Z", 1), L(disc(26, 72, 22) + disc(72, 76, 22), 0), L("M14 68C14 60 20 56 26 56C22 60 20 64 20 70C20 74 14 74 14 68ZM60 72C60 64 66 60 72 60C68 64 66 68 66 74C66 78 60 78 60 72Z", 2)),
  art("fun", "pizza", "Pizza", ["#f6c84c", "#c8372d", "#c98a3f"], L("M4 18C34 0 70 2 96 18L90 30C66 18 34 18 10 30Z", 2), L("M11 28C36 17 66 17 89 28L54 94C52 98 48 98 46 94Z", 0), L(disc(36, 38, 9) + disc(64, 40, 9) + disc(50, 64, 9), 1), L("M50 28L55 33L50 38L45 33ZM56 52L62 55L58 60ZM40 54L45 50L46 56Z", "k")),
  art("fun", "coffee", "Coffee", ["#ffffff", "#7a4a2a", "#d9412f"], L("M14 38H76V72C76 86 66 94 54 94H36C24 94 14 86 14 72Z", 0), L("M76 46H84C94 46 98 54 96 62C94 72 86 78 76 78V70C82 70 88 66 88 60C89 56 86 54 82 54H76Z", 0), L("M14 38H76V46H14Z", 1), L("M14 60H76V70H14Z", 2), L("M56 46H76V72C76 86 66 94 54 94H48C62 86 58 62 56 46Z", "d"), L("M32 30C24 20 40 16 32 4M50 30C42 20 58 16 50 4", 0, { s: 5 })),
  art("fun", "book", "Books", ["#2f7fd0", "#d9412f", "#f4c430"], L("M10 70H88V90H10C2 90 2 70 10 70Z", 0), L("M14 74H88V86H14C10 86 10 74 14 74Z", "w"), L("M20 46H96V66H20C12 66 12 46 20 46Z", 1), L("M24 50H96V62H24C20 62 20 50 24 50Z", "w"), L("M8 22H82V42H8C0 42 0 22 8 22Z", 2), L("M12 26H82V38H12C8 38 8 26 12 26Z", "w"), L("M60 70H70V90H60ZM34 46H44V66H34ZM52 22H62V42H52Z", "d")),
  art("fun", "cap", "Graduation cap", ["#22283a", "#f4c430", "#3a4563"], L("M24 48V72C36 86 64 86 76 72V48L50 62Z", 2), L("M50 14L98 38L50 62L2 38Z", 0), L("M50 14L98 38L50 38Z", "l"), L("M50 38L88 43V74", 1, { s: 3.5 }), L("M83 72H93L96 94H80Z" + disc(50, 38, 4, 3), 1)),
  art("fun", "atom", "Atom", ["#39b5d8", "#d9412f"], ...[0, 60, 120].map((t) => L(`M${n(50 + 46 * Math.cos((t * Math.PI) / 180))} ${n(50 + 46 * Math.sin((t * Math.PI) / 180))}A46 17 ${t} 1 1 ${n(50 - 46 * Math.cos((t * Math.PI) / 180))} ${n(50 - 46 * Math.sin((t * Math.PI) / 180))}A46 17 ${t} 1 1 ${n(50 + 46 * Math.cos((t * Math.PI) / 180))} ${n(50 + 46 * Math.sin((t * Math.PI) / 180))}Z`, 0 as Ink, { s: 5 })), L(disc(50, 50, 10) + disc(94, 50, 5) + disc(28, 12, 5) + disc(28, 88, 5), 1)),
  art("fun", "cat", "Cat", ["#f0a04a", "#ffffff", "#e7798a"], L("M12 4L38 20C46 18 54 18 62 20L88 4L92 50C92 78 74 94 50 94C26 94 8 78 8 50Z", 0), L("M18 14L34 24L16 38ZM82 14L66 24L84 38Z", 2), L("M50 58C62 58 70 66 70 76C70 86 60 90 50 90C40 90 30 86 30 76C30 66 38 58 50 58Z", 1), L("M44 62H56L50 69Z", 2), L("M50 69V74M50 74C46 80 40 80 38 76M50 74C54 80 60 80 62 76M4 58L24 62M4 72L24 69M96 58L76 62M96 72L76 69M50 20V34M40 22L42 33M60 22L58 33", "k", { s: 2.6 }), L(disc(31, 48, 6, 8) + disc(69, 48, 6, 8), "k"), L(disc(33, 45, 2) + disc(71, 45, 2), "w")),
  art("fun", "duck", "Rubber duck", ["#ffd23f", "#f0801e"], L("M66 40L98 42C98 50 90 56 72 54Z", 1), L("M4 52C14 60 26 60 34 54C28 42 26 6 54 6C76 6 84 24 78 40C76 48 74 50 78 56C90 72 78 94 50 94C22 94 4 80 4 52Z", 0), L("M4 52C4 80 22 94 50 94C78 94 90 72 78 56C76 76 40 92 4 52Z", "d"), L("M34 64C46 60 60 62 64 70C56 82 38 80 34 64Z", "d"), L(disc(60, 26, 6), "k"), L(disc(62, 24, 2), "w")),
  art("fun", "ghost", "Ghost", ["#ffffff", "#2b2f45", "#f3a6b8"], L("M50 4C76 4 88 24 88 50V94L74 84L62 96L50 84L38 96L26 84L12 94V50C12 24 24 4 50 4Z", 0), L("M50 4C76 4 88 24 88 50V94L74 84L66 92C78 60 74 24 50 4Z", "d"), L(disc(36, 40, 7, 10) + disc(62, 40, 7, 10) + disc(49, 62, 8, 9), 1), L(disc(25, 54, 6, 4) + disc(73, 54, 6, 4), 2)),
  art("fun", "cactus", "Cactus", ["#4faa57", "#c96f3a", "#f27ba5"], L("M40 70V22C40 6 62 6 62 22V44H70V34C70 24 84 24 84 34V46C84 54 78 58 70 58H62V70ZM40 60H30C22 60 16 56 16 48V38C16 28 30 28 30 38V46H40Z", 0), L("M54 11C60 13 62 18 62 22V44H70V34C70 24 84 24 84 34V46C84 54 78 58 70 58H62V70H54Z", "d"), L(star(6, 10, 5, 51, 11), 2), L("M26 68H76V78H72L68 98H34L30 78H26Z", 1), L("M30 78H72L71 83H31Z", "d")),

  /* ---- Plain shapes, to build your own logo ---- */
  art("shape", "circle", "Circle", ["#ffffff"], L(disc(50, 50, 48), 0)),
  art("shape", "ring", "Ring", ["#ffffff"], L(disc(50, 50, 48) + disc(50, 50, 34), 0, { r: true })),
  art("shape", "square", "Square", ["#ffffff"], L("M14 4H86C92 4 96 8 96 14V86C96 92 92 96 86 96H14C8 96 4 92 4 86V14C4 8 8 4 14 4Z", 0)),
  art("shape", "triangle", "Triangle", ["#ffffff"], L("M50 6L98 92H2Z", 0)),
  art("shape", "bar", "Bar", ["#ffffff"], L(box(0, 38, 100, 24), 0)),
  art("shape", "bars", "Three bars", ["#1f4e9c", "#ffffff", "#d9301e"], L("M26 4H46L24 96H4Z", 0), L("M52 4H72L50 96H30Z", 1), L("M78 4H98L76 96H56Z", 2)),
  art("shape", "chevron", "Arrows", ["#ffffff"], L("M46 6L6 50L46 94H66L26 50L66 6ZM78 6L38 50L78 94H98L58 50L98 6Z", 0)),
  art("shape", "drop", "Drop", ["#ffffff"], L("M50 2C66 30 84 46 84 66C84 84 68 98 50 98C32 98 16 84 16 66C16 46 34 30 50 2Z", 0)),
];

export const stickerArt = (id: string) => STICKERS.find((a) => a.id === id) ?? null;
