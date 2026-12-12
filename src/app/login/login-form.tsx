"use client";

import { useActionState } from "react";
import { loginAction, type FormState } from "./actions";
import { btnCls, errorCls, inputCls, labelCls } from "../ui";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-4">
      <label className={labelCls}>
        <span className="mb-1 block">Email</span>
        <input name="email" type="email" autoComplete="username" required maxLength={254} className={inputCls} />
      </label>
      <label className={labelCls}>
        <span className="mb-1 block">Password</span>
        <input name="password" type="password" autoComplete="current-password" required maxLength={200} className={inputCls} />
      </label>
      <label className={labelCls}>
        <span className="mb-1 block">6-digit code</span>
        <input
          name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123 456"
          pattern="[0-9 ]{6,7}" required maxLength={7} className={`${inputCls} tabular tracking-widest`}
        />
        <span className="mt-1 block text-xs font-normal text-ink-3">From your phone's authenticator app. It changes every 30 seconds.</span>
      </label>
      {state.error && <p role="alert" className={errorCls}>{state.error}</p>}
      <button disabled={pending} className={`${btnCls} w-full py-2.5`}>{pending ? "Signing in..." : "Sign in"}</button>
    </form>
  );
}
