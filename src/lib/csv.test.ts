import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, toCsv } from "./csv.ts";

test("neutralises spreadsheet formulas in text", () => {
  for (const evil of ['=HYPERLINK("http://evil","x")', "+1+1", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd"]) {
    assert.ok(csvCell(evil).replace(/^"/, "").startsWith("'"), evil);
  }
});

test("leaves normal text and real numbers unchanged", () => {
  assert.equal(csvCell("Acme Cooling"), "Acme Cooling");
  assert.equal(csvCell(-5), "-5");
  assert.equal(csvCell(1234.5), "1234.5");
  assert.equal(csvCell(null), "");
});

test("quotes commas, quotes and newlines", () => {
  assert.equal(csvCell('Acme, "Inc"'), '"Acme, ""Inc"""');
  assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
});

test("builds a whole file with a header row", () => {
  const out = toCsv([{ name: "A", note: "=1+1" }], ["name", "note"]);
  assert.equal(out, "name,note\r\nA,'=1+1\r\n");
});
