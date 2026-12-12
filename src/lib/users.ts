import type { DatabaseSync } from "node:sqlite";
import { AccessError, ValidationError, audit } from "./crm.ts";
import type { Role, User } from "./crm.ts";
import { AuthError, createUser, deactivateUser, resetAccess } from "./auth.ts";
import type { Invite } from "./auth.ts";

// ============================================================================
// MANAGING PEOPLE, WITH LEAST PRIVILEGE. Everything here is ADMIN ONLY and audited.
//
// Principles built in:
//  * The default role is REP, the lowest. Higher roles need a deliberate choice.
//  * Becoming an ADMIN needs the word ADMIN typed in (no accidental clicks).
//  * A manager must belong to a team (that is what their view is built from).
//  * Nobody can change their own role, reset their own access, or deactivate themselves,
//    so privileges cannot be quietly widened or an account locked by its own owner.
//  * A person who left comes back only with brand-new credentials (reactivate = full reset).
//  * An admin sees who never signed in, who has been quiet for months, and is prompted
//    every 90 days to review who has access.
// ============================================================================

export const ROLES: readonly Role[] = ["rep", "manager", "admin"];
export const ADMIN_PHRASE = "ADMIN";
export const REVIEW_EVERY_DAYS = 90;
export const QUIET_DAYS = 60;

export { ROLE_INFO } from "./labels.ts";

type Row = Record<string, any>;

function adminOnly(user: User) {
  if (user.role !== "admin") throw new AccessError("Only an admin can do this");
}

const iso = (d: Date) => d.toISOString();

function checkRole(role: unknown): Role {
  if (typeof role !== "string" || !ROLES.includes(role as Role)) throw new ValidationError("Choose a role");
  return role as Role;
}

function checkTeam(db: DatabaseSync, role: Role, teamId: unknown): number | null {
  if (role === "admin") return null; // admins see everything: a team means nothing
  const has = teamId !== null && teamId !== undefined && teamId !== "";
  if (!has) {
    if (role === "manager") throw new ValidationError("A manager must belong to a team");
    return null;
  }
  const id = Number(teamId);
  if (!Number.isInteger(id) || !db.prepare("select id from teams where id = ?").get(id))
    throw new ValidationError("That team does not exist");
  return id;
}

function checkAdminPhrase(role: Role, phrase: unknown) {
  if (role === "admin" && phrase !== ADMIN_PHRASE)
    throw new ValidationError(`To create or promote an administrator, type ${ADMIN_PHRASE} in the confirmation box`);
}

// Turn errors from the sign-in layer into messages safe to show.
function friendly<T>(fn: () => T): T {
  try { return fn(); }
  catch (e) {
    if (e instanceof AuthError) throw new ValidationError(e.message);
    if (e instanceof Error && /UNIQUE constraint failed: users\.email/.test(e.message))
      throw new ValidationError("That email already has an account. To give them a new invite, use Reset access on their row.");
    throw e;
  }
}

export const countActiveAdmins = (db: DatabaseSync) =>
  (db.prepare("select count(*) c from users where role = 'admin' and active = 1").get() as Row).c as number;

// ---------- Teams ----------
export function listTeams(db: DatabaseSync, admin: User) {
  adminOnly(admin);
  // Plain objects (not database row objects) so they can be handed to browser-side components.
  return (db.prepare("select id, name from teams order by name").all() as { id: number; name: string }[])
    .map((t) => ({ id: t.id, name: t.name }));
}

export function createTeam(db: DatabaseSync, admin: User, name: string): number {
  adminOnly(admin);
  const n = (name ?? "").trim();
  if (n.length < 2 || n.length > 80) throw new ValidationError("A team name must be 2 to 80 characters");
  if (db.prepare("select id from teams where lower(name) = lower(?)").get(n)) throw new ValidationError("A team with that name already exists");
  const r = db.prepare("insert into teams (name) values (?)").run(n);
  audit(db, admin, "teams", "INSERT", Number(r.lastInsertRowid));
  return Number(r.lastInsertRowid);
}

// ---------- The list ----------
export type PersonStatus = "active" | "invite_pending" | "needs_invite" | "deactivated";

export function listUsers(db: DatabaseSync, admin: User, now: Date) {
  adminOnly(admin);
  const rows = db.prepare(
    `select u.id, u.email, u.full_name, u.role, u.team_id, t.name as team_name, u.active,
            u.totp_enabled, u.last_login_at, u.created_at,
            (select expires_at from invites i where i.user_id = u.id) as invite_expires
     from users u left join teams t on t.id = u.team_id
     order by u.active desc, case u.role when 'admin' then 0 when 'manager' then 1 else 2 end, u.full_name`,
  ).all() as Row[];
  return rows.map((r) => {
    const status: PersonStatus = !r.active ? "deactivated"
      : r.totp_enabled ? "active"
      : r.invite_expires && r.invite_expires > iso(now) ? "invite_pending"
      : "needs_invite";
    const quiet = status === "active" && r.last_login_at
      ? (now.getTime() - new Date(r.last_login_at).getTime()) / 86_400_000 > QUIET_DAYS : false;
    return { ...r, status, quiet } as Row & { status: PersonStatus; quiet: boolean };
  });
}

