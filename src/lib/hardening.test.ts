import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "./db.ts";
import * as auth from "./auth.ts";
import * as secrets from "./secrets.ts";
import type { User } from "./crm.ts";

const T0 = new Date("2026-12-10T09:00:00Z");
const PW = "correct horse battery staple";
const KEY_A = secrets.generateKey();
const KEY_B = secrets.generateKey();
const savedKey = process.env.CRM_SECRET_KEY, savedFile = process.env.CRM_SECRET_KEY_FILE;

let db: DatabaseSync;
let admin: User;

const codeAt = (secret: string, now: Date) => auth.totpCode(secret, Math.floor(now.getTime() / 30_000));
const addUserPlain = (email: string) => auth.createUser(db, admin, T0, { email, full_name: email, role: "rep" });
const stored = (id: number) => (db.prepare("select totp_secret s from users where id = ?").get(id) as any).s as string;

beforeEach(() => {
  delete process.env.CRM_SECRET_KEY_FILE;
  process.env.CRM_SECRET_KEY = KEY_A;
  db = openDb(":memory:");
  const r = db.prepare("insert into users (email, full_name, role) values ('root@x.test','Root','admin')").run();
  admin = { id: Number(r.lastInsertRowid), role: "admin", team_id: null };
});
afterEach(() => {
  if (savedKey === undefined) delete process.env.CRM_SECRET_KEY; else process.env.CRM_SECRET_KEY = savedKey;
  if (savedFile === undefined) delete process.env.CRM_SECRET_KEY_FILE; else process.env.CRM_SECRET_KEY_FILE = savedFile;
});

describe("invite PIN: a stolen link is not enough", () => {
  test("the PIN is 8 digits, different every time, and never stored in plain text", () => {
    const a = addUserPlain("a@x.test"), b = addUserPlain("b@x.test");
    assert.match(a.invitePin, /^\d{8}$/);
    assert.notEqual(a.invitePin, b.invitePin);
    const rows = JSON.stringify(db.prepare("select * from invites").all());
    assert.ok(!rows.includes(a.invitePin) && !rows.includes(b.invitePin));
  });

  test("with the link but a wrong PIN, nothing is set and the account stays untouched", () => {
    const u = addUserPlain("a@x.test");
    const wrong = u.invitePin === "00000000" ? "11111111" : "00000000";
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, wrong), auth.AuthError);
    const row = db.prepare("select password_hash, totp_secret from users where id = ?").get(u.id) as any;
    assert.equal(row.password_hash, null);
    assert.equal(row.totp_secret, null);
  });

  test("the right PIN works, spaces are ignored, and a missing or malformed PIN is refused", () => {
    const u = addUserPlain("a@x.test");
    for (const bad of ["", "1234", "abcdefgh", "123456789"])
      assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, bad), auth.AuthError, bad);
    const spaced = u.invitePin.slice(0, 4) + " " + u.invitePin.slice(4);
    assert.ok(auth.acceptInvite(db, u.inviteToken, PW, T0, spaced).secret);
  });

  test("5 wrong guesses destroy the invite, even if the right PIN is tried afterwards", () => {
    const u = addUserPlain("a@x.test");
    const wrong = u.invitePin === "00000000" ? "11111111" : "00000000";
    for (let i = 0; i < 4; i++)
      assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, wrong), /not valid/);
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, wrong), /cancelled/);
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, u.invitePin), /not valid/);
    assert.equal((db.prepare("select count(*) c from invites").get() as any).c, 0);
  });

  test("a weak password with the right PIN is not counted as a wrong guess", () => {
    const u = addUserPlain("a@x.test");
    for (let i = 0; i < 6; i++) assert.throws(() => auth.acceptInvite(db, u.inviteToken, "short", T0, u.invitePin), /at least/);
    assert.ok(auth.acceptInvite(db, u.inviteToken, PW, T0, u.invitePin).secret);
  });

  test("an admin reset makes a new link AND a new PIN; the old ones stop working", () => {
    const u = addUserPlain("a@x.test");
    const fresh = auth.resetAccess(db, admin, T0, u.id);
    assert.notEqual(fresh.pin, u.invitePin);
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, u.invitePin), /not valid/);
    assert.ok(auth.acceptInvite(db, fresh.token, PW, T0, fresh.pin).secret);
  });

  test("an invite from before PINs existed cannot be used", () => {
    const u = addUserPlain("a@x.test");
    db.exec("update invites set pin_hash = null");
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, u.invitePin), /no PIN/);
  });
});

