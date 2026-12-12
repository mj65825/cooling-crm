import type { DatabaseSync } from "node:sqlite";
import {
  createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual,
} from "node:crypto";
import { isSealed, loadKey, openSecret, sealSecret } from "./secrets.ts";
import { passwordProblem } from "./password-rules.ts";
import type { Role, User } from "./crm.ts";
import { audit } from "./crm.ts";

// ---------- Settings ----------
const SESSION_HOURS = 8;
const INVITE_HOURS = 72;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export class AuthError extends Error {}

const iso = (d: Date) => d.toISOString();
const plusHours = (d: Date, h: number) => new Date(d.getTime() + h * 3_600_000);

// ---------- Passwords (scrypt, salted, constant-time compare) ----------
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, SCRYPT);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, SCRYPT);
  return timingSafeEqual(actual, expected);
}

export function checkPasswordStrength(password: string, context: { email?: string; fullName?: string } = {}) {
  const problem = passwordProblem(password, context);
  if (problem) throw new AuthError(problem);
}

// Used so a wrong email takes as long as a wrong password (no account probing).
const DUMMY_HASH = hashPassword("dummy-password-for-timing");

// ---------- Tokens (only a SHA-256 hash is stored) ----------
export const newToken = () => randomBytes(32).toString("base64url");
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

// ---------- TOTP (RFC 6238: 6 digits, 30 s, SHA-1; works with any authenticator app) ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newTotpSecret(): string {
  const bytes = randomBytes(20);
  let bits = "", out = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

