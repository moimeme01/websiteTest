/**
 * Locked out? Give an account a temporary password, from the server itself.
 * You choose a new password at the next login. Other accounts and all study
 * data stay as they are.
 *
 *   npm run reset-password            lists the accounts
 *   npm run reset-password -- <name>  makes the temporary password
 */
import Database from "better-sqlite3";
import { randomBytes, scryptSync } from "node:crypto";
import path from "node:path";

const db = new Database(path.resolve(process.env.AIRPORT_DB || "data/airport.db"), { fileMustExist: true });
const name = process.argv[2];
const user = name && db.prepare("SELECT id, username FROM users WHERE username = ? AND is_demo = 0").get(name);
if (!user) {
  if (name) console.error(`There is no account called "${name}".`);
  console.log("Accounts:");
  for (const u of db.prepare("SELECT username, role FROM users WHERE is_demo = 0 ORDER BY id").all()) console.log(`  ${u.username}${u.role === "admin" ? " (admin)" : ""}`);
  console.log("\nUse: npm run reset-password -- <username>");
  process.exit(name ? 1 : 0);
}
// Same format as hashPassword() in lib/auth.ts.
const password = randomBytes(9).toString("base64url");
const salt = randomBytes(16);
const hash = `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex")}`;
db.prepare("UPDATE users SET pass_hash = ?, must_change = 1, disabled = 0 WHERE id = ?").run(hash, user.id);
db.prepare("DELETE FROM logins WHERE user_id = ?").run(user.id);
console.log(`Temporary password for ${user.username}: ${password}`);
