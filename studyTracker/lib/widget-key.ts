/**
 * The key of the timer page in Safari (/widget), for a login of the app on the
 * Home Screen of an iPhone or iPad: Safari does not share its logins. The key
 * shows the time on the timer and nothing else, and it ends with that login.
 */
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { currentTokenHash, userById } from "./auth";
import { LOGIN_IDLE_MS } from "@/config/accounts";

/** My key. The same one each time, so that a page that is open keeps working. */
export async function widgetKey(): Promise<string> {
  const login = await currentTokenHash();
  db().prepare("UPDATE logins SET widget_key = ? WHERE token_hash = ? AND widget_key IS NULL").run(randomBytes(24).toString("base64url"), login);
  return (db().prepare("SELECT widget_key k FROM logins WHERE token_hash = ?").get(login) as { k: string }).k;
}

/** Whose key this is. */
export function userOfKey(key: unknown): number | null {
  if (typeof key !== "string" || key.length < 20) return null;
  const row = db().prepare("SELECT user_id id FROM logins WHERE widget_key = ? AND used_at > ?").get(key, Date.now() - LOGIN_IDLE_MS) as { id: number } | undefined;
  const user = row && userById(row.id);
  return user && !user.disabled ? user.id : null;
}
