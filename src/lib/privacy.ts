import type { DatabaseSync } from "node:sqlite";
import { AccessError, ValidationError, audit } from "./crm.ts";
import type { User } from "./crm.ts";

// Tools for privacy requests ("what do you hold about me?", "delete me") and for
// removing mistaken records. ADMIN ONLY: customer data is sensitive, and these actions
// cannot be undone. Every action is written to the audit log by record number only,
// never the person's name or email, so the log itself holds no personal data.

type Row = Record<string, any>;

const REMOVED = "[removed]";
const MIN_TERM = 3; // stops a one- or two-letter search from matching almost everything

function adminOnly(user: User) {
  if (user.role !== "admin") throw new AccessError("Only an admin can do this");
}

// Treat % and _ typed by a person as plain characters, not wildcards.
const likeTerm = (s: string) => "%" + s.toLowerCase().replace(/[\\%_]/g, (m) => "\\" + m) + "%";
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function cleanTerms(terms: (string | null | undefined)[], min = MIN_TERM): string[] {
  return [...new Set(terms.map((t) => (t ?? "").trim()).filter((t) => t.length >= min))];
}

// Where in notes and reminders does this person appear (by full name, email or phone)?
function findMentions(db: DatabaseSync, terms: string[]) {
  if (terms.length === 0) return { activities: [] as Row[], followUps: [] as Row[] };
  const orBody = terms.map(() => "lower(a.body) like ? escape '\\'").join(" or ");
  const orNote = terms.map(() => "lower(f.note) like ? escape '\\'").join(" or ");
  const params = terms.map(likeTerm);
  const activities = db.prepare(
    `select a.id, a.type, a.body, a.created_at, a.deal_id, d.title as deal_title, c.name as company_name
     from activities a join deals d on d.id = a.deal_id join companies c on c.id = d.company_id
     where ${orBody} order by a.created_at desc`,
  ).all(...params) as Row[];
  const followUps = db.prepare(
    `select f.id, f.note, f.due_date, f.deal_id, d.title as deal_title, c.name as company_name
     from follow_ups f join deals d on d.id = f.deal_id join companies c on c.id = d.company_id
     where f.note is not null and (${orNote}) order by f.due_date desc`,
  ).all(...params) as Row[];
  return { activities, followUps };
}

// ---------- Search ----------
export function searchPerson(db: DatabaseSync, user: User, q: { name?: string; email?: string }) {
  adminOnly(user);
  const terms = cleanTerms([q.name, q.email]);
  if (terms.length === 0)
    throw new ValidationError(`Type at least ${MIN_TERM} characters of a name or email`);
  const where = terms.map(() => "(lower(c.name) like ? escape '\\' or lower(coalesce(c.email,'')) like ? escape '\\')").join(" or ");
  const params = terms.flatMap((t) => [likeTerm(t), likeTerm(t)]);
  const contacts = db.prepare(
    `select c.id, c.name, c.email, c.phone, c.role, co.name as company_name, co.id as company_id
     from contacts c join companies co on co.id = c.company_id where ${where} order by c.name`,
  ).all(...params) as Row[];
  return { contacts, ...findMentions(db, terms) };
}

// ---------- Export: everything held about one contact ----------
export function exportContact(db: DatabaseSync, user: User, contactId: number) {
  adminOnly(user);
  const contact = db.prepare(
    `select c.id, c.name, c.email, c.phone, c.role, c.created_at, co.id as company_id, co.name as company_name, co.country
     from contacts c join companies co on co.id = c.company_id where c.id = ?`,
  ).get(contactId) as Row | undefined;
  if (!contact) throw new AccessError("Contact not found");
  const terms = cleanTerms([contact.name, contact.email, contact.phone?.length >= 6 ? contact.phone : null]);
  const { activities, followUps } = findMentions(db, terms);
  const history = db.prepare(
    "select at, action, user_id from audit_log where table_name = 'contacts' and row_id = ? order by id",
  ).all(contactId) as Row[];
  audit(db, user, "contacts", "EXPORT", contactId);
  return {
    exported_at: new Date().toISOString(),
    note: "Notes and reminders are included where this person's full name, email or phone appears.",
    contact: {
      name: contact.name, email: contact.email, phone: contact.phone,
      role_in_purchase: contact.role, added_on: contact.created_at,
    },
    company: { name: contact.company_name, country: contact.country },
    mentioned_in_notes: activities.map((a) => ({
      deal: a.deal_title, company: a.company_name, type: a.type, date: a.created_at, text: a.body,
    })),
    mentioned_in_reminders: followUps.map((f) => ({
      deal: f.deal_title, company: f.company_name, due: f.due_date, text: f.note,
    })),
    record_history: history.map((h) => ({ when: h.at, action: h.action, by_user_number: h.user_id })),
  };
}

