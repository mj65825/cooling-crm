import { btnDangerCls, errorCls, inputCls, labelCls } from "../ui";
import {
  INCOTERMS, LEAD_SOURCES, STAGES, TRIAL_RESULTS,
} from "@/lib/crm";
import { SOURCE_LABEL, STAGE_LABEL, TRIAL_LABEL } from "@/lib/labels";

export function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className={errorCls}>{message}</p>;
}

type Opt = readonly [string, string];

export function Select({
  name, label, options, value, blank, required,
}: {
  name: string; label: string; options: readonly Opt[]; value?: string | null;
  blank?: string; required?: boolean;
}) {
  return (
    <label className={labelCls}>
      <span className="mb-1 block">{label}</span>
      <select name={name} defaultValue={value ?? ""} required={required} className={inputCls}>
        {blank !== undefined && <option value="">{blank}</option>}
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

export function Field({
  name, label, type = "text", defaultValue, required, max, step, min, hint,
}: {
  name: string; label: string; type?: string; defaultValue?: string | number | null;
  required?: boolean; max?: number; step?: string; min?: number; hint?: string;
}) {
  return (
    <label className={labelCls}>
      <span className="mb-1 block">{label}</span>
      <input
        name={name} type={type} defaultValue={defaultValue ?? ""} required={required}
        maxLength={max} step={step} min={min} className={inputCls}
      />
      {hint && <span className="mt-1 block text-xs font-normal text-ink-3">{hint}</span>}
    </label>
  );
}

export const sourceOptions: Opt[] = LEAD_SOURCES.map((s) => [s, SOURCE_LABEL[s]]);

// Admin-only delete control. Requires ticking a box; the server checks admin again.
export function DangerZone({
  action, idName, idValue, title, warning,
}: {
  action: (form: FormData) => Promise<void>; idName: string; idValue: number; title: string; warning: string;
}) {
  return (
    <details className="rounded-xl border border-bad/40 bg-surface p-4 shadow-card">
      <summary className="cursor-pointer text-sm font-medium text-bad">{title}</summary>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name={idName} value={idValue} />
        <p className="text-sm">{warning}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirm" value="yes" required />
          I understand this cannot be undone
        </label>
        <button className={btnDangerCls}>
          {title}
        </button>
      </form>
    </details>
  );
}

type DealRow = Record<string, any>;

// Used both to create a deal (company page) and to edit one (deal page).
export function DealFormFields({ deal }: { deal?: DealRow }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field name="title" label="Deal title" defaultValue={deal?.title} required max={300}
          hint="e.g. Immersion fluid for Hall 3 expansion" />
      </div>
      <Select name="stage" label="Stage" value={deal?.stage ?? "lead"}
        options={STAGES.map((s) => [s, STAGE_LABEL[s]] as const)} />
      <Field name="confidence" label="Confidence % (your estimate)" type="number" min={0}
        defaultValue={deal?.confidence ?? 10} required step="1" hint="0 to 100. You choose this." />
      <Field name="value" label="Deal value" defaultValue={deal?.value} required max={20} hint="Numbers only" />
      <Field name="currency" label="Currency (3 letters)" defaultValue={deal?.currency ?? "USD"} required max={3}
        hint="USD, INR, EUR, AED..." />
      <Field name="expected_close" label="Expected close date" type="date" defaultValue={deal?.expected_close} />
      <Select name="lead_source" label="Lead source" value={deal?.lead_source} blank="Not set" options={sourceOptions} />
      <Field name="product_line" label="Product line" defaultValue={deal?.product_line} max={100}
        hint="e.g. Dielectric immersion fluid, glycol coolant" />
      <Field name="volume_litres" label="Volume (litres)" defaultValue={deal?.volume_litres} max={20} />
      <Select name="incoterms" label="Shipping terms (Incoterm)" value={deal?.incoterms} blank="Not set"
        options={INCOTERMS.map((i) => [i, i] as const)} />
      <Field name="sample_shipped_on" label="Sample shipped on" type="date" defaultValue={deal?.sample_shipped_on} />
      <Select name="trial_result" label="Trial result" value={deal?.trial_result} blank="Not applicable"
        options={TRIAL_RESULTS.map((t) => [t, TRIAL_LABEL[t]] as const)} />
    </div>
  );
}
