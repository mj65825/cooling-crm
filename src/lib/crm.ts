import type { DatabaseSync } from "node:sqlite";

// The ONLY place that reads or writes CRM records. Every function takes the
// signed-in user, and every query is scoped by role here, never in the browser.
//
// Ownership rules (so everyone who should see a record can):
//  - A company has an owner. Its contacts, deals and follow-ups belong to that same owner.
//  - Notes (activities) are visible to anyone who can see the deal; the author is recorded.

export type Role = "admin" | "manager" | "rep";
export type User = { id: number; role: Role; team_id: number | null };
type Row = Record<string, any>;

export const STAGES = [
  "lead", "qualified", "sample_trial", "quote", "negotiation", "won", "lost",
] as const;
export type Stage = (typeof STAGES)[number];
export const LEAD_SOURCES = ["web", "referral", "trade_show", "outreach", "partner", "other"] as const;
export const CONTACT_ROLES = ["engineering", "procurement", "decision_maker", "other"] as const;
export const TRIAL_RESULTS = ["pending", "passed", "failed"] as const;
export const INCOTERMS = ["EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDP", "FAS", "FOB", "CFR", "CIF"] as const;
export const ACTIVITY_TYPES = ["call", "meeting", "email", "note"] as const;

export class AccessError extends Error {}      // not allowed / not found for this user
export class ValidationError extends Error {}  // bad input; message is safe to show

// ---------- Validation helpers ----------
function text(v: unknown, label: string, max: number, required = false): string | null {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) {
    if (required) throw new ValidationError(`${label} is required`);
    return null;
  }
  if (typeof v !== "string") throw new ValidationError(`${label} must be text`);
  const s = v.trim();
  if (s.length > max) throw new ValidationError(`${label} is too long (max ${max} characters)`);
  return s;
}

function oneOf<T extends string>(v: unknown, list: readonly T[], label: string): T | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !list.includes(v as T)) throw new ValidationError(`Unknown ${label}`);
  return v as T;
}

function isoDate(v: unknown, label: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)
      || new Date(v + "T00:00:00Z").toISOString().slice(0, 10) !== v)
    throw new ValidationError(`${label} must be a real date (YYYY-MM-DD)`);
  return v;
}

function email(v: unknown): string | null {
  const s = text(v, "Email", 254);
  if (s !== null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) throw new ValidationError("Email looks invalid");
  return s;
}

// ---------- Scoping ----------
// Which owner ids can this user see? null means "everyone" (admin).
export function visibleOwnerIds(db: DatabaseSync, user: User): number[] | null {
  if (user.role === "admin") return null;
  if (user.role === "manager" && user.team_id !== null) {
    const rows = db
      .prepare("select id from users where team_id = ? and active = 1")
      .all(user.team_id) as { id: number }[];
    return [...new Set([user.id, ...rows.map((r) => r.id)])];
  }
  return [user.id];
}

// Builds "col in (?,?,?)" safely using parameters. Admin gets "1 = 1".
function scope(db: DatabaseSync, user: User, col = "owner_id") {
  const ids = visibleOwnerIds(db, user);
  if (ids === null) return { sql: "1 = 1", params: [] as number[] };
  return { sql: `${col} in (${ids.map(() => "?").join(",")})`, params: ids };
}

export function canAccessOwner(db: DatabaseSync, user: User, ownerId: number) {
  const ids = visibleOwnerIds(db, user);
  return ids === null || ids.includes(ownerId);
}

export function audit(
  db: DatabaseSync, user: User, table: string, action: string, rowId: number | null,
) {
  db.prepare(
    "insert into audit_log (user_id, table_name, action, row_id) values (?,?,?,?)",
  ).run(user.id, table, action, rowId);
}

// Users this person may assign records to (admin: everyone, manager: team, rep: self).
export function listAssignableUsers(db: DatabaseSync, user: User) {
  const s = scope(db, user, "id");
  return db
    .prepare(`select id, full_name, role from users where active = 1 and ${s.sql} order by full_name`)
    .all(...s.params) as { id: number; full_name: string; role: Role }[];
}