describe("2FA secrets are encrypted in the database", () => {
  function onboard(email: string) {
    const u = addUserPlain(email);
    const s = auth.acceptInvite(db, u.inviteToken, PW, T0, u.invitePin);
    auth.confirmTotpSetup(db, u.inviteToken, codeAt(s.secret, T0), T0);
    return { id: u.id, email, secret: s.secret };
  }
  const login = (u: { email: string; secret: string }, minutes = 5) => {
    const t = new Date(T0.getTime() + minutes * 60_000);
    return auth.login(db, { email: u.email, password: PW, code: codeAt(u.secret, t) }, t);
  };

  test("what is stored is ciphertext, not the secret, and login still works", () => {
    const u = onboard("a@x.test");
    assert.ok(secrets.isSealed(stored(u.id)));
    assert.ok(!stored(u.id).includes(u.secret));
    assert.ok(login(u).token);
  });

  test("a copied database file alone is useless: the wrong key cannot read it", () => {
    const u = onboard("a@x.test");
    process.env.CRM_SECRET_KEY = KEY_B;
    assert.throws(() => login(u), secrets.SecretsError);
  });

  test("moving one user's encrypted secret onto another user does not work", () => {
    const a = onboard("a@x.test"), b = onboard("b@x.test");
    db.prepare("update users set totp_secret = ? where id = ?").run(stored(a.id), b.id);
    assert.throws(() => login(b), secrets.SecretsError);
  });

  test("a secret saved in plain text (before encryption existed) still works and is upgraded at login", () => {
    const u = onboard("a@x.test");
    db.prepare("update users set totp_secret = ? where id = ?").run(u.secret, u.id); // simulate legacy
    assert.equal(stored(u.id), u.secret);
    login(u);
    assert.ok(secrets.isSealed(stored(u.id)));
    assert.ok(!stored(u.id).includes(u.secret));
  });

  test("encryptAllSecrets upgrades every plain-text secret once and is then a no-op", () => {
    const a = onboard("a@x.test"), b = onboard("b@x.test");
    db.prepare("update users set totp_secret = ? where id = ?").run(a.secret, a.id);
    db.prepare("update users set totp_secret = ? where id = ?").run(b.secret, b.id);
    assert.equal(auth.encryptAllSecrets(db), 2);
    assert.equal(auth.encryptAllSecrets(db), 0);
    assert.ok(login(a, 5).token && login(b, 5).token);
  });

  test("with no key configured, new secrets are refused instead of being stored in plain text", () => {
    delete process.env.CRM_SECRET_KEY;
    const u = addUserPlain("a@x.test");
    assert.throws(() => auth.acceptInvite(db, u.inviteToken, PW, T0, u.invitePin), secrets.SecretsError);
    assert.equal((db.prepare("select totp_secret s from users where id = ?").get(u.id) as any).s, null);
  });
});

describe("the secrets module itself", () => {
  const key = secrets.parseKey(KEY_A);
  test("round trip, fresh randomness each time, tamper and wrong-key detection", () => {
    const a = secrets.sealSecret("JBSWY3DPEHPK3PXP", 7, key), b = secrets.sealSecret("JBSWY3DPEHPK3PXP", 7, key);
    assert.notEqual(a, b);
    assert.equal(secrets.openSecret(a, 7, key), "JBSWY3DPEHPK3PXP");
    assert.throws(() => secrets.openSecret(a, 8, key), secrets.SecretsError);               // other user
    assert.throws(() => secrets.openSecret(a, 7, secrets.parseKey(KEY_B)), secrets.SecretsError); // other key
    const raw = Buffer.from(a.slice(5), "base64"); raw[20] ^= 1;
    assert.throws(() => secrets.openSecret("enc1:" + raw.toString("base64"), 7, key), secrets.SecretsError);
    assert.throws(() => secrets.openSecret("enc1:AAAA", 7, key), secrets.SecretsError);
  });

  test("keys must be 32 bytes; hex and base64 are both accepted", () => {
    assert.throws(() => secrets.parseKey("too short"), secrets.SecretsError);
    assert.equal(secrets.parseKey("ab".repeat(32)).length, 32);
    assert.equal(secrets.parseKey(KEY_A).length, 32);
  });

  test("an encrypted value cannot be opened with no key, and sealing needs one", () => {
    const sealed = secrets.sealSecret("X", 1, key);
    assert.throws(() => secrets.openSecret(sealed, 1, null), secrets.SecretsError);
    assert.throws(() => secrets.sealSecret("X", 1, null), secrets.SecretsError);
  });
});
