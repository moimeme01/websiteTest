/**
 * Fill a SEPARATE database with demo data, to preview the app.
 * Your real database (data/airport.db) is never touched.
 *
 *   AIRPORT_DB=./data/demo.db node scripts/seed-demo.mjs
 *   AIRPORT_DB=./data/demo.db npm run dev
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const file = process.env.AIRPORT_DB;
if (!file || path.resolve(file) === path.resolve("data/airport.db")) {
  console.error("Set AIRPORT_DB to a demo file, e.g. AIRPORT_DB=./data/demo.db");
  process.exit(1);
}
fs.mkdirSync(path.dirname(file), { recursive: true });
if (fs.existsSync(file)) fs.rmSync(file);
const db = new Database(file);
db.exec(`
  CREATE TABLE courses (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE activities (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL, activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL, notes TEXT NOT NULL DEFAULT '', start_at TEXT NOT NULL, end_at TEXT, paused_ms INTEGER NOT NULL DEFAULT 0, paused_at TEXT, needs_details INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);
const now = new Date();
const iso = (d) => d.toISOString();
const courses = [
  ["Thermodynamics", "#8fa9bf"],
  ["Linear algebra", "#e0c55a"],
  ["Mechanics", "#e7a77a"],
  ["Programming", "#9bd3a4"],
  ["Economics", "#c7aee0"],
];
courses.forEach(([n, c]) => db.prepare("INSERT INTO courses (name, color, created_at) VALUES (?, ?, ?)").run(n, c, iso(now)));
["Reading", "Exercises", "Revision", "Past exams"].forEach((n) => db.prepare("INSERT INTO activities (name, created_at) VALUES (?, ?)").run(n, iso(now)));

// School year starting in September of this (or last) year.
const y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
let day = new Date(y, 8, 1);
while (day.getDay() !== 1) day.setDate(day.getDate() + 1); // first Monday
// DEMO_WEEKS=2 starts the demo only 2 weeks ago (last week + this week).
if (process.env.DEMO_WEEKS) {
  day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (day.getDay() !== 1) day.setDate(day.getDate() - 1);
  day.setDate(day.getDate() - 7 * (Number(process.env.DEMO_WEEKS) - 1));
}
const opened = new Date(day);
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ins = db.prepare("INSERT INTO sessions (course_id, activity_id, notes, start_at, end_at, created_at) VALUES (?, ?, ?, ?, ?, ?)");
const notes = ["Chapter summary", "Exercise sheet", "Lab report", "Flashcards", "", "Mock exam", ""];
let weekIdx = 0;
while (day < now) {
  if (day.getDay() === 1) weekIdx++;
  const skipWeek = !process.env.DEMO_WEEKS && weekIdx === 6; // one empty week → wreck easter egg
  const intensity = process.env.DEMO_WEEKS ? 2.2 : [0.6, 1.2, 2.5, 3.5, 5, 6.5][weekIdx % 6];
  if (!skipWeek && rnd() > 0.2) {
    const n = 1 + Math.floor(rnd() * 3);
    let t = new Date(day);
    t.setHours(9 + Math.floor(rnd() * 3), Math.floor(rnd() * 4) * 15);
    for (let i = 0; i < n; i++) {
      const dur = Math.round((intensity / n) * (0.6 + rnd() * 0.8) * 60) * 60000;
      const end = new Date(t.getTime() + dur);
      if (end > now) break;
      ins.run(1 + Math.floor(rnd() * 5), rnd() > 0.2 ? 1 + Math.floor(rnd() * 4) : null, notes[Math.floor(rnd() * notes.length)], iso(t), iso(end), iso(end));
      t = new Date(end.getTime() + (30 + rnd() * 90) * 60000);
    }
  }
  day.setDate(day.getDate() + 1);
}
db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("openedOn", JSON.stringify(key(opened)));
db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("name", JSON.stringify("Demo"));
console.log(`Demo data written to ${file}`);
