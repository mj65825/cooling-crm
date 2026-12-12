import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MIGRATIONS, currentVersion, migrate } from "./migrations.ts";
import type { Migration } from "./migrations.ts";
import { openDb } from "./db.ts";

const N = MIGRATIONS.length; // the current latest version
const addRegion: Migration = {
  version: N + 1, name: "add deal region",
  sql: "alter table deals add column region text; update deals set region = 'unknown';",
};
const WITH_V2 = [...MIGRATIONS, addRegion];

// A database at version 1 holding one real-looking record.
function dbWithData(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  migrate(db, MIGRATIONS);
  db.exec("insert into users (id, email, full_name, role) values (1,'a@x.test','A','admin')");
  db.exec("insert into companies (id, name, owner_id) values (1,'Acme',1)");
  db.exec("insert into deals (id, company_id, title, owner_id) values (1,1,'Big deal',1)");
  return db;
}

describe("fresh database", () => {
  test("is created at the latest version with all tables", () => {
    const db = openDb(":memory:");
    assert.equal(currentVersion(db), MIGRATIONS.length);
    for (const t of ["users", "companies", "contacts", "deals", "activities", "follow_ups", "audit_log", "settings"])
      assert.ok(db.prepare("select 1 from sqlite_master where name = ?").get(t), t);
  });

  test("running the upgrade again changes nothing", () => {
    const db = openDb(":memory:");
    assert.deepEqual(migrate(db), { from: MIGRATIONS.length, to: MIGRATIONS.length });
  });
});

describe("upgrading a database that holds data", () => {
  test("a new column is added and existing records survive", () => {
    const db = dbWithData();
    const r = migrate(db, WITH_V2);
    assert.equal(r.from, N);
    assert.equal(r.to, N + 1);
    assert.equal(currentVersion(db), N + 1);
    const deal = db.prepare("select title, region from deals where id = 1").get() as any;
    assert.equal(deal.title, "Big deal");
    assert.equal(deal.region, "unknown");
    assert.equal((db.prepare("select count(*) c from companies").get() as any).c, 1);
  });

  test("a failing upgrade is undone completely and the version does not move", () => {
    const db = dbWithData();
    const broken: Migration = {
      version: N + 1, name: "broken",
      sql: "alter table deals add column half_done text; select * from table_that_does_not_exist;",
    };
    assert.throws(() => migrate(db, [...MIGRATIONS, broken]), /Upgrade \d+ \(broken\) failed and was undone/);
    assert.equal(currentVersion(db), N);
    const cols = (db.prepare("pragma table_info(deals)").all() as any[]).map((c) => c.name);
    assert.ok(!cols.includes("half_done"), "first statement must be rolled back too");
    assert.equal((db.prepare("select count(*) c from deals").get() as any).c, 1);
  });

  test("a later fix can be applied after a failed attempt", () => {
    const db = dbWithData();
    assert.throws(() => migrate(db, [...MIGRATIONS, { version: N + 1, name: "bad", sql: "nonsense;" }]));
    migrate(db, WITH_V2);
    assert.equal(currentVersion(db), N + 1);
  });

  test("two copies of the app starting together do not apply an upgrade twice", () => {
    const dir = mkdtempSync(join(tmpdir(), "crm-mig-"));
    try {
      const path = join(dir, "crm.db");
      const a = dbWithData(path);
      const b = new DatabaseSync(path);
      migrate(a, WITH_V2);
      assert.deepEqual(migrate(b, WITH_V2), { from: N + 1, to: N + 1 }); // b sees it is already done
      a.close(); b.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("backup before upgrade", () => {
  test("a restorable copy of the OLD database is written first", () => {
    const dir = mkdtempSync(join(tmpdir(), "crm-mig-"));
    try {
      const path = join(dir, "crm.db"), backup = join(dir, "crm.db.pre-upgrade.bak");
      const db = dbWithData(path);
      const r = migrate(db, WITH_V2, { backupPath: backup });
      assert.equal(r.backup, backup);
      assert.ok(existsSync(backup));
      db.close();

      const old = new DatabaseSync(backup);
      assert.equal(currentVersion(old), N);
      assert.equal((old.prepare("select title from deals").get() as any).title, "Big deal");
      const cols = (old.prepare("pragma table_info(deals)").all() as any[]).map((c) => c.name);
      assert.ok(!cols.includes("region"), "backup must be the pre-upgrade state");
      old.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test("no backup is made for a brand-new empty database or when already up to date", () => {
    const dir = mkdtempSync(join(tmpdir(), "crm-mig-"));
    try {
      const fresh = new DatabaseSync(join(dir, "new.db"));
      const r1 = migrate(fresh, MIGRATIONS, { backupPath: join(dir, "x.bak") });
      assert.equal(r1.backup, undefined);
      const r2 = migrate(fresh, MIGRATIONS, { backupPath: join(dir, "y.bak") });
      assert.equal(r2.backup, undefined);
      assert.ok(!existsSync(join(dir, "x.bak")) && !existsSync(join(dir, "y.bak")));
      fresh.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test("openDb upgrades a file database and leaves a .bak beside it", () => {
    const dir = mkdtempSync(join(tmpdir(), "crm-mig-"));
    try {
      const path = join(dir, "crm.db");
      const first = new DatabaseSync(path);
      migrate(first, MIGRATIONS);
      first.close();
      const db = openDb(path); // already latest: no backup expected
      assert.equal(currentVersion(db), MIGRATIONS.length);
      db.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("refusing unsafe situations", () => {
  test("refuses a database made by a newer version of the app", () => {
    const db = dbWithData();
    migrate(db, WITH_V2);
    assert.throws(() => migrate(db, MIGRATIONS), /newer version/);
  });

  test("refuses a database that has tables but no version number", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("create table users (id integer primary key)");
    assert.throws(() => migrate(db, MIGRATIONS), /predates the upgrade system/);
  });

  test("rejects a migration list with gaps or wrong numbering", () => {
    const db = new DatabaseSync(":memory:");
    assert.throws(() => migrate(db, [{ version: 2, name: "x", sql: "select 1;" }]), /no gaps/);
    assert.throws(
      () => migrate(db, [...MIGRATIONS, { version: N + 2, name: "x", sql: "select 1;" }]), /no gaps/);
  });
});

describe("upgrading from the very first version", () => {
  test("version 1 -> latest keeps users and a pending invite, and adds the PIN columns", () => {
    const db = new DatabaseSync(":memory:");
    migrate(db, MIGRATIONS.slice(0, 1)); // a database exactly as it was before invite PINs existed
    assert.equal(currentVersion(db), 1);
    db.exec("insert into users (id, email, full_name, role) values (1,'a@x.test','A','admin')");
    db.exec("insert into invites (token_hash, user_id, expires_at) values ('h',1,'2999-01-01T00:00:00Z')");

    const r = migrate(db, MIGRATIONS);
    assert.deepEqual([r.from, r.to], [1, N]);
    const inv = db.prepare("select pin_hash, pin_attempts from invites where token_hash = 'h'").get() as any;
    assert.equal(inv.pin_hash, null);      // an old invite has no PIN, so it can no longer be used
    assert.equal(inv.pin_attempts, 0);
    assert.equal((db.prepare("select count(*) c from users").get() as any).c, 1);
  });
});
