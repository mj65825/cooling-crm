import type { DatabaseSync } from "node:sqlite";
import { SCHEMA } from "./schema.ts";

// ============================================================================
// DATABASE UPGRADES. READ THIS BEFORE CHANGING THE DATABASE.
//
// The database file remembers which version it is (SQLite "user_version").
// When the app starts it applies any migrations the file has not had yet,
// in order, each one all-or-nothing, after saving a backup copy.
//
// RULES (they protect the business's real data):
//  1. NEVER edit a migration that has already been released. Once real data
//     exists, migration 1 is frozen. Add a NEW migration instead.
//  2. To change the database: append { version: N+1, name, sql } to MIGRATIONS.
//     Example: add a column
//       { version: 2, name: "add deal region",
//         sql: "alter table deals add column region text;" }
//  3. Migrations only move forward. There is no automatic "undo": the backup
//     file written just before the upgrade is the way back.
//  4. Changing or dropping a column in SQLite needs a table rebuild (create new
//     table, copy rows, drop old, rename). Do that carefully and test it with
//     records in the table, as migrations.test.ts does.
//  5. Run `npm test` before shipping.
// ============================================================================

export type Migration = { version: number; name: string; sql: string };

export const MIGRATIONS: Migration[] = [
  { version: 1, name: "baseline schema", sql: SCHEMA },
  {
    // An invite link alone must not be enough to take over an account: the person also
    // needs a PIN the admin gives them separately. The PIN is stored hashed, and wrong
    // guesses are counted so a stolen link cannot be brute-forced.
    version: 2, name: "invite PINs",
    sql: `
      alter table invites add column pin_hash text;
      alter table invites add column pin_attempts integer not null default 0;
    `,
  },
  {
    // So an admin can see who has never signed in, and who has not signed in for months
    // (accounts that should probably be removed: part of least privilege).
    version: 3, name: "last sign-in time",
    sql: `alter table users add column last_login_at text;`,
  },
];

export function currentVersion(db: DatabaseSync): number {
  return (db.prepare("pragma user_version").get() as { user_version: number }).user_version;
}

function hasTable(db: DatabaseSync, name: string): boolean {
  return !!db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(name);
}

export type MigrateResult = { from: number; to: number; backup?: string };

// Brings `db` up to the latest version. Safe to call every time the app starts.
export function migrate(
  db: DatabaseSync,
  migrations: Migration[] = MIGRATIONS,
  opts: { backupPath?: string } = {},
): MigrateResult {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error("Migrations must be numbered 1, 2, 3... with no gaps");
  });
  const latest = migrations.length;
  const from = currentVersion(db);

  if (from > latest) {
    throw new Error(
      `This database is version ${from} but this copy of the CRM only knows up to version ${latest}. ` +
      "It was made by a newer version. Update the CRM; do not open the file with older code.",
    );
  }
  if (from === 0 && hasTable(db, "users")) {
    throw new Error(
      "This database has tables but no version number, so it predates the upgrade system. " +
      "Back it up and ask a developer to stamp it before continuing.",
    );
  }
  if (from === latest) return { from, to: latest };

  // Existing data: save a consistent copy first (VACUUM INTO) so any upgrade can be undone.
  let backup: string | undefined;
  if (from > 0 && opts.backupPath) {
    db.exec(`vacuum into '${opts.backupPath.replace(/'/g, "''")}'`);
    backup = opts.backupPath;
  }

  for (const m of migrations.slice(from)) {
    db.exec("begin immediate");
    try {
      // Re-check inside the lock in case another process just upgraded the file.
      if (currentVersion(db) < m.version) {
        db.exec(m.sql);
        db.exec(`pragma user_version = ${m.version}`); // m.version is a checked integer
      }
      db.exec("commit");
    } catch (e) {
      db.exec("rollback");
      throw new Error(`Upgrade ${m.version} (${m.name}) failed and was undone: ${(e as Error).message}`);
    }
  }
  return { from, to: latest, backup };
}
