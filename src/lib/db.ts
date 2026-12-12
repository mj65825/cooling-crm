import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { migrate } from "./migrations.ts";

// Where the REAL database lives by default: a folder in the user's home directory,
// deliberately OUTSIDE the project folder. That keeps customer data out of the code
// repository, out of OneDrive's Desktop/Documents sync, and out of reach of any AI
// coding tool that is pointed at the project folder. Override with CRM_DB_PATH.
export function defaultDbPath(): string {
  return join(homedir(), "CoolingCRM-data", "crm.db");
}

// Open (and create or upgrade if needed) a CRM database. Pass ":memory:" in tests.
export function openDb(path: string): DatabaseSync {
  const inMemory = path === ":memory:";
  if (!inMemory) mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  // If an upgrade is needed on a file that already holds data, a backup copy is
  // written next to it first, e.g. crm.db.pre-upgrade-20261210T091500Z.bak
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  migrate(db, undefined, inMemory ? {} : { backupPath: `${path}.pre-upgrade-${stamp}.bak` });
  return db;
}

let shared: DatabaseSync | undefined;

// The app's single shared connection. Location: CRM_DB_PATH, else the default above.
export function getDb(): DatabaseSync {
  shared ??= openDb(process.env.CRM_DB_PATH ?? defaultDbPath());
  return shared;
}
