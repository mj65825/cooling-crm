import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "./db.ts";
import * as auth from "./auth.ts";
import * as crm from "./crm.ts";
import * as users from "./users.ts";
import { generateKey } from "./secrets.ts";
import type { User } from "./crm.ts";

const T0 = new Date("2026-12-10T09:00:00Z");
const PW = "purple tractor sings loudly at noon";
const saved = process.env.CRM_SECRET_KEY;
const codeAt = (secret: string, now: Date) => auth.totpCode(secret, Math.floor(now.getTime() / 30_000));
const minutes = (m: number) => new Date(T0.getTime() + m * 60_000);

let db: DatabaseSync;
let admin: User, admin2: User;
let teamNorth: number;

beforeEach(() => {
  process.env.CRM_SECRET_KEY = generateKey();
  db = openDb(":memory:");
  const mk = (email: string, name: string) => {
    const r = db.prepare("insert into users (email, full_name, role) values (?,?,'admin')").run(email, name);
    return { id: Number(r.lastInsertRowid), role: "admin" as const, team_id: null };
  };
  admin = mk("a1@x.test", "Asha One");
  admin2 = mk("a2@x.test", "Asha Two");
  teamNorth = users.createTeam(db, admin, "North");
});
afterEach(() => { if (saved === undefined) delete process.env.CRM_SECRET_KEY; else process.env.CRM_SECRET_KEY = saved; });

// Fully onboard someone and return who they are.
function onboard(email: string, role: string = "rep", team?: number) {
  const inv = users.inviteStaff(db, admin, T0, { email, full_name: "Person " + email.split("@")[0], role, team_id: team, confirm_admin: users.ADMIN_PHRASE });
  const setup = auth.acceptInvite(db, inv.invite.token, PW, T0, inv.invite.pin);
  auth.confirmTotpSetup(db, inv.invite.token, codeAt(setup.secret, T0), T0);
  const user: User = { id: inv.id, role: inv.role, team_id: team ?? null };
  const login = (m = 5) => auth.login(db, { email, password: PW, code: codeAt(setup.secret, minutes(m)) }, minutes(m));
  return { id: inv.id, user, secret: setup.secret, login, email };
}

describe("only admins may manage people", () => {
  test("reps and managers cannot do any of it", () => {
    const rep = onboard("rep@x.test"), mgr = onboard("mgr@x.test", "manager", teamNorth);
    for (const u of [rep.user, mgr.user]) {
      assert.throws(() => users.inviteStaff(db, u, T0, { email: "n@x.test", full_name: "New Person" }), crm.AccessError);
      assert.throws(() => users.listUsers(db, u, T0), crm.AccessError);
      assert.throws(() => users.changeRole(db, u, admin.id, { role: "rep" }), crm.AccessError);
      assert.throws(() => users.resetUserAccess(db, u, T0, admin.id), crm.AccessError);
      assert.throws(() => users.deactivatePerson(db, u, admin.id), crm.AccessError);
      assert.throws(() => users.reactivatePerson(db, u, T0, admin.id), crm.AccessError);
      assert.throws(() => users.createTeam(db, u, "Sneaky"), crm.AccessError);
      assert.throws(() => users.markAccessReviewed(db, u, "2026-12-10"), crm.AccessError);
    }
    assert.equal(users.countActiveAdmins(db), 2); // nobody became an admin
  });
});