// ---------- Inviting ----------
export type InviteInput = {
  email: string; full_name: string; role?: string; team_id?: number | string | null; confirm_admin?: string;
};

export function inviteStaff(
  db: DatabaseSync, admin: User, now: Date, input: InviteInput,
): { id: number; email: string; role: Role; invite: Invite } {
  adminOnly(admin);
  const role = checkRole(input.role ?? "rep"); // the default is the LOWEST role
  const name = (input.full_name ?? "").trim();
  if (name.length < 2 || name.length > 100) throw new ValidationError("Enter the person's full name");
  checkAdminPhrase(role, input.confirm_admin);
  const teamId = checkTeam(db, role, input.team_id);
  const created = friendly(() => createUser(db, admin, now, { email: input.email, full_name: name, role, team_id: teamId }));
  audit(db, admin, "users", `INVITE_AS_${role.toUpperCase()}`, created.id);
  const email = (db.prepare("select email from users where id = ?").get(created.id) as Row).email as string;
  return { id: created.id, email, role, invite: { token: created.inviteToken, pin: created.invitePin } };
}

// ---------- Changing a role ----------
export function changeRole(
  db: DatabaseSync, admin: User, userId: number,
  input: { role?: string; team_id?: number | string | null; confirm_admin?: string },
) {
  adminOnly(admin);
  if (userId === admin.id) throw new AccessError("You cannot change your own role. Ask another administrator.");
  const target = db.prepare("select * from users where id = ?").get(userId) as Row | undefined;
  if (!target) throw new AccessError("Person not found");
  if (!target.active) throw new ValidationError("This person is deactivated. Reactivate them first.");
  const role = checkRole(input.role);
  if (target.role !== "admin") checkAdminPhrase(role, input.confirm_admin); // only PROMOTING to admin needs the typed word
  const teamId = checkTeam(db, role, input.team_id);
  if (role === target.role && teamId === target.team_id) throw new ValidationError("Nothing to change");
  db.prepare("update users set role = ?, team_id = ? where id = ?").run(role, teamId, userId);
  audit(db, admin, "users", `ROLE_${String(target.role).toUpperCase()}_TO_${role.toUpperCase()}`, userId);
}

// ---------- Lost phone, leavers, comebacks ----------
export function resetUserAccess(db: DatabaseSync, admin: User, now: Date, userId: number): Invite {
  adminOnly(admin);
  if (userId === admin.id) throw new AccessError("You cannot reset your own access. Ask another administrator.");
  const target = db.prepare("select active from users where id = ?").get(userId) as Row | undefined;
  if (!target) throw new AccessError("Person not found");
  if (!target.active) throw new ValidationError("This person is deactivated. Use Reactivate instead.");
  return friendly(() => resetAccess(db, admin, now, userId));
}

export function deactivatePerson(db: DatabaseSync, admin: User, userId: number) {
  adminOnly(admin);
  const target = db.prepare("select active from users where id = ?").get(userId) as Row | undefined;
  if (!target) throw new AccessError("Person not found");
  if (!target.active) throw new ValidationError("This person is already deactivated");
  friendly(() => deactivateUser(db, admin, userId)); // refuses to deactivate yourself
}

// Coming back after leaving: the old password and phone are wiped, so new credentials are set.
export function reactivatePerson(db: DatabaseSync, admin: User, now: Date, userId: number): Invite {
  adminOnly(admin);
  const target = db.prepare("select active from users where id = ?").get(userId) as Row | undefined;
  if (!target) throw new AccessError("Person not found");
  if (target.active) throw new ValidationError("This person is already active");
  db.prepare("update users set active = 1 where id = ?").run(userId);
  audit(db, admin, "users", "REACTIVATE", userId);
  return friendly(() => resetAccess(db, admin, now, userId));
}

// ---------- The 90-day access review ----------
export function accessReviewStatus(db: DatabaseSync, today: string) {
  const r = db.prepare("select value from settings where key = 'access_reviewed_on'").get() as Row | undefined;
  if (!r) return { lastReviewed: null as string | null, daysAgo: null as number | null, overdue: true };
  const days = Math.floor((new Date(today + "T00:00:00Z").getTime() - new Date(r.value + "T00:00:00Z").getTime()) / 86_400_000);
  return { lastReviewed: r.value as string, daysAgo: days, overdue: days > REVIEW_EVERY_DAYS };
}

export function markAccessReviewed(db: DatabaseSync, admin: User, today: string) {
  adminOnly(admin);
  db.prepare("insert into settings (key, value) values ('access_reviewed_on', ?) on conflict(key) do update set value = excluded.value").run(today);
  audit(db, admin, "settings", "ACCESS_REVIEWED", null);
}
