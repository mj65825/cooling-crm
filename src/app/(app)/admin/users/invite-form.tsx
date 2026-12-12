"use client";

import { useActionState, useState } from "react";
import { inviteAction, resetAccessAction, reactivateAction, type InviteState } from "./actions";
import { InviteResultCard } from "./invite-result";
import { ROLE_INFO } from "@/lib/labels";
import { btnCls, cardCls, errorCls, inputCls, labelCls } from "../../../ui";

type Team = { id: number; name: string };

export function InviteForm({ teams }: { teams: Team[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteAction, {});
  const [role, setRole] = useState<"rep" | "manager" | "admin">("rep"); // the lowest role is the default

  return (
    <div className="space-y-4">
      <form action={action} className={`${cardCls} space-y-4`}>
        <h2 className="font-medium">Invite someone</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelCls}>Full name
            <input name="full_name" required minLength={2} maxLength={100} autoComplete="off" className={inputCls} />
          </label>
          <label className={labelCls}>Email
            <input name="email" type="email" required maxLength={254} autoComplete="off" className={inputCls} />
          </label>
          <label className={labelCls}>Role
            <select name="role" value={role} onChange={(e) => setRole(e.target.value as typeof role)} className={inputCls}>
              {(["rep", "manager", "admin"] as const).map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
            </select>
            <span className="text-xs font-normal text-ink-3">{ROLE_INFO[role].description}</span>
          </label>
          {role !== "admin" && (
            <label className={labelCls}>Team{role === "manager" ? " (required)" : " (optional)"}
              <select name="team_id" required={role === "manager"} defaultValue="" className={inputCls}>
                <option value="">{role === "manager" ? "Choose a team" : "No team"}</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <span className="text-xs font-normal text-ink-3">
                A manager sees everyone on their team. A rep with no team is seen only by admins.
              </span>
            </label>
          )}
          {role === "admin" && (
            <label className={labelCls}>Type ADMIN to confirm
              <input name="confirm_admin" required pattern="ADMIN" autoComplete="off" className={inputCls} />
              <span className="text-xs font-normal text-bad">
                An administrator can see and delete everything. Give this to as few people as possible (two is ideal).
              </span>
            </label>
          )}
        </div>
        {state.error && <p role="alert" className={errorCls}>{state.error}</p>}
        <button disabled={pending} className={btnCls}>{pending ? "Creating..." : "Create invite"}</button>
      </form>
      {state.invited && <InviteResultCard invited={state.invited} />}
    </div>
  );
}

// "Reset access" (lost phone or password) and "Reactivate" (came back): both end with a fresh link and PIN.
export function NewInviteButton({ userId, kind }: { userId: number; kind: "reset" | "reactivate" }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(
    kind === "reset" ? resetAccessAction : reactivateAction, {},
  );
  const copy = kind === "reset"
    ? "Signs them out, removes their password and phone, and makes a new link and PIN. Use this for a lost phone or forgotten password."
    : "Brings them back with brand-new credentials: their old password and phone are not restored.";
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-2">
        <input type="hidden" name="user_id" value={userId} />
        <p className="text-sm">{copy}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" required /> I understand
        </label>
        <button disabled={pending} className={btnCls}>{pending ? "Working..." : kind === "reset" ? "Reset access" : "Reactivate"}</button>
      </form>
      {state.error && <p role="alert" className={errorCls}>{state.error}</p>}
      {state.invited && <InviteResultCard invited={state.invited} />}
    </div>
  );
}
