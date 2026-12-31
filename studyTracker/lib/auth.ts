import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, getAppSettings, giveIslands, logEvent, nowIso } from "./db";
import { LOGIN_GRACE_MS, LOGIN_IDLE_MS, LOGIN_IDLE_SHORT_MS, LOGIN_MAX_MS, MAX_TRIES, MIN_PASSWORD, TRIES_WINDOW_MS } from "@/config/accounts";

export type User = {
  id: number;
  username: string;
  name: string;
  role: "admin" | "user";
  disabled: number;
  is_demo: number;
  must_change: number;
  created_at: string;
  last_seen_at: string | null;
  island_shape: number;
  island_seed: number;
};
const USER_COLS = "id, username, name, role, disabled, is_demo, must_change, created_at, last_seen_at, island_shape, island_seed";

const COOKIE = "airport_login";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** An error whose message is safe to show, with its HTTP status. */
export class HttpError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/* ---------- Passwords ---------- */

const scrypt = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) => scryptCb(pw.normalize("NFKC"), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await scrypt(pw, salt)).toString("hex")}`;
}
export async function checkPassword(pw: string, stored: string) {
  const [kind, salt, key] = stored.split("$");
  // Unknown account: do the same work, so the answer takes as long.
  if (kind !== "scrypt" || !salt || !key) {
    await scrypt(pw, Buffer.alloc(16));
    return false;
  }
  return timingSafeEqual(await scrypt(pw, Buffer.from(salt, "hex")), Buffer.from(key, "hex"));
}
export function validPassword(pw: unknown): string {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD) throw new HttpError(`Use at least ${MIN_PASSWORD} characters for the password.`);
  if (pw.length > 200) throw new HttpError("This password is too long.");
  return pw;
}
export const tempPassword = () => randomBytes(9).toString("base64url");

/* ---------- Slow down password guessing ---------- */

declare global {
  // eslint-disable-next-line no-var
  var __airportTries: Map<string, number[]> | undefined;
}
const tries = (): Map<string, number[]> => (globalThis.__airportTries ??= new Map());
const recent = (key: string) => (tries().get(key) ?? []).filter((t) => t > Date.now() - TRIES_WINDOW_MS);
/** At most `max` of these in the window of TRIES_WINDOW_MS, for one network address. */
export async function limitPerAddress(kind: string, max = MAX_TRIES) {
  const key = `${kind}|${await clientIp()}`;
  if (recent(key).length >= max) throw new HttpError("Too many tries. Wait 15 minutes and try again.", 429);
  addTry([key]);
}
function assertTries(keys: string[]) {
  if (keys.some((k) => recent(k).length >= MAX_TRIES)) throw new HttpError("Too many tries. Wait 15 minutes and try again.", 429);
}
function addTry(keys: string[]) {
  if (tries().size > 5000) tries().clear();
  for (const k of keys) tries().set(k, [...recent(k), Date.now()]);
}

/* ---------- Accounts ---------- */

export const userById = (id: number) => (db().prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).get(id) as User) ?? null;
export const userByName = (username: string) => (db().prepare(`SELECT ${USER_COLS} FROM users WHERE username = ?`).get(username) as User) ?? null;
export const realUserCount = () => (db().prepare("SELECT COUNT(*) n FROM users WHERE is_demo = 0").get() as { n: number }).n;

/** Study data from before accounts existed, waiting for the first account. */
export const unclaimedSessions = () => (db().prepare("SELECT COUNT(*) n FROM sessions WHERE user_id IS NULL").get() as { n: number }).n;

const NAME_RULE = "Username: 3 to 20 letters, numbers, dots, dashes or underscores.";
const validName = (s: string) => /^[a-zA-Z0-9_.-]{3,20}$/.test(s);
/** Username checks allowed per network address, in the window of TRIES_WINDOW_MS. */
const MAX_CHECKS = 150;

/** Is this username free? (Capitals don't matter: "Tom" and "tom" are the same.) */
export async function checkUsername(input: string): Promise<{ state: "free" | "taken" | "invalid"; message: string; idea?: string }> {
  if (realUserCount() > 0 && getAppSettings().signup === "closed") throw new HttpError("New accounts are closed. Ask the admin.", 403);
  const username = input.trim();
  if (!validName(username)) return { state: "invalid", message: NAME_RULE };
  const key = `check|${await clientIp()}`;
  if (recent(key).length >= MAX_CHECKS) throw new HttpError("Too many tries. Wait 15 minutes and try again.", 429);
  addTry([key]);
  if (!userByName(username)) return { state: "free", message: `@${username} is free.` };
  let idea: string | undefined;
  for (let n = 2; n < 100 && !idea; n++) {
    const next = `${username.slice(0, 18)}${n}`;
    if (!userByName(next)) idea = next;
  }
  return { state: "taken", message: `@${username} is already taken.`, idea };
}

export async function register(input: { username?: unknown; name?: unknown; password?: unknown; code?: unknown }): Promise<{ user: User; first: boolean }> {
  const username = String(input.username ?? "").trim();
  const name = String(input.name ?? "").trim().slice(0, 40);
  if (!validName(username)) throw new HttpError(NAME_RULE);
  const password = validPassword(input.password);
  if (realUserCount() > 0) {
    const app = getAppSettings();
    if (app.signup === "closed") throw new HttpError("New accounts are closed. Ask the admin.", 403);
    if (app.signup === "code") {
      const keys = [`code|${await clientIp()}`];
      assertTries(keys);
      if (!app.inviteCode || String(input.code ?? "").trim() !== app.inviteCode) {
        addTry(keys);
        throw new HttpError("This invite code is not right.", 403);
      }
    }
  }
  const hash = await hashPassword(password);
  return db().transaction(() => {
    if (userByName(username)) throw new HttpError("This username is taken.", 409);
    // The first account runs the site, and takes over the data from before 3.0.
    const first = realUserCount() === 0;
    const id = Number(
      db().prepare("INSERT INTO users (username, name, pass_hash, role, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)").run(username, name || username, hash, first ? "admin" : "user", nowIso(), nowIso()).lastInsertRowid,
    );
    giveIslands(db());
    if (first) for (const t of ["courses", "activities", "sessions", "settings"]) db().prepare(`UPDATE ${t} SET user_id = ? WHERE user_id IS NULL`).run(id);
    logEvent("account", username, first ? "First account created (admin)" : "Account created");
    return { user: userById(id), first };
  })();
}

export async function login(input: { username?: unknown; password?: unknown }): Promise<User> {
  const username = String(input.username ?? "").trim().slice(0, 60);
  const ip = await clientIp();
  const keys = [`user|${username.toLowerCase()}|${ip}`, `ip|${ip}`, `user|${username.toLowerCase()}`];
  assertTries([keys[0]]);
  // The address can be faked, so there is also a limit per address and per account.
  if (recent(keys[1]).length >= MAX_TRIES * 5 || recent(keys[2]).length >= MAX_TRIES * 5) throw new HttpError("Too many tries. Wait 15 minutes and try again.", 429);
  const row = db().prepare("SELECT id, pass_hash FROM users WHERE username = ?").get(username) as { id: number; pass_hash: string } | undefined;
  const good = await checkPassword(String(input.password ?? "").slice(0, 200), row?.pass_hash ?? "");
  if (!row || !good) {
    addTry(keys);
    logEvent("failed login", username);
    throw new HttpError("Wrong username or password.", 401);
  }
  const user = userById(row.id);
  if (user.disabled) throw new HttpError("This account is switched off. Ask the admin.", 403);
  tries().delete(keys[0]);
  return user;
}

export async function verifyOwnPassword(user: User, password: unknown) {
  const keys = [`own|${user.id}`];
  assertTries(keys);
  const row = db().prepare("SELECT pass_hash FROM users WHERE id = ?").get(user.id) as { pass_hash: string };
  if (!(await checkPassword(String(password ?? ""), row.pass_hash))) {
    addTry(keys);
    throw new HttpError("The current password is not right.", 403);
  }
}

export async function setPassword(userId: number, password: string, temporary = false) {
  const hash = await hashPassword(password);
  db().prepare("UPDATE users SET pass_hash = ?, must_change = ? WHERE id = ?").run(hash, temporary ? 1 : 0, userId);
  // A code for a forgotten password is of no use any more.
  db().prepare("UPDATE resets SET state = 'used', code_hash = '' WHERE user_id = ? AND state = 'approved'").run(userId);
}

/* ---------- Logins (tokens) ---------- */

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}

export function deviceName(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? "iPhone or iPad" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Unknown device";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "browser";
  return `${br} on ${os}`;
}

/** Log this browser in (call it from a route handler). */
export async function startLogin(user: User, remember: boolean) {
  const token = randomBytes(32).toString("base64url");
  const h = await headers();
  const now = Date.now();
  db().prepare("DELETE FROM logins WHERE used_at < ? OR created_at < ?").run(now - LOGIN_IDLE_MS - LOGIN_GRACE_MS, now - LOGIN_MAX_MS - LOGIN_GRACE_MS);
  db().prepare("INSERT INTO logins (token_hash, user_id, remember, device, created_at, used_at) VALUES (?, ?, ?, ?, ?, ?)").run(sha(token), user.id, remember ? 1 : 0, deviceName(h.get("user-agent") ?? ""), now, now);
  const https = (h.get("x-forwarded-proto") ?? "").startsWith("https") || (h.get("origin") ?? "").startsWith("https:");
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: https,
    path: "/",
    // The server decides when the login ends (see lookup); the cookie only has to outlive it.
    ...(remember ? { maxAge: Math.round((LOGIN_MAX_MS + LOGIN_GRACE_MS) / 1000) } : {}),
  });
}

export async function endLogin() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) db().prepare("DELETE FROM logins WHERE token_hash = ?").run(sha(token));
  jar.delete(COOKIE);
}

function lookup(token: string): User | null {
  const hash = sha(token);
  const l = db().prepare("SELECT * FROM logins WHERE token_hash = ?").get(hash) as { user_id: number; remember: number; created_at: number; used_at: number } | undefined;
  if (!l) return null;
  const now = Date.now();
  let ends = Math.min(l.used_at + (l.remember ? LOGIN_IDLE_MS : LOGIN_IDLE_SHORT_MS), l.created_at + LOGIN_MAX_MS);
  if (now > ends && db().prepare("SELECT 1 FROM sessions WHERE user_id = ? AND end_at IS NULL").get(l.user_id)) ends += LOGIN_GRACE_MS;
  const user = now > ends ? null : userById(l.user_id);
  if (!user || user.disabled) {
    db().prepare("DELETE FROM logins WHERE token_hash = ?").run(hash);
    return null;
  }
  if (now - l.used_at > 60_000) db().prepare("UPDATE logins SET used_at = ? WHERE token_hash = ?").run(now, hash);
  if (!user.last_seen_at || now - Date.parse(user.last_seen_at) > 30_000) db().prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(nowIso(), user.id);
  return user;
}

/** The logged-in user, or null. Read once per page render. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? lookup(token) : null;
});

/** For pages: the logged-in user, or off to the login page. Every page calls this itself. */
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

export async function currentTokenHash() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sha(token) : "";
}

export async function listLogins(userId: number) {
  const mine = await currentTokenHash();
  const rows = db().prepare("SELECT token_hash, device, created_at, used_at FROM logins WHERE user_id = ? ORDER BY used_at DESC").all(userId) as { token_hash: string; device: string; created_at: number; used_at: number }[];
  return rows.map((r) => ({ device: r.device, created_at: r.created_at, used_at: r.used_at, current: r.token_hash === mine }));
}

export function dropLogins(userId: number, exceptHash = "") {
  db().prepare("DELETE FROM logins WHERE user_id = ? AND token_hash <> ?").run(userId, exceptHash);
}
