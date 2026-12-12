import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "./db.ts";
import * as crm from "./crm.ts";
import type { User } from "./crm.ts";

let db: DatabaseSync;
let admin: User, mgr: User, repA: User, repB: User;

function addUser(email: string, role: string, team: number | null): User {
  const r = db
    .prepare("insert into users (email, full_name, role, team_id) values (?,?,?,?)")
    .run(email, email.split("@")[0], role, team);
  return { id: Number(r.lastInsertRowid), role: role as User["role"], team_id: team };
}

beforeEach(() => {
  db = openDb(":memory:");
  db.exec("insert into teams (id, name) values (1,'North'), (2,'South')");
  admin = addUser("admin@x.test", "admin", null);
  mgr = addUser("mgr@x.test", "manager", 1);
  repA = addUser("repa@x.test", "rep", 1);
  repB = addUser("repb@x.test", "rep", 2);
});

const baseDeal = (company_id: number) => ({
  company_id, title: "Immersion fluid trial", value: 100000, currency: "USD", confidence: 40,
});

describe("ownership follows the company", () => {
  test("a manager's deal and note on a rep's company stay visible to that rep", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC" });
    const deal = crm.createDeal(db, mgr, baseDeal(co));
    assert.equal((crm.getDeal(db, repA, deal) as any).owner_id, repA.id);
    crm.addActivity(db, mgr, { deal_id: deal, type: "call", body: "Spoke to procurement" });
    const notes = crm.listActivities(db, repA, deal);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].author, "mgr");
  });

  test("a follow-up added by a manager lands in the rep's overdue list", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC" });
    const deal = crm.createDeal(db, repA, baseDeal(co));
    crm.addFollowUp(db, mgr, { deal_id: deal, due_date: "2026-12-01", note: "chase quote" });
    assert.equal(crm.dashboard(db, repA, "2026-12-10").overdue.length, 1);
  });

  test("contacts belong to the company owner", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC" });
    const id = crm.createContact(db, mgr, { company_id: co, name: "Priya", role: "procurement" });
    assert.equal(crm.listContacts(db, repA, co).find((c) => c.id === id)?.owner_id, repA.id);
  });
});

describe("assigning and reassigning", () => {
  test("a rep cannot create records for someone else; admin and manager can within scope", () => {
    assert.throws(() => crm.createCompany(db, repA, { name: "X", owner_id: repB.id }), crm.AccessError);
    assert.ok(crm.createCompany(db, admin, { name: "X", owner_id: repB.id }));
    assert.ok(crm.createCompany(db, mgr, { name: "Y", owner_id: repA.id }));
    assert.throws(() => crm.createCompany(db, mgr, { name: "Z", owner_id: repB.id }), crm.AccessError);
  });

  test("cannot assign to an inactive user", () => {
    db.prepare("update users set active = 0 where id = ?").run(repB.id);
    assert.throws(() => crm.createCompany(db, admin, { name: "X", owner_id: repB.id }), crm.ValidationError);
  });

  test("reassigning moves the company, contacts, deals and reminders together", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC" });
    crm.createContact(db, repA, { company_id: co, name: "Priya" });
    const deal = crm.createDeal(db, repA, baseDeal(co));
    crm.addFollowUp(db, repA, { deal_id: deal, due_date: "2026-12-20" });
    crm.reassignCompany(db, admin, co, repB.id);
    assert.equal(crm.getCompany(db, repA, co), undefined);
    assert.ok(crm.getCompany(db, repB, co));
    assert.equal(crm.listContacts(db, repB, co).length, 1);
    assert.ok(crm.getDeal(db, repB, deal));
    assert.equal(crm.listFollowUps(db, repB, deal).length, 1);
  });

  test("a rep cannot reassign", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC" });
    assert.throws(() => crm.reassignCompany(db, repA, co, repB.id), crm.AccessError);
  });
});

describe("follow-ups", () => {
  test("a rep can complete their own reminder but not someone else's", () => {
    const a = crm.createDeal(db, repA, baseDeal(crm.createCompany(db, repA, { name: "A" })));
    const b = crm.createDeal(db, repB, baseDeal(crm.createCompany(db, repB, { name: "B" })));
    const fa = crm.addFollowUp(db, repA, { deal_id: a, due_date: "2026-12-01" });
    const fb = crm.addFollowUp(db, repB, { deal_id: b, due_date: "2026-12-01" });
    assert.throws(() => crm.completeFollowUp(db, repA, fb), crm.AccessError);
    assert.equal(crm.completeFollowUp(db, repA, fa), a);
    assert.equal(crm.dashboard(db, repA, "2026-12-10").overdue.length, 0);
  });
});

describe("time zone", () => {
  test("'today' depends on the business time zone", () => {
    const t = new Date("2026-12-10T20:00:00Z"); // evening in the US, already tomorrow in India
    assert.equal(crm.todayIn("Asia/Kolkata", t), "2026-12-11");
    assert.equal(crm.todayIn("America/New_York", t), "2026-12-10");
  });
  test("defaults to India; only admin can change; rejects nonsense", () => {
    assert.equal(crm.getTimezone(db), "Asia/Kolkata");
    assert.throws(() => crm.setTimezone(db, mgr, "UTC"), crm.AccessError);
    assert.throws(() => crm.setTimezone(db, admin, "Mars/Base"), crm.ValidationError);
    crm.setTimezone(db, admin, "America/New_York");
    assert.equal(crm.getTimezone(db), "America/New_York");
  });
});

