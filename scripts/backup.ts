// Backup tool.
//   npm run backup                      make an encrypted backup now (and prune old ones)
//   npm run backup:verify -- <file>     prove a backup can be restored (touches nothing)
//   npm run backup:restore -- <file>    put a backup back (STOP the CRM first)
//
// Settings (environment variables):
//   CRM_BACKUP_DIR              where backups go (a USB drive or synced cloud folder, NOT the project)
//   CRM_BACKUP_PASSPHRASE       the passphrase, or
//   CRM_BACKUP_PASSPHRASE_FILE  a file that contains only the passphrase
//   CRM_BACKUP_KEEP_DAYS        how long to keep backups (default 60)
//   CRM_DB_PATH                 the live database (default: CoolingCRM-data folder in your home folder)
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { defaultDbPath } from "../src/lib/db.ts";
import {
  BackupError, backupLocationWarning, createBackup, pruneBackups, restoreBackup, verifyBackup,
} from "../src/lib/backup.ts";

const [command, fileArg] = process.argv.slice(2);
const dbPath = process.env.CRM_DB_PATH ?? defaultDbPath();

function passphrase(): string {
  const file = process.env.CRM_BACKUP_PASSPHRASE_FILE;
  const p = file ? readFileSync(file, "utf8").trim() : process.env.CRM_BACKUP_PASSPHRASE;
  if (!p) throw new BackupError("No passphrase set. Set CRM_BACKUP_PASSPHRASE (or CRM_BACKUP_PASSPHRASE_FILE). See BACKUPS.md.");
  return p;
}

function describe(s: { version: number; counts: Record<string, number> }) {
  const c = s.counts;
  return `database version ${s.version}; ${c.users} users, ${c.companies} companies, ${c.contacts} contacts, ${c.deals} deals, ${c.activities} notes, ${c.follow_ups} reminders`;
}

try {
  if (command === "create") {
    const dest = process.env.CRM_BACKUP_DIR;
    if (!dest) throw new BackupError("No backup folder set. Set CRM_BACKUP_DIR to a USB drive or cloud-synced folder. See BACKUPS.md.");
    const warn = backupLocationWarning(dest, dbPath);
    if (warn) console.warn(`WARNING: ${warn}`);
    const live = new DatabaseSync(dbPath);
    live.exec("PRAGMA busy_timeout = 5000");
    const r = createBackup(live, dest, passphrase());
    live.close();
    console.log(`Backup created and checked: ${r.file}`);
    console.log(`  ${describe(r.summary)}`);
    const pruned = pruneBackups(dest, Number(process.env.CRM_BACKUP_KEEP_DAYS ?? 60));
    if (pruned.deleted.length) console.log(`  Removed ${pruned.deleted.length} backup(s) older than the retention period.`);
  } else if (command === "verify") {
    if (!fileArg) throw new BackupError("Usage: npm run backup:verify -- <backup file>");
    const s = verifyBackup(fileArg, passphrase());
    console.log(`Backup is good: ${describe(s)}`);
    console.log(`  Integrity check: ${s.integrity}. Checksum file: ${s.checksumOk === null ? "not found (skipped)" : "matches"}.`);
    console.log("  The live database was not touched.");
  } else if (command === "restore") {
    if (!fileArg) throw new BackupError("Usage: npm run backup:restore -- <backup file>");
    const r = restoreBackup(fileArg, passphrase(), dbPath);
    console.log(`Restored ${describe(r.summary)}`);
    console.log(`  into ${r.restoredTo}`);
    if (r.keptPrevious) console.log(`  The previous database was kept as: ${r.keptPrevious}`);
    console.log("  Start the CRM again.");
  } else {
    console.error("Usage: npm run backup | npm run backup:verify -- <file> | npm run backup:restore -- <file>");
    process.exit(2);
  }
} catch (e) {
  console.error(`\nProblem: ${(e as Error).message}`);
  process.exit(1);
}
