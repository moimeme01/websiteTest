import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { ISLANDS } from "@/config/islands";

/**
 * SQLite database, shared by all accounts. The file lives in ./data/airport.db
 * (override with the AIRPORT_DB environment variable).
 *
 * Every study row (courses, activities, sessions, settings) belongs to one
 * user through `user_id`. Rows from versions before 3.0 have no owner yet:
 * the first account that is created takes them over (see lib/auth.ts).
 */
export const DB_PATH = process.env.AIRPORT_DB || path.join(process.cwd(), "data", "airport.db");

declare global {
  // eslint-disable-next-line no-var
  var __airportDb: Database.Database | undefined;
}

function open(): Database.Database {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  try {
    migrate(db);
  } catch (e) {
    db.close();
    throw e;
  }
  db.pragma("foreign_keys = ON");
  return db;
}

const hasTable = (db: Database.Database, t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
const hasColumn = (db: Database.Database, t: string, c: string) => (db.pragma(`table_info(${t})`) as { name: string }[]).some((x) => x.name === c);

function migrate(db: Database.Database) {
  // Before 3.0 the file held one person's data. Keep a copy before changing it.
  if (hasTable(db, "sessions") && !hasColumn(db, "sessions", "user_id")) {
    const copy = DB_PATH.replace(/(\.db)?$/, "-before-v3.db");
    if (!fs.existsSync(copy)) db.prepare("VACUUM INTO ?").run(copy);
  }
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        pass_hash TEXT NOT NULL DEFAULT '',        -- empty: nobody can log in (example friends)
        role TEXT NOT NULL DEFAULT 'user',         -- 'admin' or 'user'
        disabled INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,        -- example friend
        must_change INTEGER NOT NULL DEFAULT 0,    -- logged in with a temporary password
        created_at TEXT NOT NULL,
        last_seen_at TEXT
      );
      CREATE TABLE IF NOT EXISTS logins (
        token_hash TEXT PRIMARY KEY,               -- the token itself is only in the browser's cookie
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        remember INTEGER NOT NULL DEFAULT 1,
        device TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        used_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_logins_user ON logins(user_id);

      CREATE TABLE IF NOT EXISTS courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS activities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
        activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
        notes TEXT NOT NULL DEFAULT '',
        start_at TEXT NOT NULL,
        end_at TEXT,                 -- NULL while the timer runs
        paused_ms INTEGER NOT NULL DEFAULT 0,
        paused_at TEXT,              -- set while paused
        needs_details INTEGER NOT NULL DEFAULT 0, -- 1 = stopped, waiting for the end-session dialog
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS friendships (
        from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- who asked
        to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        accepted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        PRIMARY KEY (from_id, to_id)
      );
      CREATE INDEX IF NOT EXISTS idx_friend_to ON friendships(to_id);
      CREATE TABLE IF NOT EXISTS visits (
        visitor_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, -- a plane is at one gate at a time
        host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        since INTEGER NOT NULL,
        until INTEGER NOT NULL       -- pushed forward while the visitor's page is open
      );
      CREATE INDEX IF NOT EXISTS idx_visits_host ON visits(host_id);
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        text TEXT NOT NULL,
        at INTEGER NOT NULL          -- in the future while an example friend is "typing"
      );
      CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(from_id, to_id, at);
      CREATE TABLE IF NOT EXISTS support (          -- messages of the Support page
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL,
        device TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL,
        sent_at INTEGER,             -- when the mail left
        error TEXT NOT NULL DEFAULT '' -- why it did not
      );
      CREATE TABLE IF NOT EXISTS zone (             -- planes at the friends' zone, see lib/friends-zone.ts
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        gate INTEGER NOT NULL,
        since INTEGER NOT NULL,
        until INTEGER NOT NULL,      -- pushed forward while the page is open
        arrived INTEGER NOT NULL,    -- 0: still in the air
        session_id INTEGER,          -- studying here: the plane stays while this session runs, even with the page closed
        owner INTEGER REFERENCES users(id) ON DELETE CASCADE -- example friends: who asked for them
      );
      CREATE TABLE IF NOT EXISTS push_subs (        -- browsers that allowed alerts, see lib/push.ts
        endpoint TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        login TEXT NOT NULL,         -- logins.token_hash: no alerts after a log out
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        origin TEXT NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS zone_invites (     -- see lib/zone-invites.ts
        from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,
        answered INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (from_id, to_id)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS zone_messages (    -- the tower radio of the friends' zone, see lib/zone-chat.ts
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        gate INTEGER NOT NULL,       -- gives the colour
        text TEXT NOT NULL,
        at INTEGER NOT NULL          -- in the future while an example friend is "typing"
      );
      CREATE INDEX IF NOT EXISTS idx_zone_messages_at ON zone_messages(at);
      CREATE TABLE IF NOT EXISTS zone_heard (       -- who was there when it was said
        message_id INTEGER NOT NULL REFERENCES zone_messages(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, message_id)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS idx_zone_heard_message ON zone_heard(message_id);
      CREATE TABLE IF NOT EXISTS voice_messages (   -- the sound is a file in data/voice/, see lib/voice.ts
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        gate INTEGER NOT NULL,
        ms INTEGER NOT NULL,         -- its length
        peaks TEXT NOT NULL,         -- its shape, for the drawing
        at INTEGER NOT NULL          -- erased one day later
      );
      CREATE TABLE IF NOT EXISTS voice_heard (      -- who was there when it was sent, and may play it
        voice_id INTEGER NOT NULL REFERENCES voice_messages(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (user_id, voice_id)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS idx_voice_heard_voice ON voice_heard(voice_id);
      CREATE TABLE IF NOT EXISTS resets (           -- forgotten passwords, see lib/resets.ts
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT 'open', -- 'open', 'refused', 'approved' (the code works) or 'used'
        code_hash TEXT NOT NULL DEFAULT '', -- the code itself is only in the mail
        code_until INTEGER,
        tries INTEGER NOT NULL DEFAULT 0,
        mailed INTEGER NOT NULL DEFAULT 0,  -- the last mail (to the admin, or the code) left
        error TEXT NOT NULL DEFAULT ''      -- why it did not
      );
      CREATE INDEX IF NOT EXISTS idx_resets_user ON resets(user_id);
      CREATE TABLE IF NOT EXISTS postcards (        -- the picture is a file in data/postcards/, see lib/postcards.ts
        id TEXT PRIMARY KEY,         -- random, part of the link
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        words TEXT NOT NULL DEFAULT '',
        at INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        kind TEXT NOT NULL,
        who TEXT NOT NULL DEFAULT '',
        detail TEXT NOT NULL DEFAULT ''
      );
    `);
    for (const t of ["courses", "activities", "sessions"])
      if (!hasColumn(db, t, "user_id")) db.exec(`ALTER TABLE ${t} ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE`);
    // Last sign of life from the page while the timer runs, to offer a choice after a long gap.
    if (!hasColumn(db, "sessions", "ping_at")) db.exec("ALTER TABLE sessions ADD COLUMN ping_at TEXT");

    // 0 while the plane is still in the air: its place is reserved, but nobody sees it yet.
    if (!hasColumn(db, "visits", "arrived")) db.exec("ALTER TABLE visits ADD COLUMN arrived INTEGER NOT NULL DEFAULT 1");

    // The queue in the sky of the friends' zone: when a plane asked to land, and when it was allowed to.
    if (!hasColumn(db, "zone", "approach")) db.exec("ALTER TABLE zone ADD COLUMN approach INTEGER; ALTER TABLE zone ADD COLUMN cleared INTEGER");

    // The timer page in Safari, see lib/widget-key.ts.
    if (!hasColumn(db, "logins", "widget_key")) db.exec("ALTER TABLE logins ADD COLUMN widget_key TEXT");

    // A break in the lounge, see lib/lounge.ts.
    if (!hasColumn(db, "zone", "break_until")) db.exec("ALTER TABLE zone ADD COLUMN break_from INTEGER; ALTER TABLE zone ADD COLUMN break_until INTEGER; ALTER TABLE zone ADD COLUMN break_told INTEGER NOT NULL DEFAULT 0");

    // The session of a plane on an island ended: when, and since when the app asks where to go now.
    if (!hasColumn(db, "zone", "stopped_at")) db.exec("ALTER TABLE zone ADD COLUMN stopped_at INTEGER; ALTER TABLE zone ADD COLUMN asked_at INTEGER");

    // Said in the lounge: only for the people in it.
    for (const t of ["zone_messages", "voice_messages"]) if (!hasColumn(db, t, "lounge")) db.exec(`ALTER TABLE ${t} ADD COLUMN lounge INTEGER NOT NULL DEFAULT 0`);

    // Private islands, see lib/private-islands.ts. A plane without an island is on the friends' one.
    db.exec(`
      CREATE TABLE IF NOT EXISTS islands (
        id INTEGER PRIMARY KEY AUTOINCREMENT, -- never used twice
        at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS island_guests (    -- who may see it and fly there
        island_id INTEGER NOT NULL REFERENCES islands(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        at INTEGER NOT NULL,         -- when they were invited
        been INTEGER NOT NULL DEFAULT 0, -- they flew there: they may come back
        PRIMARY KEY (user_id, island_id)
      ) WITHOUT ROWID;
    `);
    for (const t of ["zone", "zone_invites"]) if (!hasColumn(db, t, "island")) db.exec(`ALTER TABLE ${t} ADD COLUMN island INTEGER REFERENCES islands(id) ON DELETE CASCADE`);
    // Noah accepted my place to meet: this invitation is his answer, and my plane takes off by itself.
    if (!hasColumn(db, "zone_invites", "agreed")) db.exec("ALTER TABLE zone_invites ADD COLUMN agreed INTEGER NOT NULL DEFAULT 0");
    db.exec(`
      CREATE TABLE IF NOT EXISTS meetings (         -- see lib/meetings.ts
        from_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        place TEXT NOT NULL,         -- 'new' (a private island) or 'friends'
        at INTEGER NOT NULL,
        refused INTEGER NOT NULL DEFAULT 0
      );
    `);
    // Only a number: it stays when the island is gone, so its messages never move to another place.
    if (!hasColumn(db, "voice_messages", "island")) db.exec("ALTER TABLE voice_messages ADD COLUMN island INTEGER");

    if (!hasColumn(db, "zone_messages", "island")) {
      db.exec("ALTER TABLE zone_messages ADD COLUMN island INTEGER");
      // Where the older ones were said is not known: they are for the logbook only (-1 is no island).
      db.exec("UPDATE zone_messages SET island = -1");
    }

    // The logbook, see lib/diary.ts. The hours are read from the sessions; only the recap of the radio is kept.
    db.exec(`
      CREATE TABLE IF NOT EXISTS diary (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        place INTEGER NOT NULL DEFAULT 0, -- the number of the island, 0: the friends' zone
        day TEXT NOT NULL,           -- yyyy-mm-dd
        radio TEXT NOT NULL,         -- JSON, see lib/radio-recap.ts
        PRIMARY KEY (user_id, place, day)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS diary_done (day TEXT PRIMARY KEY); -- the last day that was written
      CREATE TABLE IF NOT EXISTS lounge_recaps (    -- the last recap of each lounge, shown on its radio
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        place INTEGER NOT NULL,
        day TEXT NOT NULL,
        radio TEXT NOT NULL,
        PRIMARY KEY (user_id, place)
      ) WITHOUT ROWID;
    `);
    // The first build of 4.7 had one logbook for all places: it is the one of the friends' zone now.
    if (!hasColumn(db, "diary", "place"))
      db.exec(`
        ALTER TABLE diary RENAME TO diary_old;
        CREATE TABLE diary (
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          place INTEGER NOT NULL DEFAULT 0,
          day TEXT NOT NULL,
          radio TEXT NOT NULL,
          PRIMARY KEY (user_id, place, day)
        ) WITHOUT ROWID;
        INSERT INTO diary (user_id, day, radio) SELECT user_id, day, radio FROM diary_old;
        DROP TABLE diary_old;
      `);

    // A private island with a name stays when everybody has left. Its owner says who may come.
    if (!hasColumn(db, "islands", "name")) db.exec("ALTER TABLE islands ADD COLUMN name TEXT; ALTER TABLE islands ADD COLUMN owner INTEGER REFERENCES users(id) ON DELETE SET NULL");
    // `told`: they answered "Not now" to the pass on their screen. `seen`: the newest page of its logbook that they read.
    if (!hasColumn(db, "island_guests", "told")) db.exec("ALTER TABLE island_guests ADD COLUMN told INTEGER NOT NULL DEFAULT 0; ALTER TABLE island_guests ADD COLUMN seen TEXT NOT NULL DEFAULT ''");
    // The island with a name where this session was studied, for its logbook.
    if (!hasColumn(db, "sessions", "island")) db.exec("ALTER TABLE sessions ADD COLUMN island INTEGER");

    // Every account has its own island: a shape (config/islands.ts) and a seed for its coast.
    if (!hasColumn(db, "users", "island_shape")) db.exec("ALTER TABLE users ADD COLUMN island_shape INTEGER; ALTER TABLE users ADD COLUMN island_seed INTEGER");
    giveIslands(db);

    if (!hasTable(db, "settings") || !hasColumn(db, "settings", "user_id")) {
      const old = hasTable(db, "settings");
      if (old) db.exec("ALTER TABLE settings RENAME TO settings_old");
      db.exec(`
        CREATE TABLE settings (
          user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          key TEXT NOT NULL,
          value TEXT NOT NULL
        );
        CREATE UNIQUE INDEX idx_settings_user_key ON settings(user_id, key);
      `);
      if (old) db.exec("INSERT INTO settings (key, value) SELECT key, value FROM settings_old; DROP TABLE settings_old;");
    }
    db.exec(`
      DROP INDEX IF EXISTS idx_sessions_start;
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, start_at);
      CREATE INDEX IF NOT EXISTS idx_courses_user ON courses(user_id);
      CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id);
    `);
  })();
}

export function db(): Database.Database {
  if (!globalThis.__airportDb) globalThis.__airportDb = open();
  return globalThis.__airportDb;
}

export const nowIso = () => new Date().toISOString();

/* ---------- App-wide settings (admin page) ---------- */

export type AppSettings = {
  /** Who can create an account: anyone, only with the invite code, or nobody. */
  signup: "open" | "code" | "closed";
  inviteCode: string;
  /** Message shown to everybody at the top of the dashboard ("" = none). */
  announcement: string;
  /** The example (AI) friends are hidden everywhere. Their data stays in the database. */
  hideExamples: boolean;
  /** Address of the site, for the links in mails. The Admin page fills it in when an admin opens it. */
  siteUrl: string;
};

export function getAppSettings(): AppSettings {
  const out: Record<string, unknown> = { signup: "open", inviteCode: "", announcement: "", hideExamples: false, siteUrl: "" };
  for (const r of db().prepare("SELECT key, value FROM app_settings").all() as { key: string; value: string }[]) out[r.key] = JSON.parse(r.value);
  return out as AppSettings;
}
export function saveAppSettings(patch: Partial<AppSettings>) {
  const st = db().prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  for (const [k, v] of Object.entries(patch)) st.run(k, JSON.stringify(v));
}

/** SQL condition on `users u`: this account can be seen (example friends can be hidden on the Admin page). */
export const visibleUser = () => (getAppSettings().hideExamples ? "u.is_demo = 0" : "1");

/** Line in the activity log of the admin page (the last 1000 are kept). */
export function logEvent(kind: string, who: string, detail = "") {
  const r = db().prepare("INSERT INTO events (at, kind, who, detail) VALUES (?, ?, ?, ?)").run(nowIso(), kind, who.slice(0, 60), detail.slice(0, 200));
  if (Number(r.lastInsertRowid) % 50 === 0) db().prepare("DELETE FROM events WHERE id <= ?").run(Number(r.lastInsertRowid) - 1000);
}

/** Draw a random island for every account that has none, among the shapes the fewest people have. */
export function giveIslands(db: Database.Database) {
  const waiting = db.prepare("SELECT id FROM users WHERE island_shape IS NULL ORDER BY is_demo, id").all() as { id: number }[];
  if (!waiting.length) return;
  const used = ISLANDS.map(() => 0);
  for (const u of db.prepare("SELECT island_shape AS s FROM users WHERE island_shape IS NOT NULL").all() as { s: number }[]) if (u.s in used) used[u.s]++;
  for (const { id } of waiting) {
    const least = Math.min(...used);
    const free = used.flatMap((n, i) => (n === least ? [i] : []));
    const shape = free[Math.floor(Math.random() * free.length)];
    used[shape]++;
    db.prepare("UPDATE users SET island_shape = ?, island_seed = ? WHERE id = ?").run(shape, Math.floor(Math.random() * 1e6), id);
  }
}
