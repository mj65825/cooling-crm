import Link from "next/link";
import { getDb } from "@/lib/db";
import { ValidationError } from "@/lib/crm";
import { searchPerson } from "@/lib/privacy";
import { requireAdmin } from "@/lib/session";
import { ROLE_LABEL, label } from "@/lib/labels";
import { eraseContactAction } from "../../actions";
import { ErrorBanner, Field } from "../../parts";
import { btnCls, btnGhostCls, cardCls, mutedCls } from "../../../ui";

const snippet = (s: string) => (s.length > 240 ? s.slice(0, 240) + "..." : s);

export default async function PrivacyPage(
  { searchParams }: { searchParams: Promise<{ name?: string; email?: string; error?: string; erased?: string }> },
) {
  const { name = "", email = "", error, erased } = await searchParams;
  const user = await requireAdmin();
  const db = getDb();

  let result: ReturnType<typeof searchPerson> | null = null;
  let searchError: string | undefined;
  if (name.trim() || email.trim()) {
    try {
      result = searchPerson(db, user, { name: name.slice(0, 200), email: email.slice(0, 200) });
    } catch (e) {
      if (e instanceof ValidationError) searchError = e.message;
      else throw e;
    }
  }

  // "erased" is only ever two numbers like 2.1 (notes changed . reminders changed)
  const m = erased?.match(/^(\d{1,4})\.(\d{1,4})$/);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Privacy requests</h1>
      <div className={`${cardCls} space-y-2 text-sm`}>
        <p className="font-medium">When someone asks what you hold about them, or asks you to delete it:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Check the person really is who they say they are before sharing or deleting anything.</li>
          <li>Search for them below, then download their data and send it to them.</li>
          <li>To delete, erase the contact. Tick the box to also blank their full name, email and phone inside notes and reminders.</li>
          <li>Read the notes listed below by hand: a first name on its own is not detected automatically.</li>
        </ol>
        <p className={mutedCls}>
          Backup copies still contain old data until they are deleted. Keep backups for a limited time only (for example 30 to 90 days).
          This page is for admins only, and every action is recorded in the audit log by record number.
        </p>
      </div>

      <ErrorBanner message={error ?? searchError} />
      {m && (
        <p role="status" className="rounded-md border border-ok/30 bg-ok-soft p-3 text-sm text-ok">
          Contact erased. Notes changed: {m[1]}. Reminders changed: {m[2]}.
        </p>
      )}

      <form method="get" className={`${cardCls} grid gap-4 sm:grid-cols-3`}>
        <Field name="name" label="Name" defaultValue={name} max={200} />
        <Field name="email" label="Email" defaultValue={email} max={200} />
        <div className="flex items-end"><button className={btnCls}>Search</button></div>
      </form>

      {result && (
        <>
          <section className="space-y-3">
            <h2 className="text-lg font-medium">Contacts found ({result.contacts.length})</h2>
            {result.contacts.length === 0 && <p className="text-ink-3">No contact matches.</p>}
            {result.contacts.map((c) => (
              <div key={c.id} className={`${cardCls} space-y-3`}>
                <div>
                  <p className="font-medium">{c.name} <span className={mutedCls}>· {label(ROLE_LABEL, c.role)}</span></p>
                  <p className={mutedCls}>
                    <Link href={`/companies/${c.company_id}`} className="hover:underline">{c.company_name}</Link>
                    {[c.email, c.phone].filter(Boolean).map((v) => ` · ${v}`).join("")}
                  </p>
                </div>
                <div className="flex flex-wrap items-start gap-4">
                  <a href={`/admin/privacy/export?contact_id=${c.id}`} className={btnGhostCls}>Download their data (JSON)</a>
                  <form action={eraseContactAction} className="space-y-2">
                    <input type="hidden" name="contact_id" value={c.id} />
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="redact" value="yes" defaultChecked />
                      Also blank their name, email and phone inside notes and reminders
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="confirm" value="yes" required />
                      I understand this cannot be undone
                    </label>
                    <button className="inline-flex items-center justify-center rounded-lg bg-[#b42318] px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#912018]">
                      Erase this contact
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-medium">Notes and reminders that mention them ({result.activities.length + result.followUps.length})</h2>
            {[...result.activities.map((a) => ({ key: `a${a.id}`, deal_id: a.deal_id, deal: a.deal_title, company: a.company_name, kind: a.type, text: a.body })),
              ...result.followUps.map((f) => ({ key: `f${f.id}`, deal_id: f.deal_id, deal: f.deal_title, company: f.company_name, kind: "reminder", text: f.note }))]
              .map((n) => (
                <div key={n.key} className={cardCls}>
                  <p className={mutedCls}>
                    <Link href={`/deals/${n.deal_id}`} className="hover:underline">{n.deal}</Link> · {n.company} · {n.kind}
                  </p>
                  {/* Plain text only, never HTML */}
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{snippet(n.text)}</p>
                </div>
              ))}
            <p className={mutedCls}>Names typed only as a first name may also appear in other notes. Search the first name too.</p>
          </section>
        </>
      )}
    </div>
  );
}
