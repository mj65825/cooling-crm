import type { DatabaseSync as Db } from "node:sqlite";
import { DatabaseSync } from "node:sqlite";
import {
  createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual,
} from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync,
  writeFileSync, copyFileSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { MIGRATIONS, currentVersion } from "./migrations.ts";

// ============================================================================
// BACKUPS. A backup is a complete, consistent copy of the database that is
//  - ENCRYPTED (AES-256-GCM, key derived from a passphrase with scrypt), because the
//    database holds customer data, password hashes and 2FA secrets and backups get
//    copied to USB sticks and cloud drives;
//  - CHECKED when it is made: it is decrypted again, opened, integrity-tested, and its
//    row counts compared with the live database, so a "successful" backup is a
//    backup that can actually be restored;
//  - paired with a SHA-256 checksum file so damage or tampering is detected later.
//
// File names:  crm-backup-<UTC time>.crmbak  and  <same name>.sha256
// Keep the passphrase somewhere safe, apart from the backups. WITHOUT IT A BACKUP
// CANNOT BE OPENED BY ANYONE, including the developer.
// ============================================================================

const MAGIC = Buffer.from("CRMBAK1\n");
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const TABLES = ["users", "teams", "companies", "contacts", "deals", "activities", "follow_ups", "audit_log"];

export class BackupError extends Error {}

// ---------- Encryption ----------
export function encryptBuffer(plain: Buffer, passphrase: string): Buffer {
  if (passphrase.length < 12) throw new BackupError("The backup passphrase must be at least 12 characters");
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, SCRYPT);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(MAGIC);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, body, c.getAuthTag()]);
}

export function decryptBuffer(blob: Buffer, passphrase: string): Buffer {
  if (blob.length < MAGIC.length + 16 + 12 + 16 || !blob.subarray(0, MAGIC.length).equals(MAGIC))
    throw new BackupError("This is not a CRM backup file, or it is damaged");
  const salt = blob.subarray(MAGIC.length, MAGIC.length + 16);
  const iv = blob.subarray(MAGIC.length + 16, MAGIC.length + 28);
  const tag = blob.subarray(blob.length - 16);
  const body = blob.subarray(MAGIC.length + 28, blob.length - 16);
  try {
    const key = scryptSync(passphrase, salt, 32, SCRYPT);
    const d = createDecipheriv("aes-256-gcm", key, iv);
    d.setAAD(MAGIC);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]);
  } catch {
    throw new BackupError("Wrong passphrase, or the backup file is damaged or has been altered");
  }
}

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

// ---------- Inspecting a database file ----------
export type Summary = { version: number; counts: Record<string, number>; integrity: string };

export function summarize(db: Db): Summary {
  const integrity = (db.prepare("pragma integrity_check").get() as { integrity_check: string }).integrity_check;
  const counts: Record<string, number> = {};
  for (const t of TABLES) counts[t] = (db.prepare(`select count(*) c from ${t}`).get() as { c: number }).c;
  return { version: currentVersion(db), counts, integrity };
}

function sameCounts(a: Summary, b: Summary) {
  return a.version === b.version && TABLES.every((t) => a.counts[t] === b.counts[t]);
}

