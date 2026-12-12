import { STAGE_LABEL } from "@/lib/labels";

// Small visual building blocks shared by every screen. No hooks, no inline styles
// (the security policy forbids style attributes), so they work in server components.

const PATHS: Record<string, string> = {
  chevron: "M8.25 4.5l7.5 7.5-7.5 7.5",
  check: "M4.5 12.75l6 6 9-13.5",
  x: "M6 18L18 6M6 6l12 12",
  alert: "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z",
  clock: "M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z",
  phone: "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z",
  users: "M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z",
  mail: "M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75",
  note: "M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10",
  building: "M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z",
  plus: "M12 4.5v15m7.5-7.5h-15",
  shield: "M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round"
      strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// A droplet: cooling liquid.
export function BrandMark({ className = "h-8 w-8", inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" className={inverted ? "fill-white" : "fill-brand"} />
      <path d="M16 6.5c3.6 4.3 6.4 7.6 6.4 11a6.4 6.4 0 11-12.8 0c0-3.4 2.8-6.7 6.4-11z" className={inverted ? "fill-brand" : ""} fill={inverted ? undefined : "#ffffff"} />
      <path d="M13 18.6a3.2 3.2 0 003 3.2" fill="none" stroke={inverted ? "#ffffff" : "#1b64be"} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function Avatar({ name, className = "h-9 w-9 text-sm" }: { name: string; className?: string }) {
  return (
    <span aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-link ${className}`}>
      {initials(name)}
    </span>
  );
}

// The five open stages share one blue family (light to dark). Won and Lost are outcomes,
// so they get their own colors and are always named in text, never color alone.
export const STAGE_FILL: Record<string, string> = {
  lead: "fill-stage-1", qualified: "fill-stage-2", sample_trial: "fill-stage-3", quote: "fill-stage-4", negotiation: "fill-stage-5",
  won: "fill-ok", lost: "fill-ink-3",
};
const STAGE_DOT: Record<string, string> = {
  lead: "bg-stage-1", qualified: "bg-stage-2", sample_trial: "bg-stage-3", quote: "bg-stage-4", negotiation: "bg-stage-5",
  won: "bg-ok", lost: "bg-ink-3",
};

export function StagePill({ stage }: { stage: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink-2">
      <span className={`h-2 w-2 rounded-full ${STAGE_DOT[stage] ?? "bg-ink-3"}`} aria-hidden="true" />
      {STAGE_LABEL[stage] ?? stage}
    </span>
  );
}

// A thin bar, 0 to 100, with a number beside it. Drawn as SVG shapes (no inline styles).
export function Meter({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className="inline-flex items-center gap-2" title={label}>
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-1.5 w-14" role="img" aria-label={label}>
        <rect width="100" height="6" rx="3" className="fill-line" />
        {v > 0 && <rect width={v} height="6" rx="3" className="fill-brand" />}
      </svg>
      <span className="tabular text-xs text-ink-2">{v}%</span>
    </span>
  );
}
