import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "./db.ts";
import * as crm from "./crm.ts";
import * as privacy from "./privacy.ts";
import type { User } from "./crm.ts";

let db: DatabaseSync;
let admin: User, mgr: User, rep: User;
let company: number, deal: number, contact: number, otherContact: number;

function addUser(email: string, role: string): User {
  const r = db.prepare("insert into users (email, full_name, role, team_id) values (?,?,?,1)").run(email, email, role);
  return { id: Number(r.lastInsertRowid), role: role as User["role"], team_id: 1 };
}

beforeEach(() => {
  db = openDb(":memory:");
  db.exec("insert into teams (id, name) values (1,'North')");
  admin = addUser("admin@x.test", "admin");
  mgr = addUser("mgr@x.test", "manager");
  rep = addUser("rep@x.test", "rep");
  company = crm.createCompany(db, rep, { name: "Acme DC", country: "India" });
  contact = crm.createContact(db, rep, {
    company_id: company, name: "Anita Rao", email: "anita.rao@acme.example", phone: "+91 98765 43210", role: "procurement",
  });
  otherContact = crm.createContact(db, rep, { company_id: company, name: "Dev Patel", email: "dev@acme.example" });
  deal = crm.createDeal(db, rep, { company_id: company, title: "Hall 2", value: 100, currency: "USD", confidence: 50 });
  crm.addActivity(db, rep, { deal_id: deal, type: "email",
    body: "From: ANITA RAO <Anita.Rao@acme.example>\nPlease call me on +91 98765 43210. Thanks, Anita Rao" });
  crm.addActivity(db, rep, { deal_id: deal, type: "call", body: "Anita liked the trial. Dev will send readings." });
  crm.addActivity(db, rep, { deal_id: deal, type: "note", body: "Unrelated note about pricing." });
  crm.addFollowUp(db, rep, { deal_id: deal, due_date: "2026-12-20", note: "Email anita.rao@acme.example the quote" });
});

describe("admin only", () => {
  test("managers and reps cannot search, export, erase or delete", () => {
    for (const u of [mgr, rep]) {
      assert.throws(() => privacy.searchPerson(db, u, { name: "Anita" }), crm.AccessError);
      assert.throws(() => privacy.exportContact(db, u, contact), crm.AccessError);
      assert.throws(() => privacy.eraseContact(db, u, contact, { redactMentions: true }), crm.AccessError);
      assert.throws(() => privacy.deleteDeal(db, u, deal), crm.AccessError);
      assert.throws(() => privacy.deleteCompany(db, u, company), crm.AccessError);
    }
    assert.ok(crm.getCompany(db, admin, company)); // nothing was deleted
  });
});

describe("search", () => {
  test("finds a person by name or email, ignoring case, plus notes that mention them", () => {
    const r = privacy.searchPerson(db, admin, { name: "anita rao" });
    assert.deepEqual(r.contacts.map((c) => c.id), [contact]);
    assert.equal(r.activities.length, 1); // the email; "Anita liked the trial" is first name only
    assert.equal(privacy.searchPerson(db, admin, { email: "ANITA.RAO@ACME.EXAMPLE" }).contacts.length, 1);
    assert.equal(privacy.searchPerson(db, admin, { email: "anita.rao@acme.example" }).followUps.length, 1);
  });

  test("needs at least 3 characters, and % and _ are not wildcards", () => {
    assert.throws(() => privacy.searchPerson(db, admin, { name: "an" }), crm.ValidationError);
    assert.throws(() => privacy.searchPerson(db, admin, {}), crm.ValidationError);
    const r = privacy.searchPerson(db, admin, { name: "%%%" });
    assert.equal(r.contacts.length, 0);
    assert.equal(r.activities.length, 0);
  });
});

