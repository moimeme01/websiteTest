/**
 * Messages of the Support page. Each one is first kept in the database, then
 * mailed. When the mail fails, the message is still on the Admin page, where
 * it can be sent again.
 */
import { db, logEvent } from "./db";
import { HttpError, type User } from "./auth";
import { mailMissing, mailProblem, sendMail } from "./mail";
import { SUPPORT_KINDS, type SupportKind } from "@/config/support";
import pkg from "@/package.json";

export type SupportMessage = { id: number; username: string; name: string; kind: SupportKind; email: string; text: string; device: string; at: number; sent_at: number | null; error: string };

const MAX_PER_HOUR = 5;
export const EMAIL = /^[^\s@<>",;:()\\]+@[^\s@<>",;:()\\]+\.[^\s@<>",;:()\\]{2,}$/;

/** The address this person used last time. */
export const lastEmail = (uid: number) => (db().prepare("SELECT email FROM support WHERE user_id = ? AND email <> '' ORDER BY id DESC LIMIT 1").get(uid) as { email: string } | undefined)?.email ?? "";

export function askSupport(user: User, b: { kind?: unknown; email?: unknown; text?: unknown }, device: string): number {
  const kind = SUPPORT_KINDS.find((k) => k.id === b.kind);
  if (!kind) throw new HttpError("Choose what your message is about.");
  const text = String(b.text ?? "").trim();
  if (text.length < 5) throw new HttpError("Write a few words first.");
  if (text.length > 4000) throw new HttpError("This message is too long (4000 characters at most).");
  const email = String(b.email ?? "").trim();
  if (email ? email.length > 200 || !EMAIL.test(email) : kind.answer) throw new HttpError("Give an email address, so we can answer you.");
  const since = Date.now() - 3_600_000;
  if ((db().prepare("SELECT COUNT(*) n FROM support WHERE user_id = ? AND at > ?").get(user.id, since) as { n: number }).n >= MAX_PER_HOUR) throw new HttpError("You sent several messages already. Try again in an hour.", 429);
  const id = Number(db().prepare("INSERT INTO support (user_id, username, name, kind, email, text, device, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(user.id, user.username, user.name, kind.id, email, text, device.slice(0, 200), Date.now()).lastInsertRowid);
  logEvent("support", user.username, `Support message: ${kind.name.toLowerCase()}`);
  return id;
}

/** Mail one message, and remember how it went. */
export async function mailSupport(id: number): Promise<boolean> {
  const m = db().prepare("SELECT * FROM support WHERE id = ?").get(id) as SupportMessage | undefined;
  if (!m) throw new HttpError("This message is gone.", 404);
  const kind = SUPPORT_KINDS.find((k) => k.id === m.kind)?.name ?? m.kind;
  try {
    await sendMail({
      subject: `[Study tracker] ${kind} from ${m.name}`,
      text: `${m.text}\n\n---\n${kind} from ${m.name} (@${m.username})\nAnswer to: ${m.email || "no address given"}\nVersion ${pkg.version}\n${m.device}\n`,
      replyTo: m.email ? { name: m.name, address: m.email } : undefined,
    });
    db().prepare("UPDATE support SET sent_at = ?, error = '' WHERE id = ?").run(Date.now(), id);
    return true;
  } catch (e) {
    db().prepare("UPDATE support SET error = ? WHERE id = ?").run(mailProblem(e), id);
    return false;
  }
}

export function supportInbox() {
  return { missing: mailMissing(), messages: db().prepare("SELECT id, username, name, kind, email, text, device, at, sent_at, error FROM support ORDER BY id DESC LIMIT 200").all() as SupportMessage[] };
}
export const dropSupport = (id: number) => void db().prepare("DELETE FROM support WHERE id = ?").run(id);
