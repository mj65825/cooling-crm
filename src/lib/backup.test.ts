import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, defaultDbPath } from "./db.ts";
import * as crm from "./crm.ts";
import * as bk from "./backup.ts";

const PASS = "correct horse battery staple";
let dir: string, livePath: string, backups: string;
let live: DatabaseSync;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "crm-bktest-"));
  livePath = join(dir, "live", "crm.db");
  backups = join(dir, "backups");
  live = openDb(livePath);
  const r = live.prepare("insert into users (email, full_name, role) values ('a@x.test','Asha','admin')").run();
  const admin = { id: Number(r.lastInsertRowid), role: "admin" as const, team_id: null };
  const co = crm.createCompany(live, admin, { name: "Acme Secret Datacenters" });
  crm.createContact(live, admin, { company_id: co, name: "Priya Sharma", email: "priya@acme.example" });
  crm.createDeal(live, admin, { company_id: co, title: "Hall 2", value: 100, currency: "USD", confidence: 50 });
});
afterEach(() => {
  try { live.close(); } catch { /* already closed */ }
  rmSync(dir, { recursive: true, force: true });
});

const count = (db: DatabaseSync, t: string) => (db.prepare(`select count(*) c from ${t}`).get() as any).c;

describe("encryption", () => {
  test("round trip works, each encryption differs, plain text is not visible", () => {
    const plain = Buffer.from("Acme Secret Datacenters priya@acme.example");
    const a = bk.encryptBuffer(plain, PASS), b = bk.encryptBuffer(plain, PASS);
    assert.notDeepEqual(a, b);
    assert.ok(!a.includes("Acme"));
    assert.deepEqual(bk.decryptBuffer(a, PASS), plain);
  });

  test("wrong passphrase, tampering, truncation and foreign files are all rejected", () => {
    const blob = bk.encryptBuffer(Buffer.from("secret data"), PASS);
    assert.throws(() => bk.decryptBuffer(blob, "another passphrase entirely"), bk.BackupError);
    const flipped = Buffer.from(blob); flipped[flipped.length - 20] ^= 1;
    assert.throws(() => bk.decryptBuffer(flipped, PASS), bk.BackupError);
    assert.throws(() => bk.decryptBuffer(blob.subarray(0, 20), PASS), bk.BackupError);
    assert.throws(() => bk.decryptBuffer(Buffer.from("just some text file, not a backup at all"), PASS), bk.BackupError);
  });

  test("short passphrases are refused", () => {
    assert.throws(() => bk.encryptBuffer(Buffer.from("x"), "short"), /at least 12/);
  });
});

describe("making a backup", () => {
  test("writes an encrypted file plus checksum, checked against the live database", () => {
    const r = bk.createBackup(live, backups, PASS, new Date("2026-12-10T09:00:00Z"));
    assert.match(r.file, /crm-backup-20261210T090000Z\.crmbak$/);
    assert.ok(existsSync(r.file) && existsSync(r.file + ".sha256"));
    assert.equal(r.summary.integrity, "ok");
    assert.equal(r.summary.counts.companies, 1);
    const raw = readFileSync(r.file);
    for (const secret of ["Acme Secret", "priya@acme.example", "SQLite format"]) assert.ok(!raw.includes(secret), secret);
    assert.ok(!readdirSync(backups).some((f) => f.endsWith(".partial")));
  });

  test("includes data committed while the app was running (WAL mode)", () => {
    live.exec("insert into teams (name) values ('Late addition')");
    const r = bk.createBackup(live, backups, PASS);
    assert.equal(r.summary.counts.teams, 1);
  });

  test("verify passes on a good backup and does not need the live database", () => {
    const r = bk.createBackup(live, backups, PASS);
    live.close();
    rmSync(join(dir, "live"), { recursive: true, force: true });
    const v = bk.verifyBackup(r.file, PASS);
    assert.equal(v.integrity, "ok");
    assert.equal(v.checksumOk, true);
    assert.equal(v.counts.deals, 1);
  });
});

describe("damage and tampering are detected", () => {
  test("a changed file fails the checksum, a wrong passphrase fails to open", () => {
    const r = bk.createBackup(live, backups, PASS);
    assert.throws(() => bk.verifyBackup(r.file, "the wrong passphrase!!"), /Wrong passphrase/);
    const blob = readFileSync(r.file); blob[blob.length - 30] ^= 1;
    writeFileSync(r.file, blob);
    assert.throws(() => bk.verifyBackup(r.file, PASS), /Checksum mismatch/);
  });

  test("a backup from a newer version of the CRM is refused", () => {
    live.exec("pragma user_version = 99");
    const r = bk.createBackup(live, backups, PASS);
    assert.throws(() => bk.verifyBackup(r.file, PASS), /newer version/);
  });

  test("missing file", () => {
    assert.throws(() => bk.verifyBackup(join(dir, "nope.crmbak"), PASS), /not found/);
  });
});

