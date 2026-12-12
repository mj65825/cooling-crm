import { getDb } from "@/lib/db";
import { getTimezone, getUserLocale, todayIn } from "@/lib/crm";
import { ROLE_INFO } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import { accessReviewStatus, countActiveAdmins, listTeams, listUsers, QUIET_DAYS, REVIEW_EVERY_DAYS } from "@/lib/users";
import { requireAdmin } from "@/lib/session";
import { changeRoleAction, createTeamAction, deactivateAction, reviewedAction } from "./actions";
import { InviteForm, NewInviteButton } from "./invite-form";
import { ErrorBanner, Field } from "../../parts";
import { Avatar } from "../../../components";
import { btnCls, btnGhostCls, cardCls, inputCls, labelCls, listCls, mutedCls } from "../../../ui";

const NOTICE: Record<string, string> = {
  role: "Role updated. It takes effect immediately.",
  deactivated: "Person deactivated. They were signed out and can no longer sign in.",
  team: "Team added.",
  reviewed: "Thank you. The access review is recorded.",
};

const STATUS: Record<string, { text: string; cls: string }> = {
  active: { text: "Active", cls: "bg-ok-soft text-ok" },
  invite_pending: { text: "Invite pending", cls: "bg-brand-soft text-link" },
  needs_invite: { text: "Needs a new invite", cls: "bg-warn-soft text-warn" },
  deactivated: { text: "Deactivated", cls: "bg-surface-2 text-ink-3" },
};

export default async function UsersPage(
  { searchParams }: { searchParams: Promise<{ error?: string; done?: string }> },
) {
  const { error, done } = await searchParams;
  const admin = await requireAdmin();
  const db = getDb();
  const now = new Date();
  const tz = getTimezone(db), locale = getUserLocale(db, admin.id);
  const people = listUsers(db, admin, now);
  const teams = listTeams(db, admin);
  const review = accessReviewStatus(db, todayIn(tz, now));
  const admins = countActiveAdmins(db);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">People and access</h1>
      <ErrorBanner message={error} />
      {done && NOTICE[done] && (
        <p role="status" className="rounded-md border border-ok/30 bg-ok-soft p-3 text-sm text-ok">{NOTICE[done]}</p>
      )}

      <div className={`${cardCls} space-y-2 text-sm`}>
        <p className="font-medium">Give everyone the least access they need.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Start people as <strong>Rep</strong>. Raise a role only when the job needs it.</li>
          <li>Keep <strong>Admin</strong> to two people. You have <strong>{admins}</strong> active admin{admins === 1 ? "" : "s"}
            {admins !== 2 ? (admins < 2 ? " (add a second in case one loses their phone)" : " (more than two is more risk than you need)") : ""}.</li>
          <li>Admins should do their everyday selling from a normal Rep account, and use the admin account only for administration.</li>
          <li>When someone leaves, deactivate them <strong>the same day</strong>.</li>
        </ul>
      </div>

      <form action={reviewedAction} className={`${cardCls} flex flex-wrap items-center justify-between gap-3 ${review.overdue ? "border-warn/50" : ""}`}>
        <p className="text-sm">
          {review.lastReviewed === null
            ? <>Nobody has reviewed who has access yet.</>
            : <>Access last reviewed <strong>{review.daysAgo === 0 ? "today" : `${review.daysAgo} days ago`}</strong>{review.overdue ? <strong className="text-warn"> (overdue)</strong> : ""}.</>}
          {" "}Every {REVIEW_EVERY_DAYS} days, read the list below and ask: does each person still need this access?
        </p>
        <button className={btnGhostCls}>I have reviewed the list</button>
      </form>

      <InviteForm teams={teams} />

      <section className="space-y-2">
        <h2 className="text-lg font-medium">People ({people.length})</h2>
        <ul className={listCls}>
          {people.map((p) => {
            const you = p.id === admin.id;
            const st = STATUS[p.status];
            return (
              <li key={p.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <Avatar name={p.full_name} className="h-10 w-10 text-sm" />
                    <div>
                      <p className="font-medium text-ink">{p.full_name}{you ? <span className={`${mutedCls} ml-2`}>(you)</span> : ""}</p>
                      <p className={mutedCls}>{p.email}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full border border-line-strong px-2 py-0.5">{ROLE_INFO[p.role as "rep"].label}{p.team_name ? ` · ${p.team_name}` : ""}</span>
                    <span className={`rounded-full px-2 py-0.5 ${st.cls}`}>{st.text}</span>
                  </div>
                </div>
                <p className={`${mutedCls} mt-1`}>
                  {p.last_login_at ? `Last signed in ${formatDateTime(p.last_login_at.replace("T", " ").slice(0, 19), locale, tz)}` : "Has never signed in"}
                  {p.status === "invite_pending" && p.invite_expires ? ` · invite expires ${formatDateTime(String(p.invite_expires).replace("T", " ").slice(0, 19), locale, tz)}` : ""}
                  {p.quiet ? ` · quiet for over ${QUIET_DAYS} days: still needed?` : ""}
                </p>

                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-medium">Manage</summary>
                  <div className="mt-3 space-y-5">
                    {you ? (
                      <p className="text-sm">This is you. To change your own role, reset your access, or deactivate you, ask another administrator.</p>
                    ) : p.status === "deactivated" ? (
                      <NewInviteButton userId={p.id} kind="reactivate" />
                    ) : (
                      <>
                        <form action={changeRoleAction} className="grid gap-3 sm:grid-cols-4">
                          <input type="hidden" name="user_id" value={p.id} />
                          <label className={labelCls}>Role
                            <select name="role" defaultValue={p.role} className={inputCls}>
                              {(["rep", "manager", "admin"] as const).map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
                            </select>
                          </label>
                          <label className={labelCls}>Team
                            <select name="team_id" defaultValue={p.team_id ?? ""} className={inputCls}>
                              <option value="">No team</option>
                              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                          </label>
                          <label className={labelCls}>To make an admin, type ADMIN
                            <input name="confirm_admin" autoComplete="off" className={inputCls} />
                          </label>
                          <div className="flex items-end"><button className={btnCls}>Change role</button></div>
                        </form>

                        <div className="border-t border-line pt-4"><NewInviteButton userId={p.id} kind="reset" /></div>

                        <form action={deactivateAction} className="space-y-2 border-t border-line pt-4">
                          <input type="hidden" name="user_id" value={p.id} />
                          <p className="text-sm">Deactivate when someone leaves. They are signed out at once and cannot sign in. Their records stay and can be reassigned.</p>
                          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required /> I understand</label>
                          <button className="inline-flex items-center justify-center rounded-lg bg-[#b42318] px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#912018]">Deactivate</button>
                        </form>
                      </>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={`${cardCls} space-y-3`}>
        <h2 className="font-medium">Teams</h2>
        <p className={mutedCls}>{teams.length === 0 ? "No teams yet. Add one before inviting a manager." : teams.map((t) => t.name).join(" · ")}</p>
        <form action={createTeamAction} className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1"><Field name="name" label="New team name" required max={80} /></div>
          <button className={btnCls}>Add team</button>
        </form>
      </section>
    </div>
  );
}
