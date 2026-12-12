import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "./db.ts";
import * as crm from "./crm.ts";
import type { User } from "./crm.ts";

let db: DatabaseSync;
let admin: User, mgr: User, repA: User, repB: User, otherMgr: User;

function addUser(email: string, role: string, team: number | null): User {
  const r = db
    .prepare("insert into users (email, full_name, role, team_id) values (?,?,?,?)")
    .run(email, email, role, team);
  return { id: Number(r.lastInsertRowid), role: role as User["role"], team_id: team };
}

beforeEach(() => {
  db = openDb(":memory:");
  db.exec("insert into teams (id, name) values (1,'North'), (2,'South')");
  admin = addUser("admin@x.test", "admin", null);
  mgr = addUser("mgr@x.test", "manager", 1);
  repA = addUser("a@x.test", "rep", 1);     // on mgr's team
  repB = addUser("b@x.test", "rep", 2);     // other team
  otherMgr = addUser("m2@x.test", "manager", 2);
});

function seedDeal(user: User, title: string, value = 1000, confidence = 50, cur = "USD") {
  const c = crm.createCompany(db, user, { name: `Co for ${title}` });
  return crm.createDeal(db, user, {
    company_id: c, title, value, currency: cur, confidence,
  });
}

describe("who can see which deals", () => {
  test("a rep sees only their own deals", () => {
    seedDeal(repA, "A deal"); seedDeal(repB, "B deal");
    const titles = (crm.listDeals(db, repA) as { title: string }[]).map((d) => d.title);
    assert.deepEqual(titles, ["A deal"]);
  });

  test("a manager sees their team's deals but not another team's", () => {
    seedDeal(repA, "A deal"); seedDeal(repB, "B deal"); seedDeal(mgr, "M deal");
    const titles = (crm.listDeals(db, mgr) as { title: string }[]).map((d) => d.title).sort();
    assert.deepEqual(titles, ["A deal", "M deal"]);
  });

  test("an admin sees everything", () => {
    seedDeal(repA, "A"); seedDeal(repB, "B"); seedDeal(mgr, "M");
    assert.equal(crm.listDeals(db, admin).length, 3);
  });

  test("a deactivated team member no longer widens a manager's view", () => {
    seedDeal(repA, "A deal");
    db.prepare("update users set active = 0 where id = ?").run(repA.id);
    assert.equal(crm.listDeals(db, mgr).length, 0);
  });
});

describe("a rep cannot touch other people's records", () => {
  test("cannot open, edit, annotate or follow up someone else's deal", () => {
    const id = seedDeal(repB, "B deal");
    assert.equal(crm.getDeal(db, repA, id), undefined);
    assert.throws(() => crm.updateDeal(db, repA, id, { confidence: 99 }), crm.AccessError);
    assert.throws(
      () => crm.addActivity(db, repA, { deal_id: id, type: "note", body: "hi" }),
      crm.AccessError,
    );
    assert.throws(
      () => crm.addFollowUp(db, repA, { deal_id: id, due_date: "2026-12-31" }),
      crm.AccessError,
    );
    assert.throws(() => crm.listActivities(db, repA, id), crm.AccessError);
  });

  test("cannot attach a contact or deal to someone else's company", () => {
    const c = crm.createCompany(db, repB, { name: "B Co" });
    assert.throws(() => crm.createContact(db, repA, { company_id: c, name: "X" }), crm.AccessError);
    assert.throws(
      () => crm.createDeal(db, repA, {
        company_id: c, title: "Sneaky", value: 1, currency: "USD", confidence: 1 }),
      crm.AccessError,
    );
  });

  test("other team's manager cannot see or edit them either", () => {
    const id = seedDeal(repA, "A deal");
    assert.equal(crm.getDeal(db, otherMgr, id), undefined);
    assert.throws(() => crm.updateDeal(db, otherMgr, id, { title: "x" }), crm.AccessError);
  });
});

describe("validation", () => {
  test("rejects bad confidence, currency and value", () => {
    const c = crm.createCompany(db, repA, { name: "Co" });
    const base = { company_id: c, title: "T", value: 10, currency: "USD", confidence: 50 };
    assert.throws(() => crm.createDeal(db, repA, { ...base, confidence: 101 }));
    assert.throws(() => crm.createDeal(db, repA, { ...base, confidence: 12.5 }));
    assert.throws(() => crm.createDeal(db, repA, { ...base, currency: "usd" }));
    assert.throws(() => crm.createDeal(db, repA, { ...base, value: -5 }));
  });

  test("SQL-looking text is stored as plain text", () => {
    const evil = "x'); drop table deals; --";
    const id = seedDeal(repA, evil);
    assert.equal((crm.getDeal(db, repA, id) as { title: string }).title, evil);
    assert.equal(crm.listDeals(db, admin).length, 1);
  });
});

describe("dashboard", () => {
  test("weights open deals by confidence, per currency, excluding won and lost", () => {
    seedDeal(repA, "d1", 100000, 30, "USD");   // 30,000
    seedDeal(repA, "d2", 50000, 50, "USD");    // 25,000
    seedDeal(repA, "d3", 80000, 50, "EUR");    // 40,000
    const won = seedDeal(repA, "won", 999999, 100, "USD");
    crm.updateDeal(db, repA, won, { stage: "won" });
    const d = crm.dashboard(db, repA, "2026-12-07");
    const w = Object.fromEntries(
      (d.weighted as { currency: string; weighted: number }[]).map((x) => [x.currency, x.weighted]),
    );
    assert.equal(w.USD, 55000);
    assert.equal(w.EUR, 40000);
  });

  test("lists overdue follow-ups only for records the user can see", () => {
    const a = seedDeal(repA, "A"); const b = seedDeal(repB, "B");
    crm.addFollowUp(db, repA, { deal_id: a, due_date: "2026-12-01" });
    crm.addFollowUp(db, repB, { deal_id: b, due_date: "2026-12-01" });
    crm.addFollowUp(db, repA, { deal_id: a, due_date: "2026-12-20" }); // not overdue
    assert.equal(crm.dashboard(db, repA, "2026-12-07").overdue.length, 1);
    assert.equal(crm.dashboard(db, admin, "2026-12-07").overdue.length, 2);
  });
});

describe("audit log", () => {
  test("records changes with who made them", () => {
    const id = seedDeal(repA, "A");
    crm.updateDeal(db, repA, id, { confidence: 80 });
    const rows = db
      .prepare("select user_id, table_name, action from audit_log where table_name = 'deals'")
      .all() as { user_id: number; action: string }[];
    assert.deepEqual(rows.map((r) => r.action), ["INSERT", "UPDATE"]);
    assert.ok(rows.every((r) => r.user_id === repA.id));
  });

  test("cannot be edited or deleted", () => {
    seedDeal(repA, "A");
    assert.throws(() => db.exec("update audit_log set action = 'x'"));
    assert.throws(() => db.exec("delete from audit_log"));
  });
});