describe("cooling-specific fields and validation", () => {
  test("stores product, volume, incoterm, sample and trial details", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC", country: "India", lead_source: "trade_show" });
    const id = crm.createDeal(db, repA, {
      ...baseDeal(co), product_line: "Dielectric immersion fluid", volume_litres: 20000,
      incoterms: "DAP", sample_shipped_on: "2026-12-02", trial_result: "pending",
      lead_source: "referral", expected_close: "2027-03-31",
    });
    const d = crm.getDeal(db, repA, id) as any;
    assert.equal(d.volume_litres, 20000);
    assert.equal(d.incoterms, "DAP");
    assert.equal(d.trial_result, "pending");
  });

  test("rejects unknown values, impossible dates and bad numbers", () => {
    const co = crm.createCompany(db, repA, { name: "Acme DC" });
    const bad = (extra: object) => () => crm.createDeal(db, repA, { ...baseDeal(co), ...extra });
    assert.throws(bad({ incoterms: "XYZ" }), crm.ValidationError);
    assert.throws(bad({ lead_source: "telepathy" }), crm.ValidationError);
    assert.throws(bad({ trial_result: "maybe" }), crm.ValidationError);
    assert.throws(bad({ stage: "dreaming" }), crm.ValidationError);
    assert.throws(bad({ expected_close: "2026-02-30" }), crm.ValidationError);
    assert.throws(bad({ volume_litres: -1 }), crm.ValidationError);
    assert.throws(bad({ value: Number.NaN }), crm.ValidationError);
    assert.throws(() => crm.createContact(db, repA, { company_id: co, name: "P", email: "not-an-email" }),
      crm.ValidationError);
    assert.throws(() => crm.createContact(db, repA, { company_id: co, name: "P", role: "boss" }),
      crm.ValidationError);
  });

  test("limits note length and stores pasted HTML as plain text", () => {
    const deal = crm.createDeal(db, repA, baseDeal(crm.createCompany(db, repA, { name: "A" })));
    assert.throws(
      () => crm.addActivity(db, repA, { deal_id: deal, type: "note", body: "x".repeat(20001) }),
      crm.ValidationError,
    );
    const html = '<img src=x onerror="alert(1)">';
    crm.addActivity(db, repA, { deal_id: deal, type: "email", body: html });
    assert.equal(crm.listActivities(db, repA, deal)[0].body, html); // stored raw; the page escapes it
  });
});

describe("dashboard extras", () => {
  test("win rate, average won deal per currency, overdue per rep", () => {
    const mk = (u: User, t: string, v: number, cur: string, stage: string) => {
      const id = crm.createDeal(db, u, { ...baseDeal(crm.createCompany(db, u, { name: t })), title: t, value: v, currency: cur });
      crm.updateDeal(db, u, id, { stage });
      return id;
    };
    mk(repA, "w1", 100, "USD", "won");
    mk(repA, "w2", 300, "USD", "won");
    mk(repA, "l1", 50, "USD", "lost");
    const open = mk(repA, "o1", 10, "USD", "quote");
    crm.addFollowUp(db, repA, { deal_id: open, due_date: "2026-12-01" });
    const d = crm.dashboard(db, mgr, "2026-12-10");
    assert.equal(d.won, 2);
    assert.equal(d.lost, 1);
    assert.ok(Math.abs((d.winRate as number) - 2 / 3) < 1e-9);
    assert.equal(d.avgWon[0].average, 200);
    assert.deepEqual(d.overdueByOwner.map((r) => [r.owner_name, r.overdue]), [["repa", 1]]);
    assert.equal(crm.dashboard(db, repB, "2026-12-10").winRate, null);
  });
});

describe("lists", () => {
  test("a deal does not reveal the name of a company the viewer cannot see", () => {
    const co = crm.createCompany(db, repA, { name: "Secret Co" });
    crm.createDeal(db, repA, baseDeal(co));
    db.prepare("update companies set owner_id = ? where id = ?").run(repB.id, co); // inconsistent on purpose
    const rows = crm.listDealsDetailed(db, repA);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].company_name, null);
  });

  test("filters by stage and company, still scoped by role", () => {
    const co = crm.createCompany(db, repA, { name: "A" });
    const d1 = crm.createDeal(db, repA, baseDeal(co));
    crm.createDeal(db, repA, baseDeal(co));
    crm.updateDeal(db, repA, d1, { stage: "quote" });
    crm.createDeal(db, repB, baseDeal(crm.createCompany(db, repB, { name: "B" })));
    assert.equal(crm.listDealsDetailed(db, repA, { stage: "quote" }).length, 1);
    assert.equal(crm.listDealsDetailed(db, repA, { company_id: co }).length, 2);
    assert.equal(crm.listDealsDetailed(db, admin).length, 3);
    assert.throws(() => crm.listDealsDetailed(db, repA, { stage: "bogus" }), crm.ValidationError);
  });
});