// Decrypts a backup into a temp file and opens it read-only. Caller must run cleanup().
function openBackup(file: string, passphrase: string) {
  const dir = mkdtempSync(join(tmpdir(), "crm-restore-"));
  const path = join(dir, "restored.db");
  try {
    writeFileSync(path, decryptBuffer(readFileSync(file), passphrase));
    const db = new DatabaseSync(path, { readOnly: true });
    return { db, path, cleanup: () => { try { db.close(); } catch { /* ignore */ } rmSync(dir, { recursive: true, force: true }); } };
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

// ---------- Make a backup ----------
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

export function createBackup(
  live: Db, destDir: string, passphrase: string, now = new Date(),
): { file: string; sha256: string; summary: Summary; bytes: number } {
  mkdirSync(destDir, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "crm-backup-"));
  try {
    // 1. A consistent snapshot, even while the app is running (VACUUM INTO).
    const snap = join(work, "snapshot.db");
    live.exec(`vacuum into '${snap.replace(/'/g, "''")}'`);
    const plain = readFileSync(snap);

    // 2. Encrypt and write it, with its checksum.
    const blob = encryptBuffer(plain, passphrase);
    const file = join(destDir, `crm-backup-${stamp(now)}.crmbak`);
    const tmp = file + ".partial";
    writeFileSync(tmp, blob);
    renameSync(tmp, file); // never leaves a half-written file under the real name
    const sum = sha256(blob);
    writeFileSync(file + ".sha256", `${sum}  ${basename(file)}\n`);

    // 3. Prove it: decrypt, open, integrity-check, compare with the live database.
    const liveSummary = summarize(live);
    const check = openBackup(file, passphrase);
    try {
      const got = summarize(check.db);
      if (got.integrity !== "ok") throw new BackupError(`Backup failed its integrity check: ${got.integrity}`);
      if (!sameCounts(got, liveSummary)) throw new BackupError("Backup does not match the live database. Do not rely on it.");
      return { file, sha256: sum, summary: got, bytes: blob.length };
    } finally { check.cleanup(); }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ---------- Verify (a restore drill that never touches the live database) ----------
export function verifyBackup(file: string, passphrase: string): Summary & { file: string; checksumOk: boolean | null } {
  if (!existsSync(file)) throw new BackupError("Backup file not found");
  const blob = readFileSync(file);
  let checksumOk: boolean | null = null;
  const sumFile = file + ".sha256";
  if (existsSync(sumFile)) {
    const want = readFileSync(sumFile, "utf8").trim().split(/\s+/)[0] ?? "";
    const have = sha256(blob);
    checksumOk = want.length === have.length && timingSafeEqual(Buffer.from(want), Buffer.from(have));
    if (!checksumOk) throw new BackupError("Checksum mismatch: the backup file has been changed or damaged");
  }
  const opened = openBackup(file, passphrase);
  try {
    const s = summarize(opened.db);
    if (s.integrity !== "ok") throw new BackupError(`Backup failed its integrity check: ${s.integrity}`);
    if (s.version > MIGRATIONS.length)
      throw new BackupError(`Backup is from a newer version of the CRM (database version ${s.version}). Update the CRM first.`);
    return { ...s, file, checksumOk };
  } finally { opened.cleanup(); }
}

// ---------- Restore ----------
// The app must be STOPPED. The current database is kept as <name>.before-restore-<time>
// so even a restore can be undone.
export function restoreBackup(
  file: string, passphrase: string, targetPath: string, now = new Date(),
): { restoredTo: string; keptPrevious?: string; summary: Summary } {
  const summary = verifyBackup(file, passphrase); // refuses anything damaged, altered, or wrong passphrase
  const opened = openBackup(file, passphrase);
  try {
    mkdirSync(dirname(targetPath), { recursive: true });
    let keptPrevious: string | undefined;
    if (existsSync(targetPath)) {
      keptPrevious = `${targetPath}.before-restore-${stamp(now)}`;
      try { renameSync(targetPath, keptPrevious); }
      catch { throw new BackupError("The database file is in use. Stop the CRM first, then try again."); }
      for (const ext of ["-wal", "-shm"]) if (existsSync(targetPath + ext)) rmSync(targetPath + ext, { force: true });
    }
    opened.db.close();
    copyFileSync(opened.path, targetPath);
    return { restoredTo: targetPath, keptPrevious, summary };
  } finally { opened.cleanup(); }
}

// ---------- Retention ----------
// Deletes backups older than keepDays, but ALWAYS keeps the newest `minKeep`, so a
// long outage can never prune away every backup. Old backups matter for privacy:
// erased customers survive in old backups until those are deleted.
export function pruneBackups(
  dir: string, keepDays: number, minKeep = 3, now = new Date(),
): { deleted: string[]; kept: string[] } {
  if (!existsSync(dir)) return { deleted: [], kept: [] };
  // The date comes from the file NAME: copying a file to a USB stick or cloud drive can change its modified date.
  const files = readdirSync(dir)
    .map((f) => ({ f, m: /^crm-backup-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.crmbak$/.exec(f) }))
    .filter((x): x is { f: string; m: RegExpExecArray } => x.m !== null)
    .map(({ f, m }) => ({ f, t: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) }))
    .sort((a, b) => b.t - a.t);
  const cutoff = now.getTime() - keepDays * 86_400_000;
  const deleted: string[] = [], kept: string[] = [];
  files.forEach(({ f, t }, i) => {
    if (i >= minKeep && t < cutoff) {
      rmSync(join(dir, f), { force: true });
      rmSync(join(dir, f + ".sha256"), { force: true });
      deleted.push(f);
    } else kept.push(f);
  });
  return { deleted, kept };
}

// A backup folder inside the project or beside the live database defeats the point.
export function backupLocationWarning(destDir: string, dbPath: string): string | null {
  const d = resolve(destDir), db = resolve(dirname(dbPath));
  if (d === db || d.startsWith(db + sep))
    return "The backup folder is the same place as the database. A disk failure would lose both. Use a USB drive or a synced cloud folder.";
  if (d.startsWith(resolve(process.cwd()) + sep))
    return "The backup folder is inside the project folder. Use a folder outside the project.";
  return null;
}
