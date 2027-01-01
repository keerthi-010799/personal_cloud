const Database = require("better-sqlite3");
const path = require("path");

const DATABASE_PATH = path.join(__dirname, "mycloud.db");

const db = new Database(DATABASE_PATH);

// -----------------------------
// FILES TABLE
// -----------------------------
db.prepare(
  `
    CREATE TABLE IF NOT EXISTS files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        path TEXT NOT NULL,
        size INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        modified_at TEXT NOT NULL
    )
`,
).run();

// -----------------------------
// FILE INDEXES
// -----------------------------
db.prepare(
  `
    CREATE INDEX IF NOT EXISTS idx_files_path
    ON files(path)
`,
).run();

db.prepare(
  `
    CREATE INDEX IF NOT EXISTS idx_files_name
    ON files(name)
`,
).run();

// -----------------------------
// USERS TABLE
// -----------------------------
db.prepare(
  `
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
`,
).run();

// -----------------------------
// DATABASE READY
// -----------------------------
console.log("SQLite database connected successfully");
console.log(`Database location: ${DATABASE_PATH}`);

module.exports = db;
