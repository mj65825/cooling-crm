// Number and date display, per user locale (e.g. en-IN groups as 12,34,567; en-US as 1,234,567).

export function formatMoney(n: number, currency: string, locale = "en-IN"): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency", currency, maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency} ${Math.round(n)}`;
  }
}

export function formatNumber(n: number, locale = "en-IN"): string {
  try { return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n); }
  catch { return String(n); }
}

// A plain calendar date (YYYY-MM-DD) is shown as written: no time zone shifting.
export function formatDate(iso: string | null | undefined, locale = "en-IN"): string {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale, { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });
}

// SQLite stores timestamps as UTC "YYYY-MM-DD HH:MM:SS"; show them in the business time zone.
export function formatDateTime(sqliteUtc: string, locale = "en-IN", timeZone = "Asia/Kolkata"): string {
  const d = new Date(sqliteUtc.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return sqliteUtc;
  return d.toLocaleString(locale, { timeZone, dateStyle: "medium", timeStyle: "short" });
}

export const formatPercent = (ratio: number | null, locale = "en-IN") =>
  ratio === null ? "n/a" : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(ratio);
