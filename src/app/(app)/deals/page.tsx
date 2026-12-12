import Link from "next/link";
import { getDb } from "@/lib/db";
import { getUserLocale, listDealsDetailed, STAGES } from "@/lib/crm";
import { requireUser } from "@/lib/session";
import { formatDate, formatMoney } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/labels";
import { Icon, Meter, StagePill } from "../../components";
import { listCls, mutedCls, pageTitleCls, rowLinkCls } from "../../ui";

export default async function DealsPage(
  { searchParams }: { searchParams: Promise<{ stage?: string }> },
) {
  const { stage } = await searchParams;
  const active = STAGES.find((s) => s === stage); // ignore anything that is not a real stage
  const user = await requireUser();
  const db = getDb();
  const locale = getUserLocale(db, user.id);
  const deals = listDealsDetailed(db, user, { stage: active });

  const tab = (href: string, text: string, on: boolean) => (
    <Link key={text} href={href} aria-current={on ? "page" : undefined}
      className={`whitespace-nowrap rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
        on ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-ink-2 hover:bg-surface-2"}`}>
      {text}
    </Link>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className={pageTitleCls}>Deals</h1>
        <p className={mutedCls}>
          {deals.length} deal{deals.length === 1 ? "" : "s"}{active ? ` in ${STAGE_LABEL[active]}` : ""}. Add a new deal from a company&apos;s page.
        </p>
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tab("/deals", "All", !active)}
        {STAGES.map((s) => tab(`/deals?stage=${s}`, STAGE_LABEL[s], active === s))}
      </div>

      {deals.length === 0 ? <p className="text-ink-3">No deals here yet.</p> : (
        <ul className={listCls}>
          {deals.map((d) => (
            <li key={d.id}>
              <Link href={`/deals/${d.id}`} className={rowLinkCls}>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{d.title}</span>
                  <span className="block text-sm text-ink-3">{d.company_name ?? "Company hidden"} · {d.owner_name}</span>
                </span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <StagePill stage={d.stage} />
                  <span className="tabular text-sm font-semibold text-ink">{formatMoney(d.value, d.currency, locale)}</span>
                  <Meter value={d.confidence} label={`Confidence ${d.confidence}%`} />
                  <span className="hidden text-sm text-ink-3 md:inline">{d.expected_close ? formatDate(d.expected_close, locale) : ""}</span>
                  <Icon name="chevron" className="h-4 w-4 text-ink-3" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
