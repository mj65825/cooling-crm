import Link from "next/link";
import { getDb } from "@/lib/db";
import { dashboard, getTimezone, getUserLocale, todayIn } from "@/lib/crm";
import { requireUser } from "@/lib/session";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/labels";
import { completeFollowUpAction } from "./actions";
import { Avatar, Icon, STAGE_FILL } from "../components";
import { btnGhostCls, cardCls, mutedCls, pageTitleCls, sectionTitleCls } from "../ui";

const OPEN_STAGES = ["lead", "qualified", "sample_trial", "quote", "negotiation"] as const;

type Row = Record<string, any>;

// Open deals by stage: one bar per stage, length = number of deals. Money is shown as text,
// per currency, never added across currencies. Bars are SVG shapes (no inline styles).
function StageChart({ rows, locale }: { rows: { stage: string; count: number; totals: Row[] }[]; locale: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-1" aria-label="Open deals by stage">
      {rows.map((r) => {
        const pct = (r.count / max) * 100;
        const money = r.totals.map((t) => formatMoney(t.total, t.currency, locale)).join(" · ");
        return (
          <li key={r.stage}>
            <Link href={`/deals?stage=${r.stage}`}
              className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2 sm:grid-cols-[8rem_1fr_2.5rem_minmax(0,14rem)]">
              <span className="text-sm font-medium text-ink">{STAGE_LABEL[r.stage]}</span>
              <svg viewBox="0 0 100 14" preserveAspectRatio="none" className="h-3.5 w-full" role="img"
                aria-label={`${STAGE_LABEL[r.stage]}: ${r.count} deal${r.count === 1 ? "" : "s"}`}>
                <title>{`${STAGE_LABEL[r.stage]}: ${r.count} deal${r.count === 1 ? "" : "s"}${money ? " (" + money + ")" : ""}`}</title>
                <rect width="100" height="14" rx="4" className="fill-line" />
                {r.count > 0 && (
                  <>
                    <rect width={Math.max(pct, 3)} height="14" rx="4" className={STAGE_FILL[r.stage]} />
                    <rect width="3" height="14" className={STAGE_FILL[r.stage]} />
                  </>
                )}
              </svg>
              <span className="tabular text-right text-sm font-semibold text-ink">{r.count}</span>
              <span className="col-span-3 text-xs text-ink-3 sm:col-span-1 sm:text-sm">{money || "No deals"}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Tile({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`${cardCls} ${className}`}>
      <h2 className={sectionTitleCls}>{label}</h2>
      <div className="mt-3">{children}</div>
    </div>
  );
}

export default async function Pipeline() {
  const user = await requireUser();
  const db = getDb();
  const locale = getUserLocale(db, user.id);
  const tz = getTimezone(db);
  const today = todayIn(tz);
  const d = dashboard(db, user, today);

  const stageRows = OPEN_STAGES.map((s) => {
    const totals = d.byStage.filter((r) => r.stage === s);
    return { stage: s, count: totals.reduce((a, r) => a + Number(r.deals), 0), totals };
  });
  const openCount = stageRows.reduce((a, r) => a + r.count, 0);
  const overdue = d.overdue.length;
  const decided = d.won + d.lost;
  const winPct = d.winRate === null ? 0 : Math.round(d.winRate * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className={pageTitleCls}>Pipeline</h1>
          <p className={mutedCls}>As of {formatDate(today, locale)}</p>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Key numbers">
        <Tile label="Weighted pipeline" className="sm:col-span-2">
          {d.weighted.length === 0 ? <p className="text-ink-3">No open deals yet.</p> : (
            <ul className="flex flex-wrap gap-x-8 gap-y-2">
              {d.weighted.map((w) => (
                <li key={w.currency} className="tabular text-3xl font-semibold tracking-tight text-ink">
                  {formatMoney(w.weighted, w.currency, locale)}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-ink-3">Deal value × your confidence. Each currency is shown separately and never mixed.</p>
        </Tile>

        <Tile label="Open deals">
          <p className="tabular text-3xl font-semibold tracking-tight text-ink">{openCount}</p>
          <p className="mt-3 text-xs text-ink-3">Lead through negotiation</p>
        </Tile>

        <div className={`${cardCls} ${overdue ? "border-bad/40 bg-bad-soft" : ""}`}>
          <h2 className={sectionTitleCls}>Overdue follow-ups</h2>
          <div className="mt-3 flex items-center gap-2">
            {overdue > 0 && <Icon name="alert" className="h-6 w-6 text-bad" />}
            <p className={`tabular text-3xl font-semibold tracking-tight ${overdue ? "text-bad" : "text-ink"}`}>{overdue}</p>
          </div>
          <p className="mt-3 text-xs text-ink-3">{overdue ? "Needs attention today" : "All caught up"}</p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className={`${cardCls} lg:col-span-2`}>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className={sectionTitleCls}>Open deals by stage</h2>
            <p className="text-xs text-ink-3">Click a stage to see its deals</p>
          </div>
          <StageChart rows={stageRows} locale={locale} />
        </div>

        <div className={`${cardCls} space-y-5`}>
          <h2 className={sectionTitleCls}>Results</h2>
          <div>
            <div className="flex items-baseline justify-between">
              <p className="text-sm text-ink-2">Win rate</p>
              <p className="tabular text-2xl font-semibold text-ink">{formatPercent(d.winRate, locale)}</p>
            </div>
            <svg viewBox="0 0 100 8" preserveAspectRatio="none" className="mt-2 h-2 w-full" role="img"
              aria-label={decided ? `${d.won} won of ${decided} decided deals` : "No decided deals yet"}>
              <rect width="100" height="8" rx="4" className="fill-line" />
              {winPct > 0 && <rect width={winPct} height="8" rx="4" className="fill-ok" />}
            </svg>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-ok-soft p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ok"><Icon name="check" className="h-4 w-4" /> Won</p>
              <p className="tabular mt-1 text-xl font-semibold text-ink">{d.won}</p>
            </div>
            <div className="rounded-lg bg-surface-2 p-3 ring-1 ring-inset ring-line">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink-2"><Icon name="x" className="h-4 w-4" /> Lost</p>
              <p className="tabular mt-1 text-xl font-semibold text-ink">{d.lost}</p>
            </div>
          </div>
          <div>
            <p className="text-sm text-ink-2">Average won deal</p>
            {d.avgWon.length === 0 ? <p className="mt-1 text-sm text-ink-3">None yet</p> : (
              <ul className="mt-1 space-y-0.5">
                {d.avgWon.map((a) => (
                  <li key={a.currency} className="tabular text-lg font-semibold text-ink">{formatMoney(a.average, a.currency, locale)}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {overdue > 0 && (
        <section className="space-y-2">
          <h2 className={sectionTitleCls}>Overdue follow-ups</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">
            {d.overdue.slice(0, 15).map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warn-soft text-warn">
                    <Icon name="clock" className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <Link href={`/deals/${f.deal_id}`} className="font-medium text-ink hover:text-link hover:underline">{f.deal_title}</Link>
                    <p className="text-sm text-ink-3">
                      Was due {formatDate(f.due_date, locale)} · {f.owner_name}{f.note ? ` · ${f.note}` : ""}
                    </p>
                  </div>
                </div>
                <form action={completeFollowUpAction}>
                  <input type="hidden" name="follow_up_id" value={f.id} />
                  <input type="hidden" name="from" value="dashboard" />
                  <button className={btnGhostCls}><Icon name="check" className="h-4 w-4" /> Mark done</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {user.role !== "rep" && d.overdueByOwner.length > 0 && (
        <section className="space-y-2">
          <h2 className={sectionTitleCls}>Overdue by person</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">
            {d.overdueByOwner.map((o) => (
              <li key={o.owner_name} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-3"><Avatar name={o.owner_name} className="h-8 w-8 text-xs" />{o.owner_name}</span>
                <span className="tabular rounded-full bg-bad-soft px-2.5 py-0.5 text-sm font-semibold text-bad">{o.overdue}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
