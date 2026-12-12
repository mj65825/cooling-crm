"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { AccessError, ValidationError, getTimezone, todayIn } from "@/lib/crm";
import * as users from "@/lib/users";
import { id, str } from "@/lib/form";
import { requireAdmin } from "@/lib/session";

// Every action here re-checks that the signed-in person is an admin, and users.ts checks again.

export type InviteState = {
  error?: string;
  invited?: { email: string; role: string; link: string; pin: string; what: "invite" | "reset" | "reactivate" };
};

// The CRM's real address for the link. Set CRM_BASE_URL on a real deployment.
async function baseUrl(): Promise<string> {
  const env = process.env.CRM_BASE_URL?.replace(/\/+$/, "");
  if (env) return env;
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim()
    || (/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

async function result(
  what: "invite" | "reset" | "reactivate", email: string, role: string, token: string, pin: string,
): Promise<InviteState> {
  return { invited: { email, role, link: `${await baseUrl()}/invite/${token}`, pin, what } };
}

function expected(e: unknown): InviteState {
  if (e instanceof AccessError || e instanceof ValidationError) return { error: e.message };
  throw e;
}

export async function inviteAction(_p: InviteState, form: FormData): Promise<InviteState> {
  const admin = await requireAdmin();
  try {
    const r = users.inviteStaff(getDb(), admin, new Date(), {
      email: str(form, "email", 254),
      full_name: str(form, "full_name", 100),
      role: str(form, "role", 20) || "rep",
      team_id: str(form, "team_id", 10) || null,
      confirm_admin: str(form, "confirm_admin", 20),
    });
    return await result("invite", r.email, r.role, r.invite.token, r.invite.pin);
  } catch (e) { return expected(e); }
}

function personEmail(userId: number): { email: string; role: string } {
  return getDb().prepare("select email, role from users where id = ?").get(userId) as { email: string; role: string };
}

export async function resetAccessAction(_p: InviteState, form: FormData): Promise<InviteState> {
  const admin = await requireAdmin();
  try {
    const userId = id(form, "user_id");
    const inv = users.resetUserAccess(getDb(), admin, new Date(), userId);
    const p = personEmail(userId);
    return await result("reset", p.email, p.role, inv.token, inv.pin);
  } catch (e) { return expected(e); }
}

export async function reactivateAction(_p: InviteState, form: FormData): Promise<InviteState> {
  const admin = await requireAdmin();
  try {
    const userId = id(form, "user_id");
    const inv = users.reactivatePerson(getDb(), admin, new Date(), userId);
    const p = personEmail(userId);
    return await result("reactivate", p.email, p.role, inv.token, inv.pin);
  } catch (e) { return expected(e); }
}

// ----- Actions that finish with a page reload and a short notice -----
const DONE = new Set(["role", "deactivated", "team", "reviewed"]);

async function go(done: string, fn: (admin: Awaited<ReturnType<typeof requireAdmin>>, db: ReturnType<typeof getDb>) => void): Promise<never> {
  const admin = await requireAdmin();
  try {
    fn(admin, getDb());
  } catch (e) {
    if (e instanceof AccessError || e instanceof ValidationError) redirect(`/admin/users?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/admin/users?done=${DONE.has(done) ? done : "role"}`);
}

function confirmed(form: FormData) {
  if (str(form, "confirm", 5) !== "yes") throw new ValidationError("Tick the box to confirm");
}

export async function changeRoleAction(form: FormData) {
  const userId = id(form, "user_id");
  await go("role", (admin, db) => {
    users.changeRole(db, admin, userId, {
      role: str(form, "role", 20), team_id: str(form, "team_id", 10) || null, confirm_admin: str(form, "confirm_admin", 20),
    });
  });
}

export async function deactivateAction(form: FormData) {
  const userId = id(form, "user_id");
  await go("deactivated", (admin, db) => { confirmed(form); users.deactivatePerson(db, admin, userId); });
}

export async function createTeamAction(form: FormData) {
  await go("team", (admin, db) => { users.createTeam(db, admin, str(form, "name", 80)); });
}

export async function reviewedAction() {
  await go("reviewed", (admin, db) => { users.markAccessReviewed(db, admin, todayIn(getTimezone(db))); });
}
