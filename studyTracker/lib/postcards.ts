/**
 * Postcards (server side): the picture that Messenger, WhatsApp and other apps
 * show with the link of an invitation. The browser of the sender draws it
 * (lib/postcard-art.ts); here it is kept in data/postcards/ under a random
 * name. Apps fetch it without a login, so whoever has the link can see it.
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { DB_PATH, db, getAppSettings } from "./db";
import { HttpError, userById, type User } from "./auth";
import { BASE_PATH } from "@/config/base-path";
import { CARD_H, CARD_W } from "@/config/postcard";

const DIR = path.join(path.dirname(DB_PATH), "postcards");
const ID = /^[A-Za-z0-9_-]{8}$/;
const fileOf = (id: number | string) => path.join(DIR, `${id}.jpg`);
/** Postcards of one user that are kept, and for how long. An older link still works, with the picture of the site. */
const PER_USER = 40;
const KEEP_MS = 180 * 86_400_000;
export const MAX_PICTURE = 600 * 1024;

/** A new postcard: its name in the link. The picture follows. */
export function newPostcard(me: User): string {
  const id = randomBytes(6).toString("base64url");
  db()
    .transaction(() => {
      db().prepare("INSERT INTO postcards (id, user_id, at) VALUES (?, ?, ?)").run(id, me.id, Date.now());
      db().prepare("DELETE FROM postcards WHERE at < ? OR (user_id = ? AND id NOT IN (SELECT id FROM postcards WHERE user_id = ? ORDER BY at DESC LIMIT ?))").run(Date.now() - KEEP_MS, me.id, me.id, PER_USER);
    })
    .immediate();
  // Files that no longer have a line: too old, or of a deleted account.
  if (fs.existsSync(DIR)) {
    const kept = new Set((db().prepare("SELECT id FROM postcards").all() as { id: string }[]).map((r) => `${r.id}.jpg`));
    for (const f of fs.readdirSync(DIR)) if (f.endsWith(".jpg") && !kept.has(f)) fs.rmSync(path.join(DIR, f), { force: true });
  }
  return id;
}

/** Width and height of a JPEG, or null when it is not one. */
function jpegSize(b: Buffer): [number, number] | null {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const kind = b[i + 1];
    if (kind >= 0xc0 && kind <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** Keep the picture of my postcard, again after each change of the words. */
export function savePicture(me: User, id: string, words: string, picture: Buffer) {
  if (!ID.test(id) || !db().prepare("SELECT 1 FROM postcards WHERE id = ? AND user_id = ?").get(id, me.id)) throw new HttpError("This postcard is gone. Open a new one.", 404);
  const size = jpegSize(picture);
  if (picture.length > MAX_PICTURE || size?.[0] !== CARD_W || size[1] !== CARD_H) throw new HttpError("This picture can't be read.");
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  // Never half a picture: an app may fetch it at this moment.
  const next = `${fileOf(id)}.${randomBytes(4).toString("hex")}`;
  fs.writeFileSync(next, picture, { mode: 0o600 });
  fs.renameSync(next, fileOf(id));
  db().prepare("UPDATE postcards SET words = ? WHERE id = ?").run(words.replace(/\s+/g, " ").trim().slice(0, 400), id);
}

export function pictureOf(id: string): Buffer | null {
  if (!ID.test(id) || !db().prepare("SELECT 1 FROM postcards p JOIN users u ON u.id = p.user_id WHERE p.id = ? AND u.disabled = 0").get(id)) return null;
  try {
    return fs.readFileSync(fileOf(id));
  } catch {
    return null;
  }
}

/** Title, words and picture that apps show for a link to the site. */
export async function linkPreview(id?: string): Promise<Metadata> {
  const row = id && pictureOf(id) ? (db().prepare("SELECT user_id, words FROM postcards WHERE id = ?").get(id) as { user_id: number; words: string }) : null;
  const h = await headers();
  // Apps need the whole address of the picture.
  const site = getAppSettings().siteUrl || `${(h.get("x-forwarded-proto") ?? "http").split(",")[0]}://${h.get("x-forwarded-host") ?? h.get("host")}${BASE_PATH}`;
  const title = row ? `${userById(row.user_id).name} invites you to their airport` : "Study together at the airport";
  const description = row?.words || "Track your study hours. Every week builds a plane on your airport island.";
  const image = { url: row ? `${site}/api/postcard/${id}.jpg` : `${site}/postcard.jpg`, width: CARD_W, height: CARD_H, type: "image/jpeg", alt: "A postcard with an airport island" };
  return { title, description, robots: { index: false }, openGraph: { type: "website", siteName: "Airport · study tracker", title, description, images: [image] }, twitter: { card: "summary_large_image", title, description, images: [image.url] } };
}

/** An invite code from the address, where some letters are written as %20 and so on. */
export function plainCode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
