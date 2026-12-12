import { test } from "node:test";
import assert from "node:assert/strict";
import { hostnameFromHostHeader, isSecureEnough } from "./transport.ts";

test("reads the typed address out of a Host header, with or without port", () => {
  assert.equal(hostnameFromHostHeader("localhost:3000"), "localhost");
  assert.equal(hostnameFromHostHeader("127.0.0.1:3100"), "127.0.0.1");
  assert.equal(hostnameFromHostHeader("[::1]:3000"), "[::1]");
  assert.equal(hostnameFromHostHeader("[::1]"), "[::1]");
  assert.equal(hostnameFromHostHeader("CRM.Example.test:443"), "crm.example.test");
  assert.equal(hostnameFromHostHeader("192.168.1.20:3000"), "192.168.1.20");
  assert.equal(hostnameFromHostHeader(null), "");
  assert.equal(isSecureEnough({ protocol: "http:", forwardedProto: null, production: true, hostname: hostnameFromHostHeader("") }), false);
});

const base = { protocol: "http:", forwardedProto: null as string | null, hostname: "example.test", production: true };

test("plain HTTP to a real address is blocked in production", () => {
  assert.equal(isSecureEnough(base), false);
  assert.equal(isSecureEnough({ ...base, hostname: "192.168.1.20" }), false);
  assert.equal(isSecureEnough({ ...base, hostname: "100.101.102.103" }), false);
});

test("HTTPS is allowed, directly or via a proxy header", () => {
  assert.equal(isSecureEnough({ ...base, protocol: "https:" }), true);
  assert.equal(isSecureEnough({ ...base, forwardedProto: "https" }), true);
  assert.equal(isSecureEnough({ ...base, forwardedProto: "HTTPS, http" }), true);
});

test("a proxy that says the user came in over http is not trusted as secure", () => {
  assert.equal(isSecureEnough({ ...base, protocol: "https:", forwardedProto: "http" }), false);
});

test("the computer running the CRM can use plain http://localhost", () => {
  for (const hostname of ["localhost", "127.0.0.1", "::1", "[::1]", "app.localhost", "LOCALHOST"])
    assert.equal(isSecureEnough({ ...base, hostname }), true, hostname);
  assert.equal(isSecureEnough({ ...base, hostname: "localhost.evil.test" }), false);
  assert.equal(isSecureEnough({ ...base, hostname: "127.0.0.1.evil.test" }), false);
});

test("development mode and the explicit opt-out allow anything", () => {
  assert.equal(isSecureEnough({ ...base, production: false }), true);
  assert.equal(isSecureEnough({ ...base, allowInsecure: true }), true);
});
