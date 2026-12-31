/**
 * Forgotten passwords (server side).
 *
 * Somebody who can't log in asks for a code. The admin gets a mail, checks the
 * request on the Admin page and says yes or no. After a yes the code goes to
 * the address in the request. It works once, for a day. Until then nothing
 * changes: the old password still works.
 */
import { randomInt } from "node:crypto";
import { db, getAppSettings, logEvent } from "./db";
import { HttpError, checkPassword, deviceName, dropLogins, hashPassword, limitPerAddress, setPassword, userById, userByName, validPassword, type User } from "./auth";
import { mailProblem, sendMail } from "./mail";
import { EMAIL } from "./support";
import { fmtAgo } from "./time";
import { RESET_CODE_MS, RESET_OPEN_MS, RESET_TRIES } from "@/config/accounts";

type Row = { id: number; user_id: number; email: string; note: string; device: string; at: number; state: "open" | "refused" | "approved" | "used"; code_hash: string; code_until: number | null; tries: number; mailed: number; error: string };

const DAY = 86_400_000;
/** Mails to the admin: at most this many a day for one account, and for all of them. */
const PER_ACCOUNT = 4;
const PER_DAY = 30;
/** Answered requests stay on the Admin page this long. */
const KEEP_MS = 30 * DAY;
/** Wrong passwords in one day that are still normal for somebody who forgot theirs. */
const NORMAL_WRONG = 10;

const count = (sql: string, ...a: unknown[]) => (db().prepare(`SELECT COUNT(*) n FROM ${sql}`).get(...a) as { n: number }).n;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const line = (s: string) => s.replace(/\s+/g, " ").trim();
const when = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
/** No letters or digits that look alike (0 and O, 1 and I and L). */
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 8 }, (_, i) => (i === 4 ? "-" : "") + LETTERS[randomInt(LETTERS.length)]).join("");
const plain = (code: unknown) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

const page = (body: string) => `<div style="font:16px/1.5 -apple-system,'Segoe UI',sans-serif;color:#1d1d1b;max-width:560px">${body}</div>`;
const button = (href: string, text: string) => `<p><a href="${esc(href)}" style="display:inline-block;padding:12px 20px;background:#b4531f;color:#fff;font-weight:700;text-decoration:none;border:2px solid #1d1d1b;border-radius:6px">${text}</a></p>`;

/** Ask for a code. Whoever asks never learns if the account exists. */
export async function askReset(b: { username?: unknown; email?: unknown; note?: unknown }, ua: string) {
  const username = String(b.username ?? "").trim().replace(/^@/, "").slice(0, 20);
  const email = String(b.email ?? "").trim();
  if (!username) throw new HttpError("Give your username.");
  if (email.length > 200 || !EMAIL.test(email)) throw new HttpError("Give an email address, so the code can reach you.");
  await limitPerAddress("reset");
  const now = Date.now();
  const u = userByName(username);
  if (!u || u.disabled || u.is_demo) {
    logEvent("password", username, "Forgotten password: no such account");
    return;
  }
  const id = db()
    .transaction(() => {
      db().prepare("DELETE FROM resets WHERE at < ?").run(now - KEEP_MS);
      // Asked again with the same address: the admin already has that mail.
      if (count("resets WHERE user_id = ? AND email = ? AND state = 'open' AND at > ?", u.id, email, now - RESET_OPEN_MS)) return null;
      if (count("resets WHERE user_id = ? AND at > ?", u.id, now - DAY) >= PER_ACCOUNT || count("resets WHERE at > ?", now - DAY) >= PER_DAY) return null;
      return Number(db().prepare("INSERT INTO resets (user_id, email, note, device, at) VALUES (?, ?, ?, ?, ?)").run(u.id, email, line(String(b.note ?? "")).slice(0, 200), deviceName(ua), now).lastInsertRowid);
    })
    .immediate();
  if (!id) return;
  logEvent("password", u.username, "Forgot their password and asked for a code");
  // Nobody waits for the mail server, and the time of the answer tells nothing.
  void mailAdmin(id).catch((e) => console.error("Password mail:", e));
}

async function deliver(id: number, m: Parameters<typeof sendMail>[0]) {
  try {
    await sendMail(m);
    db().prepare("UPDATE resets SET mailed = 1, error = '' WHERE id = ?").run(id);
    return true;
  } catch (e) {
    db().prepare("UPDATE resets SET mailed = 0, error = ? WHERE id = ?").run(mailProblem(e), id);
    return false;
  }
}