// ---------- Erase one contact ----------
// Deletes the contact. With redactMentions, also blanks that person's full name, email and
// phone wherever they are typed into notes and reminders. First names alone are NOT touched
// (too risky to blank common words), so an admin should review the search results too.
export function eraseContact(
  db: DatabaseSync, user: User, contactId: number, opts: { redactMentions: boolean },
) {
  adminOnly(user);
  const contact = db.prepare("select * from contacts where id = ?").get(contactId) as Row | undefined;
  if (!contact) throw new AccessError("Contact not found");

  let redactedNotes = 0, redactedReminders = 0;
  db.exec("begin immediate");
  try {
    if (opts.redactMentions) {
      const terms = cleanTerms([contact.name, contact.email, contact.phone?.length >= 6 ? contact.phone : null], 4);
      if (terms.length > 0) {
        const re = new RegExp(terms.map(escapeRegExp).join("|"), "gi");
        const { activities, followUps } = findMentions(db, terms);
        for (const a of activities) {
          const next = a.body.replace(re, REMOVED);
          if (next !== a.body) {
            db.prepare("update activities set body = ? where id = ?").run(next, a.id);
            audit(db, user, "activities", "REDACT", a.id);
            redactedNotes++;
          }
        }
        for (const f of followUps) {
          const next = f.note.replace(re, REMOVED);
          if (next !== f.note) {
            db.prepare("update follow_ups set note = ? where id = ?").run(next, f.id);
            audit(db, user, "follow_ups", "REDACT", f.id);
            redactedReminders++;
          }
        }
      }
    }
    db.prepare("delete from contacts where id = ?").run(contactId);
    audit(db, user, "contacts", "ERASE", contactId);
    db.exec("commit");
  } catch (e) { db.exec("rollback"); throw e; }
  return { redactedNotes, redactedReminders };
}

// ---------- Delete a mistaken deal or company (admin only) ----------
export function deleteDeal(db: DatabaseSync, user: User, dealId: number) {
  adminOnly(user);
  if (!db.prepare("select id from deals where id = ?").get(dealId)) throw new AccessError("Deal not found");
  db.exec("begin immediate");
  try {
    for (const t of ["activities", "follow_ups"] as const)
      for (const r of db.prepare(`select id from ${t} where deal_id = ?`).all(dealId) as Row[])
        audit(db, user, t, "DELETE", r.id);
    db.prepare("delete from deals where id = ?").run(dealId); // notes and reminders go with it
    audit(db, user, "deals", "DELETE", dealId);
    db.exec("commit");
  } catch (e) { db.exec("rollback"); throw e; }
}

export function deleteCompany(db: DatabaseSync, user: User, companyId: number) {
  adminOnly(user);
  if (!db.prepare("select id from companies where id = ?").get(companyId)) throw new AccessError("Company not found");
  db.exec("begin immediate");
  try {
    for (const d of db.prepare("select id from deals where company_id = ?").all(companyId) as Row[]) {
      for (const t of ["activities", "follow_ups"] as const)
        for (const r of db.prepare(`select id from ${t} where deal_id = ?`).all(d.id) as Row[])
          audit(db, user, t, "DELETE", r.id);
      audit(db, user, "deals", "DELETE", d.id);
    }
    for (const c of db.prepare("select id from contacts where company_id = ?").all(companyId) as Row[])
      audit(db, user, "contacts", "DELETE", c.id);
    db.prepare("delete from companies where id = ?").run(companyId); // contacts and deals go with it
    audit(db, user, "companies", "DELETE", companyId);
    db.exec("commit");
  } catch (e) { db.exec("rollback"); throw e; }
}
