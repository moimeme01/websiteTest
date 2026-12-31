/**
 * Mail of the Support page and of forgotten passwords. The mailbox is set in the file `mail.env`, next to
 * the database (so data/mail.env): git ignores that folder and an update of the
 * app never touches it. See mail.env.example. A variable of the same name in
 * the environment wins. The file is read again for every message, so a change
 * works at once, without a restart. Never put the password anywhere else.
 */
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { DB_PATH } from "./db";

export const MAIL_FILE = path.join(path.dirname(DB_PATH), "mail.env");
const KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM", "MAIL_TO", "SUPPORT_PHONE"] as const;
type Key = (typeof KEYS)[number];

function read(): Partial<Record<Key, string>> {
  const out: Partial<Record<Key, string>> = {};
  let file = "";
  try {
    file = fs.readFileSync(MAIL_FILE, "utf8");
  } catch {
    /* no file: only the environment */
  }
  for (const line of file.split(/\r?\n/)) {
    // KEY=value. Everything after the first "=" is the value, so a password may hold # or =.
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !KEYS.includes(m[1] as Key)) continue;
    const quoted = /^(["'])(.*)\1$/.exec(m[2]);
    out[m[1] as Key] = quoted ? quoted[2] : m[2];
  }
  for (const k of KEYS) if (process.env[k]) out[k] = process.env[k];
  return out;
}

/** Phone number on the Support page ("" = not shown). */
export const supportPhone = () => read().SUPPORT_PHONE ?? "";

/** What is still missing before mail can leave. Empty: ready. Never tells the values. */
export function mailMissing(): string[] {
  const c = read();
  return (["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"] as const).filter((k) => !c[k]);
}

export async function sendMail(m: { /** Somebody else than the mailbox of the site. */ to?: string; subject: string; text: string; html?: string; replyTo?: { name: string; address: string } }) {
  const c = read();
  const missing = mailMissing();
  if (missing.length) throw new Error(`Not set in mail.env: ${missing.join(", ")}`);
  const port = Number(c.SMTP_PORT) || 587;
  const transport = nodemailer.createTransport({
    host: c.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465, // 587: the password only goes out once the line is encrypted
    auth: { user: c.SMTP_USER!, pass: c.SMTP_PASSWORD! },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  try {
    await transport.sendMail({ from: { name: "Airport study tracker", address: c.MAIL_FROM || c.SMTP_USER! }, to: c.MAIL_TO || c.SMTP_USER!, ...m });
  } finally {
    transport.close();
  }
}

/** The error of a failed mail in plain words, for the Admin page. */
export function mailProblem(e: unknown): string {
  const x = e as { code?: string; message?: string };
  if (x.code === "EAUTH") return "The mail server refused the login. Check SMTP_USER and SMTP_PASSWORD.";
  if (x.code === "EDNS" || x.code === "ENOTFOUND") return "The mail server was not found. Check SMTP_HOST.";
  if (x.code === "ETIMEDOUT" || x.code === "ECONNECTION" || x.code === "ESOCKET" || x.code === "ECONNREFUSED") return "No connection to the mail server. Check SMTP_HOST and SMTP_PORT.";
  if (x.code === "ETLS") return "The mail server offers no encrypted connection on this port.";
  return String(x.message ?? e).slice(0, 200);
}