async function mailAdmin(id: number) {
  const r = db().prepare("SELECT * FROM resets WHERE id = ?").get(id) as Row;
  const u = userById(r.user_id);
  const name = line(u.name);
  // Only an address that an admin confirmed: the one in this request could be a trap.
  const { siteUrl } = getAppSettings();
  const link = siteUrl && `${siteUrl}/login?check=1`;
  const rows = [`@${u.username} asks for a new password.`, `Answer to: ${r.email}`, ...(r.note ? [`"${r.note}"`] : []), `${when(r.at)}, ${r.device}`];
  const how = "Open the Admin page of the site, then Messages, to check this request.";
  const end = `Ask ${name} first, by phone or in a chat you already have with them. Not expected? Do nothing: the request ends by itself after ${RESET_OPEN_MS / DAY} days.`;
  await deliver(id, {
    subject: `[Study tracker] ${name} forgot their password`,
    text: `${rows.join("\n")}\n\n${link ? `Check this request:\n${link}` : how}\n\n${end}\n`,
    html: page(`<p>${rows.map(esc).join("<br>")}</p>${link ? button(link, "Check this request") : `<p>${how}</p>`}<p style="color:#55554f;font-size:14px">${esc(end)}</p>`),
  });
}

export type ResetCheck = { good: boolean; text: string };
/** What the app knows about a request, to compare it with. */
function checksOf(r: Row, u: User): ResetCheck[] {
  const out: ResetCheck[] = [];
  const logins = db().prepare("SELECT device, used_at FROM logins WHERE user_id = ? ORDER BY used_at DESC").all(u.id) as { device: string; used_at: number }[];
  const same = logins.find((l) => l.device === r.device);
  out.push(
    same
      ? { good: true, text: `They used the site ${fmtAgo(new Date(same.used_at))} from ${r.device}, the same kind of device.` }
      : { good: false, text: logins.length ? `The request comes from ${r.device}. They are logged in with ${[...new Set(logins.map((l) => l.device))].slice(0, 3).join(", ")}.` : `The request comes from ${r.device}. They are not logged in anywhere, so there is nothing to compare it with.` },
  );
  const known = count("support WHERE user_id = ? AND email = ? COLLATE NOCASE", u.id, r.email) + count("resets WHERE user_id = ? AND email = ? COLLATE NOCASE AND state = 'used' AND id <> ?", u.id, r.email, r.id);
  const other = count("support WHERE user_id <> ? AND email = ? COLLATE NOCASE", u.id, r.email);
  out.push(known ? { good: true, text: "They used this email here before." } : other ? { good: false, text: "Somebody else used this email here before." } : { good: false, text: "This email was never used here before." });
  const asked = count("resets WHERE user_id = ? AND at > ? AND at <= ?", u.id, r.at - 7 * DAY, r.at);
  out.push(asked > 1 ? { good: false, text: `This is request number ${asked} in 7 days for this account.` } : { good: true, text: "It is the first request in 7 days." });
  const wrong = count("events WHERE kind = 'failed login' AND who = ? COLLATE NOCASE AND at > ? AND at <= ?", u.username, new Date(r.at - DAY).toISOString(), new Date(r.at).toISOString());
  out.push({ good: wrong <= NORMAL_WRONG, text: wrong > NORMAL_WRONG ? `${wrong} wrong passwords in the day before: somebody may be guessing.` : wrong ? `${wrong} wrong password${wrong === 1 ? "" : "s"} in the day before, which is normal.` : "No wrong passwords in the day before." });
  if (u.role === "admin") out.push({ good: false, text: "This account is an admin: whoever gets the code can see and change everything." });
  return out;
}

/** The requests on the Admin page: the open ones first. */
export function resetInbox() {
  const now = Date.now();
  const rows = db().prepare("SELECT * FROM resets ORDER BY state <> 'open', id DESC LIMIT 50").all() as Row[];
  return rows
    .map((r) => {
      const u = userById(r.user_id);
      const late = r.state === "open" ? r.at < now - RESET_OPEN_MS : r.state === "approved" && (r.code_until! < now || r.tries >= RESET_TRIES);
      const state = late ? ("ended" as const) : r.state;
      return { id: r.id, username: u.username, name: u.name, email: r.email, note: r.note, device: r.device, at: r.at, state, until: r.code_until, mailed: !!r.mailed, error: r.error, checks: state === "open" ? checksOf(r, u) : [] };
    })
    .sort((a, b) => Number(b.state === "open") - Number(a.state === "open"));
}
export type ResetRequest = ReturnType<typeof resetInbox>[number];

