"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { acceptInvite, confirmTotpSetup, AuthError } from "@/lib/auth";
import { createLimiter } from "@/lib/ratelimit";
import { qrRows } from "@/lib/qr";
import { headers } from "next/headers";

const limiter = createLimiter(20, 10 * 60_000);

export type AcceptState = { error?: string; secret?: string; email?: string; qr?: string[] };
export type ConfirmState = { error?: string };

const text = (f: FormData, k: string, max: number) => {
  const v = f.get(k);
  return typeof v === "string" && v.length <= max ? v : "";
};

async function allowed() {
  const h = await headers();
  return limiter.allow(h.get("x-forwarded-for")?.split(",")[0]?.trim() || "direct");
}

export async function acceptAction(_p: AcceptState, form: FormData): Promise<AcceptState> {
  if (!(await allowed())) return { error: "Too many attempts. Wait a few minutes." };
  const password = text(form, "password", 200);
  if (password !== text(form, "confirm", 200)) return { error: "The two passwords do not match" };
  try {
    const r = acceptInvite(getDb(), text(form, "token", 100), password, new Date(), text(form, "pin", 20));
    // The QR code is made here on the server; the secret never goes to any other website.
    return { secret: r.secret, email: r.email, qr: qrRows(r.otpauth) };
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
}

export async function confirmAction(_p: ConfirmState, form: FormData): Promise<ConfirmState> {
  if (!(await allowed())) return { error: "Too many attempts. Wait a few minutes." };
  try {
    confirmTotpSetup(
      getDb(), text(form, "token", 100), text(form, "code", 6).replace(/\s/g, ""), new Date(),
    );
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  redirect("/login");
}
