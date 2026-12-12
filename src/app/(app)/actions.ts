"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import * as crm from "@/lib/crm";
import * as privacy from "@/lib/privacy";
import { dealFields, id, optId, str } from "@/lib/form";
import { requireUser } from "@/lib/session";
import type { User } from "@/lib/crm";

// Runs one change. On success go to `okPath` (the function may return a better one).
// Expected problems (bad input, not allowed) bounce back with a message; anything
// unexpected is rethrown so it is never hidden or leaked.
async function run(
  failPath: string,
  fn: (user: User, db: ReturnType<typeof getDb>) => string,
): Promise<never> {
  const user = await requireUser();
  let target: string;
  try {
    target = fn(user, getDb());
  } catch (e) {
    if (e instanceof crm.AccessError || e instanceof crm.ValidationError) {
      redirect(`${failPath}?error=${encodeURIComponent(e.message)}`);
    }
    throw e;
  }
  redirect(target);
}

// Where to go after an action: only paths this app owns, never one from the form.
const dealPath = (n: number) => `/deals/${n}`;
const companyPath = (n: number) => `/companies/${n}`;

export async function createCompanyAction(form: FormData) {
  await run("/companies", (user, db) => {
    const newId = crm.createCompany(db, user, {
      name: str(form, "name", 300),
      country: str(form, "country", 200),
      lead_source: str(form, "lead_source", 30),
      owner_id: optId(form, "owner_id"),
    });
    return companyPath(newId);
  });
}

export async function updateCompanyAction(form: FormData) {
  const companyId = id(form, "company_id");
  await run(companyPath(companyId), (user, db) => {
    crm.updateCompany(db, user, companyId, {
      name: str(form, "name", 300),
      country: str(form, "country", 200),
      lead_source: str(form, "lead_source", 30),
    });
    return companyPath(companyId);
  });
}

export async function createContactAction(form: FormData) {
  const companyId = id(form, "company_id");
  await run(companyPath(companyId), (user, db) => {
    crm.createContact(db, user, {
      company_id: companyId,
      name: str(form, "name", 300),
      email: str(form, "email", 400),
      phone: str(form, "phone", 100),
      role: str(form, "role", 30),
    });
    return companyPath(companyId);
  });
}

export async function createDealAction(form: FormData) {
  const companyId = id(form, "company_id");
  await run(companyPath(companyId), (user, db) => {
    const dealId = crm.createDeal(db, user, { company_id: companyId, ...dealFields(form) });
    return dealPath(dealId);
  });
}

export async function updateDealAction(form: FormData) {
  const dealId = id(form, "deal_id");
  await run(dealPath(dealId), (user, db) => {
    crm.updateDeal(db, user, dealId, dealFields(form));
    return dealPath(dealId);
  });
}

export async function addActivityAction(form: FormData) {
  const dealId = id(form, "deal_id");
  await run(dealPath(dealId), (user, db) => {
    crm.addActivity(db, user, {
      deal_id: dealId, type: str(form, "type", 20), body: str(form, "body", 25000),
    });
    return dealPath(dealId);
  });
}

export async function addFollowUpAction(form: FormData) {
  const dealId = id(form, "deal_id");
  await run(dealPath(dealId), (user, db) => {
    crm.addFollowUp(db, user, {
      deal_id: dealId, due_date: str(form, "due_date", 12), note: str(form, "note", 600),
    });
    return dealPath(dealId);
  });
}

// ----- Admin-only: privacy requests and deleting mistakes (checked again in privacy.ts) -----
function confirmed(form: FormData) {
  if (str(form, "confirm", 5) !== "yes") throw new crm.ValidationError("Tick the box to confirm. This cannot be undone.");
}

export async function eraseContactAction(form: FormData) {
  const contactId = id(form, "contact_id");
  const redact = str(form, "redact", 5) === "yes";
  await run("/admin/privacy", (user, db) => {
    confirmed(form);
    const r = privacy.eraseContact(db, user, contactId, { redactMentions: redact });
    return `/admin/privacy?erased=${r.redactedNotes}.${r.redactedReminders}`;
  });
}

export async function deleteDealAction(form: FormData) {
  const dealId = id(form, "deal_id");
  await run(dealPath(dealId), (user, db) => {
    confirmed(form);
    privacy.deleteDeal(db, user, dealId);
    return "/deals";
  });
}

export async function deleteCompanyAction(form: FormData) {
  const companyId = id(form, "company_id");
  await run(companyPath(companyId), (user, db) => {
    confirmed(form);
    privacy.deleteCompany(db, user, companyId);
    return "/companies";
  });
}

export async function completeFollowUpAction(form: FormData) {
  const followUpId = id(form, "follow_up_id");
  const fromDashboard = str(form, "from", 20) === "dashboard";
  await run(fromDashboard ? "/" : "/deals", (user, db) => {
    const dealId = crm.completeFollowUp(db, user, followUpId);
    return fromDashboard ? "/" : dealPath(dealId);
  });
}
