/**
 * Alerts that arrive with the app closed (server side): Web Push.
 *
 * Each browser that allows alerts gives an address at the push service of its
 * maker (Apple, Google, Mozilla or Microsoft). This server sends the text there,
 * encrypted for that browser. The keys of the server are made at the first use
 * and stay in data/push-keys.json, next to the database: without them every
 * browser would have to allow the alerts again.
 */
import fs from "node:fs";
import path from "node:path";
import * as webpush from "web-push";
import { DB_PATH, db } from "./db";
import { HttpError } from "./auth";

const FILE = path.join(path.dirname(DB_PATH), "push-keys.json");
/** The only places this server sends to: the address comes from the browser of a user. */
const SERVICES = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
/** Browsers of one person. */
const MAX = 12;

type Keys = { publicKey: string; privateKey: string };
let keys: Keys | null = null;
function serverKeys(): Keys {
  if (keys) return keys;
  try {
    keys = JSON.parse(fs.readFileSync(FILE, "utf8")) as Keys;
  } catch (e) {
    // Only when there is no file: a file that can't be read must not be replaced.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    keys = webpush.generateVAPIDKeys();
    fs.writeFileSync(FILE, JSON.stringify(keys), { mode: 0o600 });
  }
  return keys;
}
export const pushKey = () => serverKeys().publicKey;

type Sub = { endpoint: string; p256dh: string; auth: string; origin: string };

/** This browser wants alerts. They stop when its login ends. */
export function subscribe(uid: number, login: string, origin: string, input: unknown) {
  const s = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const bad = () => new HttpError("This browser gave no address for alerts.");
  const text = (v: unknown, max: number) => {
    if (typeof v !== "string" || !v || v.length > max) throw bad();
    return v;
  };
  const endpoint = text(s.endpoint, 1000);
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw bad();
  }
  if (url.protocol !== "https:" || url.port || url.username || !SERVICES.test(url.hostname)) throw new HttpError("Alerts are not possible with this browser. Try Safari, Chrome, Edge or Firefox.");
  db()
    .prepare("INSERT INTO push_subs (endpoint, user_id, login, p256dh, auth, origin, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, login = excluded.login, p256dh = excluded.p256dh, auth = excluded.auth, origin = excluded.origin, at = excluded.at")
    .run(endpoint, uid, login, text(s.keys?.p256dh, 200), text(s.keys?.auth, 100), origin, Date.now());
  db().prepare("DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY at DESC LIMIT ?)").run(uid, uid, MAX);
}

export function unsubscribe(uid: number, endpoint: unknown) {
  db().prepare("DELETE FROM push_subs WHERE user_id = ? AND endpoint = ?").run(uid, String(endpoint ?? ""));
}

export type Alert = { title: string; body: string; /** Page to open, e.g. "/zone". */ url: string; /** When the app is open somewhere, stay on that page. */ stay?: boolean; /** A new alert with the same tag takes the place of the old one. */ tag: string };

/** To every browser of this person that allowed alerts (`only`: one of them). Returns how many were accepted. */
export async function push(uid: number, alert: Alert, ttl: number, only?: string): Promise<number> {
  const subs = db().prepare("SELECT p.* FROM push_subs p JOIN logins l ON l.token_hash = p.login AND l.user_id = p.user_id WHERE p.user_id = ? AND (? IS NULL OR p.endpoint = ?)").all(uid, only ?? null, only ?? null) as Sub[];
  if (!subs.length) return 0;
  const done = await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(alert), { vapidDetails: { subject: s.origin, ...serverKeys() }, TTL: ttl, urgency: "high", timeout: 15_000 });
        return true;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // The browser took the permission back, or the app was removed.
        if (code === 404 || code === 410) db().prepare("DELETE FROM push_subs WHERE endpoint = ?").run(s.endpoint);
        else console.error(`Alert not sent (${code ?? (e as Error).message})`);
        return false;
      }
    }),
  );
  return done.filter(Boolean).length;
}
