// Safe CSV export.
// 1) Quotes and escapes fields correctly.
// 2) Neutralises "formula injection": spreadsheet apps run cells that start with
//    = + - @ (or tab / carriage return) as formulas. A hostile customer name such as
//    =HYPERLINK("http://evil","click") must be exported as harmless text.

const DANGEROUS_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  // Real numbers are safe (a negative number is fine); only text can carry a formula.
  let s = typeof value === "number" ? String(value) : String(value);
  if (typeof value !== "number" && DANGEROUS_START.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const lines = [columns.map(csvCell).join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c])).join(","));
  return lines.join("\r\n") + "\r\n";
}
