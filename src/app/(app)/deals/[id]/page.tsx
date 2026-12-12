import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  ACTIVITY_TYPES, getDealDetailed, getTimezone, getUserLocale, listActivities, listFollowUps, todayIn,
} from "@/lib/crm";
import { requireUser } from "@/lib/session";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { ACTIVITY_LABEL, SOURCE_LABEL, TRIAL_LABEL, label } from "@/lib/labels";
import {
  addActivityAction, addFollowUpAction, completeFollowUpAction, deleteDealAction, updateDealAction,
} from "../../actions";
import { DangerZone, DealFormFields, ErrorBanner, Field, Select } from "../../parts";
import { Avatar, Icon, Meter, StagePill, type IconName } from "../../../components";
import { btnCls, btnGhostCls, cardCls, detailsCardCls, inputCls, labelCls, mutedCls, sectionTitleCls } from "../../../ui";

const ACTIVITY_ICON: Record<string, IconName> = { call: "phone", meeting: "users", email: "mail", note: "note" };

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wider text-ink-3">{name}</dt>
      <dd className="mt-1 text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

export default async function DealPage(
  { params, searchParams }: {
    params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }>;
  },
) {
  const { id: rawId } = await params;
  const { error } = await searchParams;
  const dealId = Number(rawId);
  if (!Number.isInteger(dealId) || dealId <= 0) notFound();

  const user = await requireUser();
  const db = getDb();
  const deal = getDealDetailed(db, user, dealId);
  if (!deal) notFound(); // also what a rep sees for someone else's deal

  const locale = getUserLocale(db, user.id);
  const tz = getTimezone(db);
  const today = todayIn(tz);
  const activities = listActivities(db, user, dealId);
  const followUps = listFollowUps(db, user, dealId);

  return (
    <div className="space-y-8">
      <div>
        <Link href={deal.company_name ? `/companies/${deal.company_id}` : "/deals"}
          className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
          <Icon name="chevron" className="h-4 w-4 rotate-180" /> {deal.company_name ?? "Deals"}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{deal.title}</h1>
          <StagePill stage={deal.stage} />
        </div>
      </div>
      <ErrorBanner message={error} />

      <section className={`${cardCls} space-y-6`} aria-label="Deal summary">
        <div className="grid gap-6 sm:grid-cols-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-3">Deal value</p>
            <p className="tabular mt-1 text-2xl font-semibold tracking-tight text-ink lg:text-3xl">{formatMoney(deal.value, deal.currency, locale)}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-3">Confidence</p>
            <p className="tabular mt-1 text-2xl font-semibold tracking-tight text-ink lg:text-3xl">{deal.confidence}%</p>
            <div className="mt-2"><Meter value={deal.confidence} label={`Confidence ${deal.confidence}%`} /></div>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-3">Weighted</p>
            <p className="tabular mt-1 text-2xl font-semibold tracking-tight text-link lg:text-3xl">
              {formatMoney((deal.value * deal.confidence) / 100, deal.currency, locale)}
            </p>
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-3">
          {deal.expected_close && <Fact name="Expected close">{formatDate(deal.expected_close, locale)}</Fact>}
          {deal.product_line && <Fact name="Product">{deal.product_line}</Fact>}
          {deal.volume_litres != null && <Fact name="Volume">{formatNumber(deal.volume_litres, locale)} L</Fact>}
          {deal.incoterms && <Fact name="Shipping terms">{deal.incoterms}</Fact>}
          {deal.sample_shipped_on && <Fact name="Sample shipped">{formatDate(deal.sample_shipped_on, locale)}</Fact>}
          {deal.trial_result && <Fact name="Trial">{label(TRIAL_LABEL, deal.trial_result)}</Fact>}
          {deal.lead_source && <Fact name="Lead source">{label(SOURCE_LABEL, deal.lead_source)}</Fact>}
          <Fact name="Owner">
            <span className="inline-flex items-center gap-2"><Avatar name={deal.owner_name} className="h-6 w-6 text-[10px]" />{deal.owner_name}</span>
          </Fact>
        </dl>
      </section>

      <details className={detailsCardCls}>
        <summary>Edit deal</summary>
        <form action={updateDealAction} className="space-y-4 p-5">
          <input type="hidden" name="deal_id" value={deal.id} />
          <DealFormFields deal={deal} />
          <button className={btnCls}>Save changes</button>
        </form>
      </details>

      <section className="space-y-3">
        <h2 className={sectionTitleCls}>Follow-ups</h2>
        {followUps.length === 0 ? <p className="text-ink-3">No reminders set.</p> : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">
            {followUps.map((f) => {
              const late = !f.done && f.due_date < today;
              return (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <span className="flex items-center gap-3">
                    <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      f.done ? "bg-ok-soft text-ok" : late ? "bg-bad-soft text-bad" : "bg-brand-soft text-link"}`}>
                      <Icon name={f.done ? "check" : late ? "alert" : "clock"} className="h-4 w-4" />
                    </span>
                    <span className={f.done ? "text-ink-3 line-through" : ""}>
                      <span className={`block text-sm font-medium ${late ? "text-bad" : "text-ink"}`}>
                        {formatDate(f.due_date, locale)}{late ? " (overdue)" : ""}{f.done ? " (done)" : ""}
                      </span>
                      {f.note && <span className="block text-sm text-ink-2">{f.note}</span>}
                    </span>
                  </span>
                  {!f.done && (
                    <form action={completeFollowUpAction}>
                      <input type="hidden" name="follow_up_id" value={f.id} />
                      <button className={btnGhostCls}><Icon name="check" className="h-4 w-4" /> Mark done</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <form action={addFollowUpAction} className={`${cardCls} grid gap-4 sm:grid-cols-3`}>
          <input type="hidden" name="deal_id" value={deal.id} />
          <Field name="due_date" label="Remind me on" type="date" required />
          <div className="sm:col-span-2"><Field name="note" label="What to do" max={500} /></div>
          <div className="sm:col-span-3"><button className={btnCls}><Icon name="plus" className="h-4 w-4" /> Add reminder</button></div>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className={sectionTitleCls}>Conversation log</h2>
        <form action={addActivityAction} className={`${cardCls} space-y-4`}>
          <input type="hidden" name="deal_id" value={deal.id} />
          <Select name="type" label="What happened" value="note"
            options={ACTIVITY_TYPES.map((t) => [t, ACTIVITY_LABEL[t]] as const)} />
          <label className={labelCls}>
            <span className="mb-1 block">Notes (type what was said, or paste an email)</span>
            <textarea name="body" required rows={5} maxLength={20000} className={inputCls} />
            <span className="mt-1 block text-xs font-normal text-ink-3">
              Keep to business facts. Do not record health, religion, political views, ID numbers or other sensitive personal details.
            </span>
          </label>
          <button className={btnCls}><Icon name="plus" className="h-4 w-4" /> Add to log</button>
        </form>
        {activities.length === 0 ? <p className="text-ink-3">Nothing logged yet.</p> : (
          <ol className="space-y-3">
            {activities.map((a) => (
              <li key={a.id} className="flex gap-3">
                <span className="mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-link">
                  <Icon name={ACTIVITY_ICON[a.type] ?? "note"} className="h-4 w-4" />
                </span>
                <div className={`${cardCls} min-w-0 flex-1 !p-4`}>
                  <p className={mutedCls}>
                    <span className="font-medium text-ink-2">{ACTIVITY_LABEL[a.type]}</span> · {a.author} · {formatDateTime(a.created_at, locale, tz)}
                  </p>
                  {/* Plain text only: React escapes it, so a pasted email can never run code. */}
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{a.body}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {user.role === "admin" && (
        <DangerZone
          action={deleteDealAction} idName="deal_id" idValue={deal.id} title="Delete this deal"
          warning="Deletes this deal together with all its notes and reminders. The deletion is recorded in the audit log."
        />
      )}
    </div>
  );
}