describe("inviting: the default is the lowest role", () => {
  test("with no role given, the person becomes a rep with no team", () => {
    const r = users.inviteStaff(db, admin, T0, { email: "New@X.test", full_name: "Nia New" });
    assert.equal(r.role, "rep");
    assert.equal(r.email, "new@x.test");
    assert.match(r.invite.pin, /^\d{8}$/);
    const row = db.prepare("select role, team_id, password_hash from users where id = ?").get(r.id) as any;
    assert.deepEqual([row.role, row.team_id, row.password_hash], ["rep", null, null]);
  });

  test("the invite really works end to end, and the audit log records who was invited as what", () => {
    const p = onboard("rep@x.test");
    assert.ok(p.login().token);
    const rows = db.prepare("select action from audit_log where table_name = 'users' and row_id = ?").all(p.id) as any[];
    assert.ok(rows.some((r) => r.action === "INVITE_AS_REP"));
  });

  test("a manager needs a team that exists", () => {
    assert.throws(() => users.inviteStaff(db, admin, T0, { email: "m@x.test", full_name: "Mia M", role: "manager" }), /must belong to a team/);
    assert.throws(() => users.inviteStaff(db, admin, T0, { email: "m@x.test", full_name: "Mia M", role: "manager", team_id: 999 }), /does not exist/);
    const ok = users.inviteStaff(db, admin, T0, { email: "m@x.test", full_name: "Mia M", role: "manager", team_id: teamNorth });
    assert.equal((db.prepare("select team_id from users where id = ?").get(ok.id) as any).team_id, teamNorth);
  });

  test("an administrator needs the typed word ADMIN, exactly", () => {
    for (const phrase of [undefined, "", "admin", "Admin", "yes", "ADMIN "])
      assert.throws(() => users.inviteStaff(db, admin, T0, { email: "x@x.test", full_name: "Xan X", role: "admin", confirm_admin: phrase }), /type ADMIN/, String(phrase));
    const ok = users.inviteStaff(db, admin, T0, { email: "x@x.test", full_name: "Xan X", role: "admin", confirm_admin: "ADMIN" });
    assert.equal(ok.role, "admin");
    assert.equal(users.countActiveAdmins(db), 3);
  });

  test("unknown roles, bad names, bad and duplicate emails are refused with a clear message", () => {
    assert.throws(() => users.inviteStaff(db, admin, T0, { email: "x@x.test", full_name: "Xan X", role: "superuser" }), /Choose a role/);
    assert.throws(() => users.inviteStaff(db, admin, T0, { email: "x@x.test", full_name: "X" }), /full name/);
    assert.throws(() => users.inviteStaff(db, admin, T0, { email: "not-an-email", full_name: "Xan X" }), crm.ValidationError);
    users.inviteStaff(db, admin, T0, { email: "dup@x.test", full_name: "Dee Dup" });
    assert.throws(() => users.inviteStaff(db, admin, T0, { email: "DUP@x.test", full_name: "Dee Dup" }), /already has an account/);
  });

  test("an admin is stored without a team even if one is sent", () => {
    const r = users.inviteStaff(db, admin, T0, { email: "x@x.test", full_name: "Xan X", role: "admin", team_id: teamNorth, confirm_admin: "ADMIN" });
    assert.equal((db.prepare("select team_id from users where id = ?").get(r.id) as any).team_id, null);
  });
});

describe("changing roles", () => {
  test("nobody can change their own role", () => {
    assert.throws(() => users.changeRole(db, admin, admin.id, { role: "rep" }), /your own role/);
  });

  test("promoting to admin needs the typed word; manager needs a team; unchanged is refused", () => {
    const p = onboard("rep@x.test");
    assert.throws(() => users.changeRole(db, admin, p.id, { role: "admin" }), /type ADMIN/);
    assert.throws(() => users.changeRole(db, admin, p.id, { role: "manager" }), /must belong to a team/);
    assert.throws(() => users.changeRole(db, admin, p.id, { role: "rep" }), /Nothing to change/);
    users.changeRole(db, admin, p.id, { role: "manager", team_id: teamNorth });
    users.changeRole(db, admin, p.id, { role: "admin", confirm_admin: "ADMIN" });
    assert.equal((db.prepare("select role from users where id = ?").get(p.id) as any).role, "admin");
  });

  test("a demotion takes effect immediately: a manager loses sight of the team's deals", () => {
    const rep = onboard("rep@x.test", "rep", teamNorth), mgr = onboard("mgr@x.test", "manager", teamNorth);
    const co = crm.createCompany(db, rep.user, { name: "Acme" });
    crm.createDeal(db, rep.user, { company_id: co, title: "D", value: 1, currency: "USD", confidence: 10 });
    const before = mgr.login(5);
    assert.equal(crm.listDeals(db, before.user).length, 1);
    users.changeRole(db, admin, mgr.id, { role: "rep", team_id: teamNorth });
    const sessionUser = auth.userFromSession(db, before.token, minutes(6))!; // the SAME session, now a rep
    assert.equal(sessionUser.role, "rep");
    assert.equal(crm.listDeals(db, sessionUser).length, 0);
  });

  test("role changes are audited with the old and new role, and a deactivated person cannot be changed", () => {
    const p = onboard("rep@x.test");
    users.changeRole(db, admin, p.id, { role: "manager", team_id: teamNorth });
    assert.ok((db.prepare("select action from audit_log where action = 'ROLE_REP_TO_MANAGER'").get()));
    users.deactivatePerson(db, admin, p.id);
    assert.throws(() => users.changeRole(db, admin, p.id, { role: "rep" }), /Reactivate them first/);
  });
});

