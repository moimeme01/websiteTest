/** The pictures of a postcard (in the browser): the photo of my island, and the whole card as other apps show it. */
import { getModel, renderIsland, type IsoModel } from "./iso";
import { cloudPictures, flyingPlane } from "./flight-film";
import { drawSea } from "./lounge-scene";
import { liveryFor } from "@/config/airlines";
import { CARD_H, CARD_W } from "@/config/postcard";
import type { GatePlane } from "./social";

export const PHOTO_W = 780;
export const PHOTO_H = 660;

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** The part of a picture that is not empty. */
function filled(c: HTMLCanvasElement) {
  const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  let [x0, y0, x1, y1] = [c.width, c.height, 0, 0];
  for (let y = 0; y < c.height; y += 2)
    for (let x = 0; x < c.width; x += 2)
      if (data[(y * c.width + x) * 4 + 3] > 200) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: c.width, h: c.height };
}

/** My plane of the week over my island. */
export function photoOf(model: IsoModel, plane: GatePlane): HTMLCanvasElement {
  const out = canvasOf(PHOTO_W, PHOTO_H);
  const c = out.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  drawSea(c, PHOTO_W, PHOTO_H, false, 2);
  const land = canvasOf(1, 1);
  renderIsland(land, model, 4, { sea: true });
  // The whole island, a little cut at the sides like on a real photo.
  const box = filled(land);
  const f = Math.min((PHOTO_W * 1.06) / box.w, (PHOTO_H * 0.86) / box.h);
  c.drawImage(land, box.x, box.y, box.w, box.h, (PHOTO_W - box.w * f) / 2, (PHOTO_H - box.h * f) / 2 + 14, box.w * f, box.h * f);
  const clouds = cloudPictures(false);
  const put = (pic: HTMLCanvasElement, x: number, y: number, w: number) => c.drawImage(pic, x, y, w, (pic.height * w) / pic.width);
  put(clouds[1], -50, PHOTO_H - 160, 300);
  put(clouds[3], PHOTO_W - 260, 34, 320);
  const m = getModel(plane.model, 1);
  const fly = flyingPlane(m, liveryFor(plane.seed, m, plane.paint), Math.PI * 1.5, 0.1, -0.12, false, 12, false).canvas;
  const b = filled(fly);
  // Every plane fills about the same part of the photo.
  const w = Math.min(280, (190 * b.w) / b.h);
  c.drawImage(fly, b.x, b.y, b.w, b.h, 60, 110, w, (b.h * w) / b.w);
  return out;
}

const HAND = '"Caveat", "Bradley Hand", "Segoe Print", cursive';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const INK = "#1d1d1b";

function linesOf(c: CanvasRenderingContext2D, text: string, width: number) {
  const out: string[] = [];
  for (const part of text.trim().split(/\n/)) {
    let line = "";
    for (let word of part.split(/\s+/)) {
      // One very long word is cut.
      while (c.measureText(word).width > width) {
        let n = word.length - 1;
        while (n > 1 && c.measureText(word.slice(0, n)).width > width) n--;
        if (line) out.push(line);
        line = "";
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      const next = line ? `${line} ${word}` : word;
      if (line && c.measureText(next).width > width) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** The whole card for other apps: photo, words and code, without the buttons. */
export async function cardPicture(photo: HTMLCanvasElement, words: string, code: string, site: string): Promise<Blob> {
  // The letters must be there before they are drawn. Without them another handwriting does it.
  await Promise.race([Promise.all([document.fonts.load(`600 48px "Caveat"`), document.fonts.load(`700 48px "JetBrains Mono"`)]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  const out = canvasOf(CARD_W, CARD_H);
  const c = out.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.fillStyle = "#f0e3c8";
  c.fillRect(0, 0, CARD_W, CARD_H);
  c.strokeStyle = INK;
  c.lineWidth = 8;
  c.strokeRect(4, 4, CARD_W - 8, CARD_H - 8);
  // The photo, stuck on with tape
  const [pw, ph] = [508, 430];
  c.save();
  c.translate(320, 318);
  c.rotate(-0.05);
  c.shadowColor = "rgba(0,0,0,.32)";
  c.shadowBlur = 22;
  c.shadowOffsetY = 8;
  c.fillStyle = "#fff";
  c.fillRect(-pw / 2 - 20, -ph / 2 - 44, pw + 40, ph + 92);
  c.shadowColor = "transparent";
  c.drawImage(photo, -pw / 2, -ph / 2 - 24, pw, ph);
  c.fillStyle = "#24407a";
  c.font = `600 42px ${HAND}`;
  c.textAlign = "center";
  c.fillText("my airport", 0, ph / 2 + 23);
  c.rotate(0.09);
  c.fillStyle = "rgba(255,198,74,.85)";
  c.fillRect(-88, -ph / 2 - 72, 170, 52);
  c.restore();
  // The words: as big as fits
  const [x, w] = [650, 500];
  c.textAlign = "left";
  c.fillStyle = INK;
  c.font = `700 40px ${MONO}`;
  c.fillText("Wish you were here", x, 98);
  const room = code ? 270 : 370;
  let size = 58;
  let lines: string[];
  do {
    c.font = `600 ${size}px ${HAND}`;
    lines = linesOf(c, words, w);
  } while (lines.length * size * 1.12 > room && (size -= 3) > 20);
  c.fillStyle = "#24407a";
  lines.forEach((l, i) => c.fillText(l, x, 130 + size * (0.9 + i * 1.12)));
  if (code) {
    c.fillStyle = "#55554f";
    c.font = `700 21px ${MONO}`;
    c.fillText("INVITE CODE", x, 462);
    c.fillStyle = INK;
    let s = 58;
    do c.font = `700 ${s}px ${MONO}`;
    while (c.measureText(code).width > w && (s -= 4) > 12);
    c.fillText(code, x, 520);
  }
  c.fillStyle = "#55554f";
  let s = 24;
  do c.font = `600 ${s}px ${MONO}`;
  while (c.measureText(site).width > w && (s -= 1) > 10);
  c.fillText(site, x, 572);
  // Small enough for WhatsApp, which skips the picture of a link over 300 KB.
  let blob: Blob | null = null;
  for (const q of [0.9, 0.82, 0.72, 0.6]) {
    blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", q));
    if (blob && blob.size < 290_000) break;
  }
  if (!blob) throw new Error("The picture could not be made.");
  return blob;
}
