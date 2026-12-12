import { test } from "node:test";
import assert from "node:assert/strict";
import { qrRows } from "./qr.ts";
import { newTotpSecret, otpauthUrl } from "./auth.ts";

const FINDER = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];

test("makes a square grid of 0s and 1s with the three corner squares every scanner looks for", () => {
  const rows = qrRows(otpauthUrl("a@example.test", newTotpSecret()));
  const n = rows.length;
  assert.ok(n >= 21 && (n - 21) % 4 === 0, "valid QR size");
  assert.ok(rows.every((r) => r.length === n && /^[01]+$/.test(r)));
  const patch = (r0: number, c0: number) => rows.slice(r0, r0 + 7).map((r) => r.slice(c0, c0 + 7));
  assert.deepEqual(patch(0, 0), FINDER);          // top-left
  assert.deepEqual(patch(0, n - 7), FINDER);      // top-right
  assert.deepEqual(patch(n - 7, 0), FINDER);      // bottom-left
});

test("same text gives the same code, different text gives a different one", () => {
  assert.deepEqual(qrRows("hello world"), qrRows("hello world"));
  assert.notDeepEqual(qrRows("hello world"), qrRows("hello there"));
});

test("rejects empty or oversized text", () => {
  assert.throws(() => qrRows(""));
  assert.throws(() => qrRows("x".repeat(1001)));
});

test("the 2FA link has the shape authenticator apps expect", () => {
  const url = otpauthUrl("rep@example.test", "JBSWY3DPEHPK3PXP");
  assert.match(url, /^otpauth:\/\/totp\/Cooling%20CRM:rep%40example\.test\?secret=JBSWY3DPEHPK3PXP&issuer=Cooling%20CRM$/);
});
