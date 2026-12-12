import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { BrandMark, Icon } from "../components";
import { LoginForm } from "./login-form";

async function RedirectIfSignedIn() {
  if (await getCurrentUser()) redirect("/");
  return null;
}

const POINTS = [
  { icon: "building", text: "Every deal, contact and conversation in one place" },
  { icon: "shield", text: "Each person sees only what their job needs" },
  { icon: "check", text: "Free to run, and your data stays on your own computer" },
] as const;

export default function LoginPage() {
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>

      <section className="hidden flex-col justify-between bg-gradient-to-br from-[#0f4a96] via-[#1757ac] to-[#2370cd] p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <BrandMark className="h-10 w-10" inverted />
          <span className="text-lg font-semibold tracking-tight">Cooling CRM</span>
        </div>
        <div className="max-w-md space-y-8">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Know where every deal stands.</h2>
          <ul className="space-y-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-start gap-3 text-base text-white/90">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <Icon name={p.icon} className="h-4 w-4" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-white/70">Built for data center cooling liquid sales.</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <BrandMark className="h-10 w-10" />
            <span className="text-lg font-semibold tracking-tight">Cooling CRM</span>
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome back</h1>
            <p className="mt-1 text-sm text-ink-3">Sign in with your password and the code from your authenticator app.</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
            <LoginForm />
          </div>
          <p className="text-xs text-ink-3">Invite only. Ask an administrator if you need access or have lost your phone.</p>
        </div>
      </section>
    </main>
  );
}