function openReset(id: number) {
  const r = db().prepare("SELECT * FROM resets WHERE id = ? AND state = 'open' AND at > ?").get(id, Date.now() - RESET_OPEN_MS) as Row | undefined;
  if (!r) throw new HttpError("This request is already answered, or it has ended.", 409);
  return r;
}

export function refuseReset(admin: User, id: number) {
  const r = openReset(id);
  db().prepare("UPDATE resets SET state = 'refused' WHERE id = ?").run(id);
  logEvent("admin", admin.username, `Refused a new password for: ${userById(r.user_id).username}`);
}

/** Yes: make the code and mail it. The admin sees it too, once. */
export async function approveReset(admin: User, id: number) {
  const r = openReset(id);
  const u = userById(r.user_id);
  if (u.id === admin.id) throw new HttpError("This is your own account. Run npm run reset-password on the server instead.");
  if (u.disabled) throw new HttpError("This account is switched off.");
  const code = newCode();
  const hash = await hashPassword(plain(code));
  const until = Date.now() + RESET_CODE_MS;
  db()
    .transaction(() => {
      if (!db().prepare("UPDATE resets SET state = 'approved', code_hash = ?, code_until = ?, tries = 0, mailed = 0, error = '' WHERE id = ? AND state = 'open'").run(hash, until, id).changes) throw new HttpError("This request is already answered.", 409);
      // One code at a time.
      db().prepare("UPDATE resets SET code_until = 0, code_hash = '' WHERE user_id = ? AND state = 'approved' AND id <> ?").run(u.id, id);
    })
    .immediate();
  logEvent("admin", admin.username, `Approved a new password for: ${u.username}`);
  const { siteUrl } = getAppSettings();
  const link = siteUrl && `${siteUrl}/forgot?code=1`;
  const valid = `It works once, for ${RESET_CODE_MS / 3_600_000} hours: until ${when(until)}.`;
  const end = "You did not ask for this? Do nothing: your password stays as it is.";
  const mailed = await deliver(id, {
    to: r.email,
    subject: "Your temporary code for the study tracker",
    text: `Hello ${line(u.name)},\n\nYour temporary code: ${code}\n${valid}\n\n${link ? `Choose a new password here:\n${link}` : 'Choose "Forgot your password?" on the login page, then "I have a code".'}\n\n${end}\n`,
    html: page(`<p>Hello ${esc(line(u.name))},</p><p>Your temporary code:</p><p style="font:700 28px monospace;letter-spacing:2px;margin:8px 0">${code}</p><p>${esc(valid)}</p>${link ? button(link, "Choose a new password") : ""}<p style="color:#55554f;font-size:14px">${end}</p>`),
  });
  return { code, until, mailed };
}

/** The code is right: set the new password and log out every device. Gives the user, to log this browser in. */
export async function finishReset(b: { username?: unknown; code?: unknown; password?: unknown }): Promise<User> {
  const password = validPassword(b.password);
  await limitPerAddress("reset-code", RESET_TRIES);
  const wrong = () => new HttpError("This code is not right, or it no longer works. Check your username, or ask for a new code.", 403);
  const u = userByName(String(b.username ?? "").trim().replace(/^@/, "").slice(0, 60));
  const r = u && !u.disabled ? (db().prepare("SELECT * FROM resets WHERE user_id = ? AND state = 'approved' AND code_until > ? AND code_hash <> '' ORDER BY id DESC LIMIT 1").get(u.id, Date.now()) as Row | undefined) : undefined;
  // Counted before the slow check, so many tries at the same moment don't slip through.
  const counted = !!r && !!db().prepare("UPDATE resets SET tries = tries + 1 WHERE id = ? AND tries < ?").run(r.id, RESET_TRIES).changes;
  const good = await checkPassword(plain(b.code), counted ? r!.code_hash : "");
  if (!u || !r || !good) {
    logEvent("failed login", String(b.username ?? "").trim().slice(0, 60), "Wrong code for a forgotten password");
    throw wrong();
  }
  // Only one of two requests at the same moment gets it.
  if (!db().prepare("UPDATE resets SET state = 'used', code_hash = '' WHERE id = ? AND state = 'approved' AND code_hash = ?").run(r.id, r.code_hash).changes) throw wrong();
  await setPassword(u.id, password);
  dropLogins(u.id);
  logEvent("password", u.username, "Chose a new password with a code");
  return userById(u.id);
}