describe("export", () => {
  test("contains this person's data and not other people's", () => {
    const x = privacy.exportContact(db, admin, contact);
    assert.equal(x.contact.name, "Anita Rao");
    assert.equal(x.contact.email, "anita.rao@acme.example");
    assert.equal(x.company.name, "Acme DC");
    assert.equal(x.mentioned_in_notes.length, 1);
    assert.equal(x.mentioned_in_reminders.length, 1);
    const text = JSON.stringify(x);
    assert.ok(!text.includes("dev@acme.example") && !text.includes("Dev Patel"));
    assert.ok(!text.includes("Unrelated note"));
  });

  test("the export itself is recorded in the audit log", () => {
    privacy.exportContact(db, admin, contact);
    const r = db.prepare("select action, user_id from audit_log where table_name='contacts' and action='EXPORT'").get() as any;
    assert.equal(r.user_id, admin.id);
  });

  test("unknown contact", () => {
    assert.throws(() => privacy.exportContact(db, admin, 9999), crm.AccessError);
  });
});

describe("erase a contact", () => {
  test("deletes the contact, leaves everyone else, and the audit log holds no personal data", () => {
    privacy.eraseContact(db, admin, contact, { redactMentions: false });
    assert.equal(crm.listContacts(db, admin, company).length, 1);
    assert.equal(crm.listContacts(db, admin, company)[0].id, otherContact);
    const log = JSON.stringify(db.prepare("select * from audit_log").all());
    assert.ok(log.includes("ERASE"));
    assert.ok(!/anita|rao|98765/i.test(log), "audit log must not contain the person's details");
  });

  test("without redaction the notes are left exactly as they were", () => {
    privacy.eraseContact(db, admin, contact, { redactMentions: false });
    assert.match(crm.listActivities(db, admin, deal).map((a) => a.body).join("\n"), /ANITA RAO/);
  });

  test("with redaction, full name, email and phone are blanked everywhere, case-insensitively", () => {
    const r = privacy.eraseContact(db, admin, contact, { redactMentions: true });
    assert.equal(r.redactedNotes, 1);
    assert.equal(r.redactedReminders, 1);
    const email = crm.listActivities(db, admin, deal).find((a) => a.type === "email")!;
    assert.ok(!/anita rao|anita\.rao@|98765/i.test(email.body));
    assert.match(email.body, /\[removed\]/);
    assert.match(email.body, /Please call me on/); // surrounding text kept
    assert.ok(!/anita\.rao@/i.test(crm.listFollowUps(db, admin, deal)[0].note));
  });

  test("redaction leaves unrelated notes and other people alone", () => {
    privacy.eraseContact(db, admin, contact, { redactMentions: true });
    const bodies = crm.listActivities(db, admin, deal).map((a) => a.body);
    assert.ok(bodies.includes("Unrelated note about pricing."));
    assert.ok(bodies.includes("Anita liked the trial. Dev will send readings.")); // first name only: not auto-redacted
    assert.equal(crm.listContacts(db, admin, company).length, 1);
  });

  test("redactions are audited by record number", () => {
    privacy.eraseContact(db, admin, contact, { redactMentions: true });
    const n = (db.prepare("select count(*) c from audit_log where action = 'REDACT'").get() as any).c;
    assert.equal(n, 2);
  });

  test("unknown contact", () => {
    assert.throws(() => privacy.eraseContact(db, admin, 9999, { redactMentions: true }), crm.AccessError);
  });
});

describe("delete deal and company", () => {
  test("deleting a deal removes its notes and reminders and audits each", () => {
    privacy.deleteDeal(db, admin, deal);
    assert.equal(crm.getDeal(db, admin, deal), undefined);
    assert.equal((db.prepare("select count(*) c from activities").get() as any).c, 0);
    assert.equal((db.prepare("select count(*) c from follow_ups").get() as any).c, 0);
    assert.equal((db.prepare("select count(*) c from audit_log where action = 'DELETE'").get() as any).c, 3 + 1 + 1);
    assert.equal(crm.getCompany(db, admin, company)?.id, company); // company untouched
  });

  test("deleting a company removes its contacts, deals, notes and reminders", () => {
    privacy.deleteCompany(db, admin, company);
    for (const t of ["companies", "contacts", "deals", "activities", "follow_ups"])
      assert.equal((db.prepare(`select count(*) c from ${t}`).get() as any).c, 0, t);
    assert.ok((db.prepare("select count(*) c from audit_log where action = 'DELETE'").get() as any).c >= 8);
  });

  test("unknown ids", () => {
    assert.throws(() => privacy.deleteDeal(db, admin, 9999), crm.AccessError);
    assert.throws(() => privacy.deleteCompany(db, admin, 9999), crm.AccessError);
  });
});
