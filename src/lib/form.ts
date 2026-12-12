import { ValidationError } from "./crm.ts";
import type { DealFields } from "./crm.ts";

// Reads values out of submitted forms. Anything odd becomes a ValidationError
// (safe to show to the user), never a crash or a silently wrong value.

export function str(f: FormData, key: string, max = 20000): string {
  const v = f.get(key);
  if (v === null) return "";
  if (typeof v !== "string") throw new ValidationError("Unexpected form value");
  if (v.length > max) throw new ValidationError("A field is too long");
  return v;
}

export function id(f: FormData, key: string): number {
  const v = Number(str(f, key, 20));
  if (!Number.isInteger(v) || v <= 0) throw new ValidationError("Invalid record");
  return v;
}

export function optId(f: FormData, key: string): number | null {
  return str(f, key, 20).trim() === "" ? null : id(f, key);
}

// "50,000" and "50000" both work. Blank means "not given".
export function optNum(f: FormData, key: string, label: string): number | null {
  const s = str(f, key, 40).replace(/,/g, "").trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new ValidationError(`${label} must be a number`);
  return n;
}

export function dealFields(f: FormData): DealFields {
  const value = optNum(f, "value", "Value");
  const confidence = optNum(f, "confidence", "Confidence");
  if (value === null) throw new ValidationError("Value is required");
  if (confidence === null) throw new ValidationError("Confidence is required");
  return {
    title: str(f, "title", 300),
    stage: str(f, "stage", 30) || null,
    value,
    currency: str(f, "currency", 5).trim().toUpperCase(),
    expected_close: str(f, "expected_close", 12) || null,
    confidence,
    lead_source: str(f, "lead_source", 30) || null,
    product_line: str(f, "product_line", 300) || null,
    volume_litres: optNum(f, "volume_litres", "Volume"),
    incoterms: str(f, "incoterms", 10) || null,
    sample_shipped_on: str(f, "sample_shipped_on", 12) || null,
    trial_result: str(f, "trial_result", 20) || null,
  };
}