function b32decode(s: string): Buffer {
  let bits = "";
  for (const ch of s) bits += B32.indexOf(ch).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totpCode(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", b32decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

const stepOf = (now: Date) => Math.floor(now.getTime() / 30_000);

// Returns the matching time step (so it can be remembered and not reused), or null.
export function matchTotp(secret: string, code: string, now: Date): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const s = stepOf(now);
  for (const step of [s, s - 1, s + 1]) {
    const a = Buffer.from(totpCode(secret, step));
    const b = Buffer.from(code);
    if (timingSafeEqual(a, b)) return step;
  }
  return null;
}

export function otpauthUrl(email: string, secret: string) {
  return `otpauth://totp/Cooling%20CRM:${encodeURIComponent(email)}?secret=${secret}&issuer=Cooling%20CRM`;
}

// ---------- Admin: create users and invites ----------
type Row = Record<string, any>;

function requireAdmin(admin: User) {
  if (admin.role !== "admin") throw new AuthError("Only an admin can do this");
}

// An invite is TWO things the admin must give the person through DIFFERENT channels:
// the link (token) and an 8-digit PIN. The link alone cannot be used to take the account.
export type Invite = { token: string; pin: string };

function issueInvite(db: DatabaseSync, userId: number, now: Date): Invite {
  const token = newToken();
  const pin = String(randomInt(0, 100_000_000)).padStart(8, "0");
  db.prepare("delete from invites where user_id = ?").run(userId);
  db.prepare("insert into invites (token_hash, user_id, expires_at, pin_hash) values (?,?,?,?)")
    .run(hashToken(token), userId, iso(plusHours(now, INVITE_HOURS)), hashPassword(pin));
  return { token, pin };
}

export function createUser(
  db: DatabaseSync, admin: User, now: Date,
  input: { email: string; full_name: string; role: Role; team_id?: number | null },
) {
  requireAdmin(admin);
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AuthError("Invalid email");
  const r = db
    .prepare("insert into users (email, full_name, role, team_id) values (?,?,?,?)")
    .run(email, input.full_name.trim(), input.role, input.team_id ?? null);
  const id = Number(r.lastInsertRowid);
  audit(db, admin, "users", "INSERT", id);
  const invite = issueInvite(db, id, now);
  return { id, inviteToken: invite.token, invitePin: invite.pin };
}

// Lost phone or password: admin wipes credentials and sends a fresh invite.
export function resetAccess(db: DatabaseSync, admin: User, now: Date, userId: number): Invite {
  requireAdmin(admin);
  db.prepare(
    `update users set password_hash = null, totp_secret = null, totp_enabled = 0,
       last_totp_step = null, failed_logins = 0, locked_until = null where id = ?`,
  ).run(userId);
  db.prepare("delete from sessions where user_id = ?").run(userId);
  audit(db, admin, "users", "RESET_ACCESS", userId);
  return issueInvite(db, userId, now);
}

export function deactivateUser(db: DatabaseSync, admin: User, userId: number) {
  requireAdmin(admin);
  if (admin.id === userId) throw new AuthError("You cannot deactivate yourself");
  db.prepare("update users set active = 0 where id = ?").run(userId);
  db.prepare("delete from sessions where user_id = ?").run(userId);
  audit(db, admin, "users", "DEACTIVATE", userId);
}

// ---------- Accepting an invite: set password, receive 2FA secret ----------
const MAX_PIN_ATTEMPTS = 5;
const BAD_INVITE = "The invite link or PIN is not valid, or it has expired";

export function acceptInvite(db: DatabaseSync, token: string, password: string, now: Date, pin: string) {
  const inv = db.prepare("select * from invites where token_hash = ?").get(hashToken(token)) as Row | undefined;
  if (!inv || inv.expires_at < iso(now)) throw new AuthError(BAD_INVITE);
  if (!inv.pin_hash)
    throw new AuthError("This invite has no PIN. Ask an administrator for a new invite.");

  // Check the PIN BEFORE anything else, and count wrong guesses: after 5 the invite is destroyed,
  // so a stolen link cannot be brute-forced (8 digits = 100 million possibilities).
  const given = typeof pin === "string" ? pin.replace(/\s/g, "") : "";
  if (!/^\d{8}$/.test(given) || !verifyPassword(given, inv.pin_hash)) {
    const attempts = inv.pin_attempts + 1;
    if (attempts >= MAX_PIN_ATTEMPTS) {
      db.prepare("delete from invites where token_hash = ?").run(inv.token_hash);
      throw new AuthError("Too many wrong PINs. This invite has been cancelled. Ask an administrator for a new one.");
    }
    db.prepare("update invites set pin_attempts = ? where token_hash = ?").run(attempts, inv.token_hash);
    throw new AuthError(BAD_INVITE);
  }

  const user = db.prepare("select * from users where id = ? and active = 1").get(inv.user_id) as Row | undefined;
  if (!user) throw new AuthError(BAD_INVITE);
  checkPasswordStrength(password, { email: user.email, fullName: user.full_name });
  const secret = newTotpSecret();
  db.prepare("update users set password_hash = ?, totp_secret = ?, totp_enabled = 0 where id = ?")
    .run(hashPassword(password), sealSecret(secret, user.id), user.id); // stored encrypted; shown to the user once
  // Invite stays valid until 2FA is confirmed, so a closed browser tab can be resumed.
  return { userId: user.id as number, email: user.email as string, secret, otpauth: otpauthUrl(user.email, secret) };
}

export function confirmTotpSetup(
  db: DatabaseSync, inviteToken: string, code: string, now: Date,
) {
  const inv = db.prepare("select * from invites where token_hash = ?").get(hashToken(inviteToken)) as Row | undefined;
  if (!inv || inv.expires_at < iso(now)) throw new AuthError("Invite is invalid or expired");
  const user = db.prepare("select * from users where id = ?").get(inv.user_id) as Row;
  const step = user.totp_secret ? matchTotp(openSecret(user.totp_secret, user.id), code, now) : null;
  if (step === null) throw new AuthError("That code is not correct");
  db.prepare("update users set totp_enabled = 1, last_totp_step = ? where id = ?").run(step, user.id);
  db.prepare("delete from invites where user_id = ?").run(user.id);
}

// ---------- Login ----------
const GENERIC = "Email, password or code is incorrect";

export function login(
  db: DatabaseSync, input: { email: string; password: string; code: string }, now: Date,
): { token: string; user: User } {
  const row = db
    .prepare("select * from users where email = ?")
    .get(input.email.trim().toLowerCase()) as Row | undefined;

  if (!row || !row.active || !row.password_hash || !row.totp_enabled) {
    verifyPassword(input.password, DUMMY_HASH); // keep timing similar
    throw new AuthError(GENERIC);
  }
  if (row.locked_until && row.locked_until > iso(now))
    throw new AuthError("Account temporarily locked. Try again later.");

  const passwordOk = verifyPassword(input.password, row.password_hash);
  const secret = passwordOk ? openSecret(row.totp_secret, row.id) : null;
  const step = secret ? matchTotp(secret, input.code, now) : null;
  const replay = step !== null && row.last_totp_step !== null && step <= row.last_totp_step;

  if (!passwordOk || step === null || replay) {
    const failed = row.failed_logins + 1;
    const lock = failed >= MAX_FAILED ? iso(new Date(now.getTime() + LOCK_MINUTES * 60_000)) : null;
    db.prepare("update users set failed_logins = ?, locked_until = ? where id = ?")
      .run(lock ? 0 : failed, lock, row.id);
    throw new AuthError(GENERIC);
  }

  db.prepare("update users set failed_logins = 0, locked_until = null, last_totp_step = ?, last_login_at = ? where id = ?")
    .run(step, iso(now), row.id);
  // A secret saved before encryption existed is upgraded the first time its owner logs in.
  const key = loadKey();
  if (key && secret && !isSealed(row.totp_secret))
    db.prepare("update users set totp_secret = ? where id = ?").run(sealSecret(secret, row.id, key), row.id);
  const token = newToken();
  db.prepare("insert into sessions (token_hash, user_id, expires_at) values (?,?,?)")
    .run(hashToken(token), row.id, iso(plusHours(now, SESSION_HOURS)));
  return { token, user: { id: row.id, role: row.role, team_id: row.team_id } };
}

// Encrypts every secret still stored in plain text. Safe to run repeatedly. Returns how many it changed.
export function encryptAllSecrets(db: DatabaseSync, key = loadKey()): number {
  if (!key) throw new Error("No secret key is configured (CRM_SECRET_KEY_FILE).");
  const rows = db.prepare("select id, totp_secret from users where totp_secret is not null").all() as Row[];
  let changed = 0;
  for (const r of rows) {
    if (isSealed(r.totp_secret)) continue;
    db.prepare("update users set totp_secret = ? where id = ?").run(sealSecret(r.totp_secret, r.id, key), r.id);
    changed++;
  }
  return changed;
}

// ---------- Sessions ----------
export function userFromSession(db: DatabaseSync, token: string | undefined, now: Date): User | null {
  if (!token) return null;
  const row = db
    .prepare(
      `select u.id, u.role, u.team_id, s.expires_at from sessions s
       join users u on u.id = s.user_id where s.token_hash = ? and u.active = 1`,
    ).get(hashToken(token)) as Row | undefined;
  if (!row || row.expires_at < iso(now)) return null;
  return { id: row.id, role: row.role, team_id: row.team_id };
}

export function logout(db: DatabaseSync, token: string) {
  db.prepare("delete from sessions where token_hash = ?").run(hashToken(token));
}