describe("restoring", () => {
  test("brings back the old data, keeps the replaced database, and the result opens normally", () => {
    const r = bk.createBackup(live, backups, PASS);
    live.exec("insert into teams (name) values ('Added after the backup')");
    live.exec("delete from deals");
    live.close();

    const out = bk.restoreBackup(r.file, PASS, livePath, new Date("2026-12-11T10:00:00Z"));
    assert.ok(out.keptPrevious && existsSync(out.keptPrevious));
    assert.match(out.keptPrevious!, /before-restore-20261211T100000Z$/);

    const restored = openDb(livePath);
    assert.equal(count(restored, "deals"), 1);   // the deleted deal is back
    assert.equal(count(restored, "teams"), 0);   // the later addition is gone
    assert.equal(count(restored, "companies"), 1);
    restored.close();

    const previous = new DatabaseSync(out.keptPrevious!);
    assert.equal(count(previous, "teams"), 1);   // the pre-restore state is preserved
    previous.close();
  });

  test("a bad backup is refused and the current database is left exactly as it was", () => {
    const r = bk.createBackup(live, backups, PASS);
    live.exec("insert into teams (name) values ('keep me')");
    live.close();
    const before = readFileSync(livePath);
    const blob = readFileSync(r.file); blob[blob.length - 30] ^= 1; writeFileSync(r.file, blob);
    assert.throws(() => bk.restoreBackup(r.file, PASS, livePath), bk.BackupError);
    assert.throws(() => bk.restoreBackup(r.file, "wrong wrong wrong wrong", livePath), bk.BackupError);
    assert.deepEqual(readFileSync(livePath), before);
  });

  test("restores into a brand-new location (disaster recovery on a new computer)", () => {
    const r = bk.createBackup(live, backups, PASS);
    const fresh = join(dir, "new-computer", "crm.db");
    const out = bk.restoreBackup(r.file, PASS, fresh);
    assert.equal(out.keptPrevious, undefined);
    const db = openDb(fresh);
    assert.equal(count(db, "contacts"), 1);
    db.close();
  });
});

describe("retention", () => {
  const fake = (d: string, iso: string) => {
    const f = `crm-backup-${iso.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}.crmbak`;
    writeFileSync(join(d, f), "x");
    writeFileSync(join(d, f + ".sha256"), "x");
    return f;
  };
  const setup = () => { const d = join(dir, "ret"); bk.createBackup(live, d, PASS, new Date("2026-01-01T00:00:00Z")); return d; };

  test("deletes backups past the retention period together with their checksums, and nothing else", () => {
    const d = setup(); // already holds one real backup dated 2026-01-01
    writeFileSync(join(d, "notes.txt"), "keep");
    fake(d, "2026-11-01T00:00:00Z"); fake(d, "2026-11-30T00:00:00Z");
    const recent = [fake(d, "2026-12-05T00:00:00Z"), fake(d, "2026-12-09T00:00:00Z"), fake(d, "2026-12-10T00:00:00Z")];
    const r = bk.pruneBackups(d, 30, 3, new Date("2026-12-10T12:00:00Z")); // cutoff: 10 Nov
    assert.equal(r.deleted.length, 2);                  // only Jan 1 and Nov 1 are older than 30 days
    assert.deepEqual(r.kept.sort(), [...recent, "crm-backup-20261130T000000Z.crmbak"].sort());
    const left = readdirSync(d);
    assert.ok(left.includes("notes.txt"));
    assert.ok(!left.some((f) => f.includes("20260101") || f.includes("20261101")), "old backups and their checksums are gone");
    assert.ok(left.includes("crm-backup-20261130T000000Z.crmbak.sha256"), "a kept backup keeps its checksum");
  });

  test("always keeps the newest few, even if they are all old (a long outage must not delete every backup)", () => {
    const d = setup();
    fake(d, "2026-02-01T00:00:00Z"); fake(d, "2026-03-01T00:00:00Z");
    const r = bk.pruneBackups(d, 30, 3, new Date("2026-12-10T00:00:00Z"));
    assert.equal(r.kept.length, 3);
    assert.equal(r.deleted.length, 0);
  });

  test("a missing folder is fine", () => {
    assert.deepEqual(bk.pruneBackups(join(dir, "nowhere"), 30), { deleted: [], kept: [] });
  });
});

describe("safe locations", () => {
  test("warns when backups sit beside the database or inside the project", () => {
    assert.match(bk.backupLocationWarning(join(dir, "live"), livePath)!, /same place/);
    assert.match(bk.backupLocationWarning(join(process.cwd(), "backups"), livePath)!, /inside the project/);
    assert.equal(bk.backupLocationWarning(join(dir, "backups"), livePath), null);
  });

  test("the default live database is outside the project folder", () => {
    assert.ok(!defaultDbPath().startsWith(process.cwd()));
  });
});
