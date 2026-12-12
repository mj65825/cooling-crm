"use client";

import { useActionState } from "react";
import { acceptAction, confirmAction, type AcceptState, type ConfirmState } from "./actions";
import { btnCls, errorCls, inputCls, labelCls } from "../../ui";

// Draws the QR code as plain SVG shapes (no HTML injection). Black on white with a
// 4-square white border, whatever the page theme, so phone cameras can read it.
function QrCode({ rows }: { rows: string[] }) {
  const n = rows.length;
  let d = "";
  rows.forEach((row, r) => {
    for (let c = 0; c < n; c++) if (row[c] === "1") d += `M${c} ${r}h1v1h-1z`;
  });
  return (
    <svg
      role="img" aria-label="QR code for your authenticator app"
      viewBox={`-4 -4 ${n + 8} ${n + 8}`} shapeRendering="crispEdges"
      className="mx-auto block w-56 max-w-full rounded-lg border border-line"
    >
      <rect x={-4} y={-4} width={n + 8} height={n + 8} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}

function Steps({ current }: { current: 1 | 2 }) {
  return (
    <ol className="mb-5 flex items-center gap-2 text-xs font-medium" aria-label="Progress">
      {[1, 2].map((n) => (
        <li key={n} className="flex items-center gap-2">
          <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${
            n <= current ? "bg-brand text-white" : "bg-surface-2 text-ink-3 border border-line"}`}>{n}</span>
          <span className={n === current ? "text-ink" : "text-ink-3"}>{n === 1 ? "Password" : "Phone code"}</span>
          {n === 1 && <span className="mx-1 h-px w-8 bg-line-strong" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

export function InviteForm({ token }: { token: string }) {
  const [accepted, accept, accepting] = useActionState<AcceptState, FormData>(acceptAction, {});
  const [confirmed, confirm, confirming] = useActionState<ConfirmState, FormData>(confirmAction, {});

  if (!accepted.secret) {
    return (
      <form action={accept} className="space-y-4">
        <Steps current={1} />
        <input type="hidden" name="token" value={token} />
        <label className={labelCls}>
          <span className="mb-1 block">Invite PIN</span>
          <input name="pin" inputMode="numeric" autoComplete="off" required pattern="[0-9 ]{8,11}" maxLength={11}
            className={`${inputCls} tabular tracking-widest`} />
          <span className="mt-1 block text-xs font-normal text-ink-3">8 digits, given to you separately by your administrator.</span>
        </label>
        <label className={labelCls}>
          <span className="mb-1 block">New password</span>
          <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className={inputCls} />
          <span className="mt-1 block text-xs font-normal text-ink-3">
            At least 12 characters. A sentence of several random words is easy to remember and hard to guess. Avoid 1234, abcd, keyboard
            patterns, and your name or email. You can paste one from a password manager, or let your browser suggest and save one.
          </span>
        </label>
        <label className={labelCls}>
          <span className="mb-1 block">Repeat password</span>
          <input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className={inputCls} />
        </label>
        {accepted.error && <p role="alert" className={errorCls}>{accepted.error}</p>}
        <button disabled={accepting} className={`${btnCls} w-full py-2.5`}>{accepting ? "Saving..." : "Continue"}</button>
      </form>
    );
  }

  return (
    <form action={confirm} className="space-y-4">
      <Steps current={2} />
      <input type="hidden" name="token" value={token} />
      <p className="text-sm text-ink-2">
        Open an authenticator app on your phone (Microsoft Authenticator, Google Authenticator, Authy, 1Password...).
        Add an account (in Microsoft Authenticator: <strong>+</strong>, then <strong>Other account</strong>) and
        <strong> scan this code</strong>.
      </p>
      {accepted.qr && <QrCode rows={accepted.qr} />}
      <details className="rounded-lg border border-line bg-surface-2 p-3 text-sm">
        <summary className="cursor-pointer font-medium">Cannot scan? Type the key instead</summary>
        <p className="mt-2 text-ink-2">Choose <strong>enter a setup key</strong> in the app, and type this. Keep it time-based.</p>
        <p className="mt-2 select-all break-all rounded-md bg-surface p-3 font-mono text-base tracking-wider">{accepted.secret}</p>
      </details>
      <p className="text-xs text-ink-3">This code and key are private to you. Do not share or screenshot them.</p>
      <label className={labelCls}>
        <span className="mb-1 block">Enter the 6-digit code the app now shows</span>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required maxLength={7}
          className={`${inputCls} tabular tracking-widest`} />
      </label>
      {confirmed.error && <p role="alert" className={errorCls}>{confirmed.error}</p>}
      <button disabled={confirming} className={`${btnCls} w-full py-2.5`}>{confirming ? "Checking..." : "Finish setup"}</button>
    </form>
  );
}
