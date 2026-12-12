import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDb } from "./db.ts";
import { userFromSession, logout } from "./auth.ts";
import type { User } from "./crm.ts";

const COOKIE = "crm_session";
const MAX_AGE = 8 * 60 * 60; // must match SESSION_HOURS in auth.ts

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  return userFromSession(getDb(), token, new Date());
});

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

// Admin-only pages look like "not found" to everyone else (no hint that they exist).
export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}

export async function startSession(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,                              // not readable by page scripts
    secure: process.env.NODE_ENV === "production", // HTTPS only in production
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) logout(getDb(), token);
  jar.delete(COOKIE);
}
