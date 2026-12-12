import { test } from "node:test";
import assert from "node:assert/strict";
import { createLimiter } from "./ratelimit.ts";

test("blocks after the limit and recovers after the window", () => {
  const l = createLimiter(3, 1000);
  assert.ok(l.allow("a", 0) && l.allow("a", 1) && l.allow("a", 2));
  assert.equal(l.allow("a", 3), false);
  assert.ok(l.allow("b", 3)); // other keys unaffected
  assert.ok(l.allow("a", 1001)); // old hits expired
});