describe("reset, deactivate, reactivate", () => {
  test("you cannot reset or deactivate yourself, and an inactive person cannot be reset", () => {
    assert.throws(() => users.resetUserAccess(db, admin, T0, admin.id), /your own access/);
    assert.throws(() => users.deactivatePerson(db, admin, admin.id), /cannot deactivate yourself/);
    const p = onboard("rep@x.test");
    users.deactivatePerson(db, admin, p.id);
    assert.throws(() => users.resetUserAccess(db, admin, T0, p.id), /Reactivate/);
    assert.throws(() => users.deactivatePerson(db, admin, p.id), /already deactivated/);
  });

  test("reset ends their session and the old password stops working until they set up again", () => {
    const p = onboard("rep@x.test"), s = p.login(5);
    const inv = users.resetUserAccess(db, admin, minutes(10), p.id);
    assert.equal(auth.userFromSession(db, s.token, minutes(10)), null);
    assert.throws(() => p.login(11), auth.AuthError);
    assert.ok(auth.acceptInvite(db, inv.token, "a fresh sentence for the new password", minutes(10), inv.pin).secret);
  });

  test("a leaver comes back only with brand-new credentials", () => {
    const p = onboard("rep@x.test"), s = p.login(5);
    users.deactivatePerson(db, admin, p.id);
    assert.equal(auth.userFromSession(db, s.token, minutes(6)), null);
    assert.throws(() => p.login(7), auth.AuthError);
    assert.throws(() => users.reactivatePerson(db, admin, T0, admin2.id), /already active/);
    const inv = users.reactivatePerson(db, admin, minutes(8), p.id);
    assert.throws(() => p.login(9), auth.AuthError);                      // the OLD password and phone are gone
    const again = auth.acceptInvite(db, inv.token, "a different long passphrase here", minutes(8), inv.pin);
    auth.confirmTotpSetup(db, inv.token, codeAt(again.secret, minutes(8)), minutes(8));
    assert.ok(auth.login(db, { email: p.email, password: "a different long passphrase here", code: codeAt(again.secret, minutes(12)) }, minutes(12)).token);
  });
});

describe("the list shows who needs attention", () => {
  test("statuses: invite pending, needs a new invite, active, deactivated; and quiet accounts", () => {
    const pending = users.inviteStaff(db, admin, T0, { email: "pending@x.test", full_name: "Pen Ding" });
    const expired = users.inviteStaff(db, admin, T0, { email: "expired@x.test", full_name: "Exp Ired" });
    const active = onboard("active@x.test");
    const left = onboard("left@x.test");
    active.login(5);
    users.deactivatePerson(db, admin, left.id);
    const byEmail = (now: Date) => Object.fromEntries(users.listUsers(db, admin, now).map((u) => [u.email, u]));

    let l = byEmail(minutes(10));
    assert.equal(l["pending@x.test"].status, "invite_pending");
    assert.equal(l["active@x.test"].status, "active");
    assert.equal(l["active@x.test"].quiet, false);
    assert.equal(l["left@x.test"].status, "deactivated");
    assert.ok(l["active@x.test"].last_login_at);

    const later = new Date(T0.getTime() + 80 * 86_400_000);      // 80 days on: invites have expired, sign-ins are old
    l = byEmail(later);
    assert.equal(l["pending@x.test"].status, "needs_invite");
    assert.equal(l["expired@x.test"].status, "needs_invite");
    assert.equal(l["active@x.test"].quiet, true);
    void pending; void expired;
  });

  test("the list is sorted with active admins first and carries team names", () => {
    onboard("rep@x.test", "rep", teamNorth);
    const l = users.listUsers(db, admin, minutes(1));
    assert.equal(l[0].role, "admin");
    assert.equal(l.find((u) => u.email === "rep@x.test")!.team_name, "North");
  });
});

describe("teams and the access review", () => {
  test("teams need a sensible, unique name", () => {
    assert.throws(() => users.createTeam(db, admin, " "), crm.ValidationError);
    assert.throws(() => users.createTeam(db, admin, "north"), /already exists/);
    assert.ok(users.createTeam(db, admin, "South"));
  });

  test("access review: overdue until done, then fine for 90 days, then overdue again", () => {
    assert.deepEqual(users.accessReviewStatus(db, "2026-12-10"), { lastReviewed: null, daysAgo: null, overdue: true });
    users.markAccessReviewed(db, admin, "2026-12-10");
    assert.equal(users.accessReviewStatus(db, "2026-12-10").overdue, false);
    assert.equal(users.accessReviewStatus(db, "2027-03-10").overdue, false);  // 90 days
    assert.equal(users.accessReviewStatus(db, "2027-03-11").overdue, true);   // 91 days
    assert.ok(db.prepare("select 1 from audit_log where action = 'ACCESS_REVIEWED'").get());
  });
});
