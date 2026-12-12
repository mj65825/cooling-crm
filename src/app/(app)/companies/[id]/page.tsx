import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  CONTACT_ROLES, getCompanyDetailed, getUserLocale, listContacts, listDealsDetailed,
} from "@/lib/crm";
import { requireUser } from "@/lib/session";
import { formatDate, formatMoney } from "@/lib/format";
import { ROLE_LABEL, SOURCE_LABEL, label } from "@/lib/labels";
import { createContactAction, createDealAction, deleteCompanyAction, updateCompanyAction } from "../../actions";
import { DangerZone, DealFormFields, ErrorBanner, Field, Select, sourceOptions } from "../../parts";
import { Avatar, Icon, Meter, StagePill } from "../../../components";
import { badgeCls, btnCls, detailsCardCls, listCls, mutedCls, rowLinkCls, sectionTitleCls } from "../../../ui";

export default async function CompanyPage(
  { params, searchParams }: {
    params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }>;
  },
) {
  const { id: rawId } = await params;
  const { error } = await searchParams;
  const companyId = Number(rawId);
  if (!Number.isInteger(companyId) || companyId <= 0) notFound();

  const user = await requireUser();
  const db = getDb();
  const company = getCompanyDetailed(db, user, companyId);
  if (!company) notFound(); // also what a rep sees for someone else's company

  const locale = getUserLocale(db, user.id);
  const contacts = listContacts(db, user, companyId);
  const deals = listDealsDetailed(db, user, { company_id: companyId });

  return (
    <div className="space-y-8">
      <div>
        <Link href="/companies" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
          <Icon name="chevron" className="h-4 w-4 rotate-180" /> Companies
        </Link>
        <div className="mt-3 flex items-center gap-4">
          <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-link">
            <Icon name="building" className="h-7 w-7" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{company.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-3">
              {company.country && <span className={badgeCls}>{company.country}</span>}
              {company.lead_source && <span className={badgeCls}>{label(SOURCE_LABEL, company.lead_source)}</span>}
              <span>Owner: {company.owner_name}</span>
            </p>
          </div>
        </div>
      </div>
      <ErrorBanner message={error} />

      <details className={detailsCardCls}>
        <summary>Edit company details</summary>
        <form action={updateCompanyAction} className="grid gap-4 p-5 sm:grid-cols-2">
          <input type="hidden" name="company_id" value={company.id} />
          <Field name="name" label="Company name" defaultValue={company.name} required max={300} />
          <Field name="country" label="Country" defaultValue={company.country} max={200} />
          <Select name="lead_source" label="Lead source" value={company.lead_source} blank="Not set" options={sourceOptions} />
          <div className="sm:col-span-2"><button className={btnCls}>Save changes</button></div>
        </form>
      </details>

      <section className="space-y-3">
        <h2 className={sectionTitleCls}>Contacts ({contacts.length})</h2>
        {contacts.length === 0 ? <p className="text-ink-3">No contacts yet.</p> : (
          <ul className={listCls}>
            {contacts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                <span className="flex items-center gap-3">
                  <Avatar name={c.name} />
                  <span>
                    <span className="block font-medium text-ink">{c.name}</span>
                    <span className="mt-0.5 block"><span className={badgeCls}>{label(ROLE_LABEL, c.role)}</span></span>
                  </span>
                </span>
                <span className="text-sm text-ink-3">{[c.email, c.phone].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
        <details className={detailsCardCls}>
          <summary>Add a contact</summary>
          <form action={createContactAction} className="grid gap-4 p-5 sm:grid-cols-2">
            <input type="hidden" name="company_id" value={company.id} />
            <Field name="name" label="Name" required max={300} />
            <Select name="role" label="Role in the purchase" value="other"
              options={CONTACT_ROLES.map((r) => [r, ROLE_LABEL[r]] as const)} />
            <Field name="email" label="Email" type="email" max={254} />
            <Field name="phone" label="Phone" max={50} />
            <div className="sm:col-span-2"><button className={btnCls}>Save contact</button></div>
          </form>
        </details>
      </section>

      <section className="space-y-3">
        <h2 className={sectionTitleCls}>Deals ({deals.length})</h2>
        {deals.length === 0 ? <p className="text-ink-3">No deals yet.</p> : (
          <ul className={listCls}>
            {deals.map((d) => (
              <li key={d.id}>
                <Link href={`/deals/${d.id}`} className={rowLinkCls}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{d.title}</span>
                    <span className={`${mutedCls} block`}>{d.expected_close ? `Expected close ${formatDate(d.expected_close, locale)}` : "No close date"}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <StagePill stage={d.stage} />
                    <span className="tabular text-sm font-semibold text-ink">{formatMoney(d.value, d.currency, locale)}</span>
                    <Meter value={d.confidence} label={`Confidence ${d.confidence}%`} />
                    <Icon name="chevron" className="h-4 w-4 text-ink-3" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <details className={detailsCardCls}>
          <summary>Add a deal</summary>
          <form action={createDealAction} className="space-y-4 p-5">
            <input type="hidden" name="company_id" value={company.id} />
            <DealFormFields />
            <button className={btnCls}>Save deal</button>
          </form>
        </details>
      </section>

      {user.role === "admin" && (
        <DangerZone
          action={deleteCompanyAction} idName="company_id" idValue={company.id} title="Delete this company"
          warning="Deletes the company together with all its contacts, deals, notes and reminders. The deletion is recorded in the audit log."
        />
      )}
    </div>
  );
}
