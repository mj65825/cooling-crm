import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "./db.ts";
import * as auth from "./auth.ts";
import type { User } from "./crm.ts";
import { generateKey } from "./secrets.ts";

process.env.CRM_SECRET_KEY = generateKey(); // 2FA secrets are always stored encrypted

const T0 = new Date("2026-12-10T09:00:00Z");
const later = (d: Date, mins: number) => new Date(d.getTime() + mins * 60_000);
const PW = "correct horse battery staple";

let db: DatabaseSync;
let admin: User;

const codeAt = (secret: string, now: Date) =>
  auth.totpCode(secret, Math.floor(now.getTime() / 30_000));

// Run the whole invite flow and return what a test needs to log in.
function onboard(email: string, role: "admin" | "manager" | "rep" = "rep") {
  const { id, inviteToken, invitePin } = auth.createUser(db, admin, T0, { email, full_name: email, role });
  const setup = auth.acceptInvite(db, inviteToken, PW, T0, invitePin);
  auth.confirmTotpSetup(db, inviteToken, codeAt(setup.secret, T0), T0);
  return { id, secret: setup.secret, inviteToken, invitePin };
}

beforeEach(() => {
  db = openDb(":memory:");
  const r = db
    .prepare("insert into users (email, full_name, role) values ('root@x.test','Root','admin')")
    .run();
  admin = { id: Number(r.lastInsertRowid), role: "admin", team_id: null };
});

describe("passwords", () => {
  test("hash verifies, is salted, and is not the plain text", () => {
    const h1 = auth.hashPassword(PW), h2 = auth.hashPassword(PW);
    assert.notEqual(h1, h2);
    assert.ok(!h1.includes(PW));
    assert.ok(auth.verifyPassword(PW, h1));
    assert.ok(!auth.verifyPassword("wrong password here", h1));
  });
  test("rejects short and repetitive passwords", () => {
    assert.throws(() => auth.checkPasswordStrength("short1"), auth.AuthError);
    assert.throws(() => auth.checkPasswordStrength("aaaaaaaaaaaaaaaa"), auth.AuthError);
  });
});

describe("two-factor codes", () => {
  test("matches the RFC 6238 reference value", () => {
    // RFC 6238 test secret "12345678901234567890", time 59s => step 1 => ...287082
    assert.equal(auth.totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1), "287082");
  });
  test("accepts the current code, rejects wrong and malformed ones", () => {
    const s = auth.newTotpSecret();
    assert.notEqual(auth.matchTotp(s, codeAt(s, T0), T0), null);
    assert.equal(auth.matchTotp(s, "000000", T0), auth.matchTotp(s, "000000", T0)); // stable
    assert.equal(auth.matchTotp(s, "abc", T0), null);
    assert.equal(auth.matchTotp(s, codeAt(s, later(T0, 10)), T0), null); // 10 min old/new
  });
});

describe("invite and login flow", () => {
  test("a new user can onboard, log in, and use a session", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 1);
    const res = auth.login(db, { email: "REP@x.test", password: PW, code: codeAt(u.secret, t) }, t);
    assert.equal(res.user.role, "rep");
    assert.equal(auth.userFromSession(db, res.token, t)?.id, u.id);
    auth.logout(db, res.token);
    assert.equal(auth.userFromSession(db, res.token, t), null);
  });

  test("only an admin can create users", () => {
    const u = onboard("rep@x.test");
    const rep: User = { id: u.id, role: "rep", team_id: null };
    assert.throws(
      () => auth.createUser(db, rep, T0, { email: "n@x.test", full_name: "N", role: "rep" }),
      auth.AuthError,
    );
  });

  test("cannot log in before finishing 2FA setup", () => {
    const { inviteToken, invitePin } = auth.createUser(db, admin, T0, { email: "n@x.test", full_name: "N", role: "rep" });
    const setup = auth.acceptInvite(db, inviteToken, PW, T0, invitePin);
    assert.throws(
      () => auth.login(db, { email: "n@x.test", password: PW, code: codeAt(setup.secret, T0) }, T0),
      auth.AuthError,
    );
  });

  test("invites expire after 72 hours", () => {
    const { inviteToken, invitePin } = auth.createUser(db, admin, T0, { email: "n@x.test", full_name: "N", role: "rep" });
    assert.throws(() => auth.acceptInvite(db, inviteToken, PW, later(T0, 73 * 60), invitePin), auth.AuthError);
  });

  test("tokens are never stored in plain text", () => {
    const { inviteToken, invitePin } = auth.createUser(db, admin, T0, { email: "n@x.test", full_name: "N", role: "rep" });
    const stored = JSON.stringify(db.prepare("select * from invites").all());
    assert.ok(!stored.includes(inviteToken));
    assert.ok(!stored.includes(invitePin));
  });

  test("an invite cannot be used again after 2FA is confirmed", () => {
    const u = onboard("rep@x.test");
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, "another long password", T0, u.invitePin), auth.AuthError);
  });
});

