"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { login, AuthError } from "@/lib/auth";
import { startSession, endSession } from "@/lib/session";
import { createLimiter } from "@/lib/ratelimit";

// 20 attempts per 10 minutes per address, on top of per-account lockout.
const limiter = createLimiter(20, 10 * 60_000);

export type FormState = { error?: string };

const text = (f: FormData, k: string, max: number) => {
  const v = f.get(k);
  return typeof v === "string" && v.length <= max ? v : "";
};

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "direct";
  if (!limiter.allow(ip)) return { error: "Too many attempts. Wait a few minutes and try again." };

  try {
    const { token } = login(
      getDb(),
      {
        email: text(form, "email", 254),
        password: text(form, "password", 200),
        code: text(form, "code", 6).replace(/\s/g, ""),
      },
      new Date(),
    );
    await startSession(token);
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}