function resolveOwner(db: DatabaseSync, user: User, wanted?: number | null): number {
  if (wanted === undefined || wanted === null || wanted === user.id) return user.id;
  if (!canAccessOwner(db, user, wanted)) throw new AccessError("You cannot assign records to that person");
  if (!db.prepare("select id from users where id = ? and active = 1").get(wanted))
    throw new ValidationError("That user does not exist or is inactive");
  return wanted;
}

// ---------- Settings (time zone) ----------
export function getTimezone(db: DatabaseSync): string {
  const r = db.prepare("select value from settings where key = 'timezone'").get() as Row | undefined;
  return r?.value ?? "Asia/Kolkata";
}

export function setTimezone(db: DatabaseSync, user: User, tz: string) {
  if (user.role !== "admin") throw new AccessError("Only an admin can change the time zone");
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); }
  catch { throw new ValidationError("Unknown time zone"); }
  db.prepare("insert into settings (key, value) values ('timezone', ?) on conflict(key) do update set value = excluded.value").run(tz);
  audit(db, user, "settings", "UPDATE", null);
}

// Today's date (YYYY-MM-DD) in the business time zone: decides what is "overdue".
export function todayIn(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function getUserLocale(db: DatabaseSync, userId: number): string {
  const r = db.prepare("select locale from users where id = ?").get(userId) as Row | undefined;
  return r?.locale ?? "en-IN";
}

// ---------- Companies ----------
export type CompanyInput = {
  name: string; country?: string | null; lead_source?: string | null; owner_id?: number | null;
};

export function listCompanies(db: DatabaseSync, user: User) {
  const s = scope(db, user);
  return db.prepare(`select * from companies where ${s.sql} order by name`).all(...s.params);
}

export function listCompaniesDetailed(db: DatabaseSync, user: User) {
  const s = scope(db, user, "c.owner_id");
  return db.prepare(
    `select c.*, u.full_name as owner_name,
       (select count(*) from deals d where d.company_id = c.id
          and d.stage not in ('won','lost')) as open_deals
     from companies c join users u on u.id = c.owner_id
     where ${s.sql} order by c.name`,
  ).all(...s.params) as Row[];
}

export function getCompany(db: DatabaseSync, user: User, id: number) {
  const s = scope(db, user);
  return db.prepare(`select * from companies where id = ? and ${s.sql}`).get(id, ...s.params) as Row | undefined;
}

export function getCompanyDetailed(db: DatabaseSync, user: User, id: number) {
  const s = scope(db, user, "c.owner_id");
  return db.prepare(
    `select c.*, u.full_name as owner_name from companies c
     join users u on u.id = c.owner_id where c.id = ? and ${s.sql}`,
  ).get(id, ...s.params) as Row | undefined;
}

export function createCompany(db: DatabaseSync, user: User, input: CompanyInput) {
  const name = text(input.name, "Company name", 200, true);
  const country = text(input.country, "Country", 100);
  const source = oneOf(input.lead_source, LEAD_SOURCES, "lead source");
  const owner = resolveOwner(db, user, input.owner_id);
  const r = db
    .prepare("insert into companies (name, country, lead_source, owner_id) values (?,?,?,?)")
    .run(name, country, source, owner);
  audit(db, user, "companies", "INSERT", Number(r.lastInsertRowid));
  return Number(r.lastInsertRowid);
}

export function updateCompany(
  db: DatabaseSync, user: User, id: number, patch: Omit<CompanyInput, "owner_id">,
) {
  if (!getCompany(db, user, id)) throw new AccessError("Company not found");
  db.prepare("update companies set name = ?, country = ?, lead_source = ? where id = ?").run(
    text(patch.name, "Company name", 200, true),
    text(patch.country, "Country", 100),
    oneOf(patch.lead_source, LEAD_SOURCES, "lead source"),
    id,
  );
  audit(db, user, "companies", "UPDATE", id);
}

// Hand a whole company (with its contacts, deals and reminders) to another person.
export function reassignCompany(db: DatabaseSync, user: User, companyId: number, newOwnerId: number) {
  if (user.role === "rep") throw new AccessError("Only a manager or admin can reassign");
  if (!getCompany(db, user, companyId)) throw new AccessError("Company not found");
  const owner = resolveOwner(db, user, newOwnerId);
  db.exec("begin");
  try {
    db.prepare("update companies set owner_id = ? where id = ?").run(owner, companyId);
    db.prepare("update contacts set owner_id = ? where company_id = ?").run(owner, companyId);
    db.prepare("update deals set owner_id = ? where company_id = ?").run(owner, companyId);
    db.prepare(
      "update follow_ups set owner_id = ? where deal_id in (select id from deals where company_id = ?)",
    ).run(owner, companyId);
    db.exec("commit");
  } catch (e) { db.exec("rollback"); throw e; }
  audit(db, user, "companies", "REASSIGN", companyId);
}

// ---------- Contacts ----------
export type ContactInput = {
  company_id: number; name: string; email?: string | null; phone?: string | null; role?: string | null;
};

export function listContacts(db: DatabaseSync, user: User, companyId?: number) {
  const s = scope(db, user);
  const extra = companyId === undefined ? "" : " and company_id = ?";
  const params = companyId === undefined ? s.params : [...s.params, companyId];
  return db
    .prepare(`select * from contacts where ${s.sql}${extra} order by name`)
    .all(...params) as Row[];
}

export function createContact(db: DatabaseSync, user: User, input: ContactInput) {
  const company = getCompany(db, user, input.company_id);
  if (!company) throw new AccessError("Company not found");
  const r = db
    .prepare("insert into contacts (company_id, name, email, phone, role, owner_id) values (?,?,?,?,?,?)")
    .run(
      input.company_id,
      text(input.name, "Contact name", 200, true),
      email(input.email),
      text(input.phone, "Phone", 50),
      oneOf(input.role, CONTACT_ROLES, "contact role") ?? "other",
      company.owner_id,
    );
  audit(db, user, "contacts", "INSERT", Number(r.lastInsertRowid));
  return Number(r.lastInsertRowid);
}

// ---------- Deals ----------
export type DealFields = {
  title: string; stage?: string | null; value: number; currency: string;
  expected_close?: string | null; confidence: number; lead_source?: string | null;
  product_line?: string | null; volume_litres?: number | null; incoterms?: string | null;
  sample_shipped_on?: string | null; trial_result?: string | null;
};
export type DealInput = DealFields & { company_id: number };

function cleanDeal(i: DealFields) {
  if (typeof i.value !== "number" || !(i.value >= 0) || !Number.isFinite(i.value))
    throw new ValidationError("Value must be zero or more");
  if (typeof i.currency !== "string" || !/^[A-Z]{3}$/.test(i.currency))
    throw new ValidationError("Currency must be a 3-letter code such as USD or INR");
  if (!Number.isInteger(i.confidence) || i.confidence < 0 || i.confidence > 100)
    throw new ValidationError("Confidence must be a whole number from 0 to 100");
  const vol = i.volume_litres ?? null;
  if (vol !== null && (typeof vol !== "number" || !(vol >= 0) || !Number.isFinite(vol)))
    throw new ValidationError("Volume must be zero or more");
  return {
    title: text(i.title, "Deal title", 200, true)!,
    stage: oneOf(i.stage, STAGES, "stage") ?? "lead",
    value: i.value,
    currency: i.currency,
    expected_close: isoDate(i.expected_close, "Expected close date"),
    confidence: i.confidence,
    lead_source: oneOf(i.lead_source, LEAD_SOURCES, "lead source"),
    product_line: text(i.product_line, "Product line", 100),
    volume_litres: vol,
    incoterms: oneOf(i.incoterms, INCOTERMS, "incoterm"),
    sample_shipped_on: isoDate(i.sample_shipped_on, "Sample shipped date"),
    trial_result: oneOf(i.trial_result, TRIAL_RESULTS, "trial result"),
  };
}

export function listDeals(db: DatabaseSync, user: User) {
  const s = scope(db, user);
  return db.prepare(`select * from deals where ${s.sql} order by created_at desc`).all(...s.params);
}

// Deals with company and owner names. The company name is only shown if the
// viewer can see that company too.
export function listDealsDetailed(
  db: DatabaseSync, user: User, filter: { stage?: string | null; company_id?: number } = {},
) {
  const d = scope(db, user, "d.owner_id");
  const c = scope(db, user, "c.owner_id");
  const where = [d.sql];
  const params: (string | number)[] = [...c.params, ...d.params];
  if (filter.stage) { where.push("d.stage = ?"); params.push(oneOf(filter.stage, STAGES, "stage")!); }
  if (filter.company_id !== undefined) { where.push("d.company_id = ?"); params.push(filter.company_id); }
  return db.prepare(
    `select d.*, u.full_name as owner_name,
       (select c.name from companies c where c.id = d.company_id and ${c.sql}) as company_name
     from deals d join users u on u.id = d.owner_id
     where ${where.join(" and ")} order by d.created_at desc, d.id desc`,
  ).all(...params) as Row[];
}

export function getDeal(db: DatabaseSync, user: User, id: number) {
  const s = scope(db, user);
  return db.prepare(`select * from deals where id = ? and ${s.sql}`).get(id, ...s.params) as Row | undefined;
}

export function getDealDetailed(
  db: DatabaseSync, user: User, id: number,
): (Row & { company_name: string | null; owner_name: string }) | undefined {
  const deal = getDeal(db, user, id);
  if (!deal) return undefined;
  const c = scope(db, user, "owner_id");
  const company = db
    .prepare(`select id, name from companies where id = ? and ${c.sql}`)
    .get(deal.company_id, ...c.params) as Row | undefined;
  const owner = db.prepare("select full_name from users where id = ?").get(deal.owner_id) as Row;
  return { ...deal, company_name: company?.name ?? null, owner_name: owner.full_name as string };
}

export function createDeal(db: DatabaseSync, user: User, input: DealInput) {
  const company = getCompany(db, user, input.company_id);
  if (!company) throw new AccessError("Company not found");
  const d = cleanDeal(input);
  const r = db.prepare(
    `insert into deals (company_id, title, stage, value, currency, expected_close, confidence,
       lead_source, product_line, volume_litres, incoterms, sample_shipped_on, trial_result, owner_id)
     values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(input.company_id, d.title, d.stage, d.value, d.currency, d.expected_close, d.confidence,
    d.lead_source, d.product_line, d.volume_litres, d.incoterms, d.sample_shipped_on,
    d.trial_result, company.owner_id);
  audit(db, user, "deals", "INSERT", Number(r.lastInsertRowid));
  return Number(r.lastInsertRowid);
}

export function updateDeal(db: DatabaseSync, user: User, id: number, patch: Partial<DealFields>) {
  const current = getDeal(db, user, id);
  if (!current) throw new AccessError("Deal not found");
  const d = cleanDeal({ ...(current as unknown as DealFields), ...patch });
  db.prepare(
    `update deals set title=?, stage=?, value=?, currency=?, expected_close=?, confidence=?,
       lead_source=?, product_line=?, volume_litres=?, incoterms=?, sample_shipped_on=?, trial_result=?
     where id=?`,
  ).run(d.title, d.stage, d.value, d.currency, d.expected_close, d.confidence, d.lead_source,
    d.product_line, d.volume_litres, d.incoterms, d.sample_shipped_on, d.trial_result, id);
  audit(db, user, "deals", "UPDATE", id);
}

// ---------- Activities (call / meeting / pasted email / note) ----------
export function addActivity(
  db: DatabaseSync, user: User,
  input: { deal_id: number; type: string; body: string },
) {
  if (!getDeal(db, user, input.deal_id)) throw new AccessError("Deal not found");
  const type = oneOf(input.type, ACTIVITY_TYPES, "note type") ?? "note";
  const body = text(input.body, "Note", 20000, true)!;
  const r = db
    .prepare("insert into activities (deal_id, type, body, owner_id) values (?,?,?,?)")
    .run(input.deal_id, type, body, user.id);
  audit(db, user, "activities", "INSERT", Number(r.lastInsertRowid));
  return Number(r.lastInsertRowid);
}

export function listActivities(db: DatabaseSync, user: User, dealId: number) {
  if (!getDeal(db, user, dealId)) throw new AccessError("Deal not found");
  return db.prepare(
    `select a.*, u.full_name as author from activities a
     join users u on u.id = a.owner_id where a.deal_id = ?
     order by a.created_at desc, a.id desc`,
  ).all(dealId) as Row[];
}

// ---------- Follow-ups ----------
export function addFollowUp(
  db: DatabaseSync, user: User, input: { deal_id: number; due_date: string; note?: string | null },
) {
  const deal = getDeal(db, user, input.deal_id);
  if (!deal) throw new AccessError("Deal not found");
  const due = isoDate(input.due_date, "Due date");
  if (!due) throw new ValidationError("Due date is required");
  const r = db
    .prepare("insert into follow_ups (deal_id, due_date, note, owner_id) values (?,?,?,?)")
    .run(input.deal_id, due, text(input.note, "Reminder note", 500), deal.owner_id);
  audit(db, user, "follow_ups", "INSERT", Number(r.lastInsertRowid));
  return Number(r.lastInsertRowid);
}

export function listFollowUps(db: DatabaseSync, user: User, dealId: number) {
  if (!getDeal(db, user, dealId)) throw new AccessError("Deal not found");
  return db
    .prepare("select * from follow_ups where deal_id = ? order by done, due_date")
    .all(dealId) as Row[];
}

// Marks a reminder done. Returns the deal id so the page can go back to it.
export function completeFollowUp(db: DatabaseSync, user: User, id: number): number {
  const s = scope(db, user);
  const f = db.prepare(`select * from follow_ups where id = ? and ${s.sql}`).get(id, ...s.params) as Row | undefined;
  if (!f) throw new AccessError("Reminder not found");
  db.prepare("update follow_ups set done = 1 where id = ?").run(id);
  audit(db, user, "follow_ups", "COMPLETE", id);
  return f.deal_id as number;
}

// ---------- Dashboard ----------
export function dashboard(db: DatabaseSync, user: User, today: string) {
  const s = scope(db, user);
  const byStage = db.prepare(
    `select stage, currency, count(*) as deals, sum(value) as total
     from deals where ${s.sql} group by stage, currency`,
  ).all(...s.params) as Row[];

  // Weighted pipeline: open deals only (not won or lost), value x confidence.
  const weighted = db.prepare(
    `select currency, sum(value * confidence / 100.0) as weighted
     from deals where ${s.sql} and stage not in ('won','lost') group by currency`,
  ).all(...s.params) as Row[];

  const f = scope(db, user, "f.owner_id");
  const overdue = db.prepare(
    `select f.*, d.title as deal_title, u.full_name as owner_name
     from follow_ups f join deals d on d.id = f.deal_id join users u on u.id = f.owner_id
     where ${f.sql} and f.done = 0 and f.due_date < ? order by f.due_date`,
  ).all(...f.params, today) as Row[];

  const overdueByOwner = db.prepare(
    `select u.full_name as owner_name, count(*) as overdue
     from follow_ups f join users u on u.id = f.owner_id
     where ${f.sql} and f.done = 0 and f.due_date < ? group by f.owner_id order by overdue desc`,
  ).all(...f.params, today) as Row[];

  const counts = db.prepare(
    `select sum(stage = 'won') as won, sum(stage = 'lost') as lost
     from deals where ${s.sql}`,
  ).get(...s.params) as Row;
  const won = Number(counts.won ?? 0), lost = Number(counts.lost ?? 0);
  const winRate = won + lost === 0 ? null : won / (won + lost);

  const avgWon = db.prepare(
    `select currency, avg(value) as average, count(*) as deals
     from deals where ${s.sql} and stage = 'won' group by currency`,
  ).all(...s.params) as Row[];

  return { byStage, weighted, overdue, overdueByOwner, won, lost, winRate, avgWon };
}
