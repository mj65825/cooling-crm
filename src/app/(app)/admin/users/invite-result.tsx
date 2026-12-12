"use client";

import { useState } from "react";
import type { InviteState } from "./actions";
import { btnGhostCls, cardCls, mutedCls } from "../../../ui";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button" className={btnGhostCls}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
        catch { /* clipboard blocked: the text is selectable on screen instead */ }
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

const TITLE = { invite: "Invite created", reset: "Access reset", reactivate: "Person reactivated" } as const;
const NOTE = {
  invite: "They can sign in once they finish setup with this link and PIN.",
  reset: "They were signed out and their old password and phone were removed. They need this new link and PIN.",
  reactivate: "Their old password and phone were removed. They need this new link and PIN to set up again.",
} as const;

// Shown ONCE, only inside this page. Nothing here is stored where it can be read again.
export function InviteResultCard({ invited }: { invited: NonNullable<InviteState["invited"]> }) {
  const mail =
    `mailto:${encodeURIComponent(invited.email).replace(/%40/g, "@")}` +
    `?subject=${encodeURIComponent("Your Cooling CRM invitation")}` +
    `&body=${encodeURIComponent(
      "Hello,\n\nYou have been invited to the Cooling CRM. Open this link to set up your account:\n\n" +
      `${invited.link}\n\nYou will need a PIN, which I will give you separately (by phone or a different messaging app). ` +
      "The link works once and expires in 72 hours.\n",
    )}`;
  return (
    <div role="status" className={`${cardCls} space-y-4 border-ok/50`}>
      <div>
        <h3 className="font-medium">{TITLE[invited.what]}: {invited.email}</h3>
        <p className={mutedCls}>{NOTE[invited.what]}</p>
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium">1. The link (send it by email or chat)</p>
        <input readOnly value={invited.link} onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-xs" />
        <div className="flex flex-wrap gap-2 pt-1">
          <CopyButton text={invited.link} label="Copy link" />
          <a href={mail} className={btnGhostCls}>Open in my email program</a>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium">2. The PIN (give it by a DIFFERENT channel: a phone call, or another app)</p>
        <p className="select-all font-mono text-3xl tracking-widest">{invited.pin}</p>
        <CopyButton text={invited.pin} label="Copy PIN" />
      </div>

      <p className="rounded-md border border-warn/30 bg-warn-soft p-3 text-sm text-warn">
        <strong>This is the only time the link and PIN are shown.</strong> They cannot be looked up later; if they are lost, use
        Reset access to make new ones. The link works once and expires in 72 hours. The email button includes only the link, never the PIN.
      </p>
    </div>
  );
}