describe("login protections", () => {
  test("wrong password, wrong code and unknown email all give the same message", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 1);
    const msgs = [
      () => auth.login(db, { email: "rep@x.test", password: "nope nope nope nope", code: codeAt(u.secret, t) }, t),
      () => auth.login(db, { email: "rep@x.test", password: PW, code: "000000" }, t),
      () => auth.login(db, { email: "ghost@x.test", password: PW, code: "123456" }, t),
    ].map((f) => { try { f(); return "ok"; } catch (e) { return (e as Error).message; } });
    assert.equal(new Set(msgs).size, 1);
    assert.notEqual(msgs[0], "ok");
  });

  test("locks after 5 failures, even for the right credentials, then unlocks", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 1);
    for (let i = 0; i < 5; i++)
      assert.throws(() => auth.login(db, { email: "rep@x.test", password: "bad bad bad bad bad", code: "000000" }, t));
    assert.throws(
      () => auth.login(db, { email: "rep@x.test", password: PW, code: codeAt(u.secret, t) }, t),
      /locked/,
    );
    const t2 = later(t, 16);
    assert.ok(auth.login(db, { email: "rep@x.test", password: PW, code: codeAt(u.secret, t2) }, t2).token);
  });

  test("a 2FA code cannot be used twice", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 5);
    const code = codeAt(u.secret, t);
    auth.login(db, { email: "rep@x.test", password: PW, code }, t);
    assert.throws(() => auth.login(db, { email: "rep@x.test", password: PW, code }, t), auth.AuthError);
  });

  test("sessions expire after 8 hours", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 1);
    const { token } = auth.login(db, { email: "rep@x.test", password: PW, code: codeAt(u.secret, t) }, t);
    assert.ok(auth.userFromSession(db, token, later(t, 7 * 60)));
    assert.equal(auth.userFromSession(db, token, later(t, 9 * 60)), null);
  });
});

describe("admin controls", () => {
  test("deactivating a user kills their session and blocks login", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 1);
    const { token } = auth.login(db, { email: "rep@x.test", password: PW, code: codeAt(u.secret, t) }, t);
    auth.deactivateUser(db, admin, u.id);
    assert.equal(auth.userFromSession(db, token, t), null);
    const t2 = later(t, 2);
    assert.throws(() => auth.login(db, { email: "rep@x.test", password: PW, code: codeAt(u.secret, t2) }, t2));
  });

  test("resetting access logs the user out and needs a fresh invite", () => {
    const u = onboard("rep@x.test");
    const t = later(T0, 1);
    const { token } = auth.login(db, { email: "rep@x.test", password: PW, code: codeAt(u.secret, t) }, t);
    const newInvite = auth.resetAccess(db, admin, t, u.id);
    assert.equal(auth.userFromSession(db, token, t), null);
    assert.throws(() => auth.login(db, { email: "rep@x.test", password: PW, code: "000000" }, t));
    assert.ok(auth.acceptInvite(db, newInvite.token, "a brand new secret sentence", t, newInvite.pin).secret);
  });

  test("an admin cannot deactivate themselves", () => {
    assert.throws(() => auth.deactivateUser(db, admin, admin.id), auth.AuthError);
  });
});
