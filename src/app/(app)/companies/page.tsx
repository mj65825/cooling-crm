import Link from "next/link";
import { getDb } from "@/lib/db";
import { listAssignableUsers, listCompaniesDetailed } from "@/lib/crm";
import { requireUser } from "@/lib/session";
import { SOURCE_LABEL, label } from "@/lib/labels";
import { createCompanyAction } from "../actions";
import { ErrorBanner, Field, Select, sourceOptions } from "../parts";
import { Icon } from "../../components";
import { badgeCls, btnCls, detailsCardCls, listCls, mutedCls, pageTitleCls, rowLinkCls } from "../../ui";

export default async function CompaniesPage(
  { searchParams }: { searchParams: Promise<{ error?: string }> },
) {
  const { error } = await searchParams;
  const user = await requireUser();
  const db = getDb();
  const companies = listCompaniesDetailed(db, user);
  const people = listAssignableUsers(db, user);

  return (
    <div className="space-y-6">
      <div>
        <h1 className={pageTitleCls}>Companies</h1>
        <p className={mutedCls}>{companies.length} customer{companies.length === 1 ? "" : "s"}</p>
      </div>
      <ErrorBanner message={error} />

      <details className={detailsCardCls}>
        <summary>Add a company</summary>
        <form action={createCompanyAction} className="grid gap-4 p-5 sm:grid-cols-2">
          <Field name="name" label="Company name" required max={300} />
          <Field name="country" label="Country" max={200} />
          <Select name="lead_source" label="Lead source" blank="Not set" options={sourceOptions} />
          {people.length > 1 && (
            <Select name="owner_id" label="Account owner" value={String(user.id)}
              options={people.map((p) => [String(p.id), p.full_name] as const)} />
          )}
          <div className="sm:col-span-2"><button className={btnCls}>Save company</button></div>
        </form>
      </details>

      {companies.length === 0 ? <p className="text-ink-3">No companies yet.</p> : (
        <ul className={listCls}>
          {companies.map((c) => (
            <li key={c.id}>
              <Link href={`/companies/${c.id}`} className={rowLinkCls}>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-link">
                    <Icon name="building" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{c.name}</span>
                    <span className="block text-sm text-ink-3">
                      {[c.country, label(SOURCE_LABEL, c.lead_source)].filter(Boolean).join(" · ") || "No details yet"}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-3 text-sm text-ink-3">
                  <span className={badgeCls}>{c.open_deals} open deal{c.open_deals === 1 ? "" : "s"}</span>
                  <span className="hidden sm:inline">{c.owner_name}</span>
                  <Icon name="chevron" className="h-4 w-4" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
