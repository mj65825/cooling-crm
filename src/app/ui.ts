// Shared Tailwind class strings so every screen looks the same. Colors come from the
// tokens in globals.css (light and dark are handled there).
export const inputCls =
  "w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-base text-ink shadow-sm placeholder:text-ink-3 transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
export const labelCls = "block text-sm font-medium text-ink";
export const btnCls =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60";
export const btnGhostCls =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-2";
export const btnDangerCls =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#b42318] px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#912018]";
export const cardCls = "rounded-xl border border-line bg-surface p-5 shadow-card";
export const mutedCls = "text-sm text-ink-3";
export const errorCls = "rounded-lg border border-bad/30 bg-bad-soft p-3 text-sm text-bad";
export const noticeCls = "rounded-lg border border-ok/30 bg-ok-soft p-3 text-sm text-ok";
export const warnCls = "rounded-lg border border-warn/30 bg-warn-soft p-3 text-sm text-warn";
export const pageTitleCls = "text-2xl font-semibold tracking-tight text-ink";
export const sectionTitleCls = "text-xs font-semibold uppercase tracking-wider text-ink-3";
export const listCls = "divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card";
export const rowLinkCls = "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-surface-2";
export const badgeCls =
  "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink-2";
export const detailsCardCls = "rounded-xl border border-line bg-surface shadow-card [&>summary]:cursor-pointer [&>summary]:px-5 [&>summary]:py-3 [&>summary]:text-sm [&>summary]:font-medium [&>summary]:text-ink [&[open]>summary]:border-b [&[open]>summary]:border-line";
