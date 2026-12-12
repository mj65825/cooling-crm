import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

// ============================================================================
// ENCRYPTION OF 2FA SECRETS INSIDE THE DATABASE.
//
// A password can be stored as a one-way hash, but the server needs the real 2FA secret
// to calculate each login code, so it must be stored in a recoverable form. Stored in
// plain text, anyone who copies the database file (a stray backup, a synced folder, an
// AI tool reading the file, a stolen disk) could generate valid codes forever.
//
// So each secret is encrypted (AES-256-GCM) with a KEY THAT IS NOT IN THE DATABASE:
//   CRM_SECRET_KEY       the key itself (base64 or hex, 32 bytes), or
//   CRM_SECRET_KEY_FILE  a file holding that key (recommended; keep it away from the database)
// Each stored value is bound to its user, so copying one user's secret onto another fails.
//
// WHAT THIS DOES NOT STOP: someone who controls the running computer can read the key too.
// It protects the database FILE on its own, not a fully compromised server.
//
// THE KEY MUST BE BACKED UP (with the backup passphrase, somewhere safe). If it is lost,
// nobody can read the stored secrets and every user must be re-enrolled by an admin.
// ============================================================================

const PREFIX = "enc1:";

export class SecretsError extends Error {}

export function parseKey(text: string): Buffer {
  const t = text.trim();
  const key = /^[0-9a-fA-F]{64}$/.test(t) ? Buffer.from(t, "hex") : Buffer.from(t, "base64");
  if (key.length !== 32) throw new SecretsError("The secret key must be 32 bytes (44 base64 or 64 hex characters)");
  return key;
}

export function generateKey(): string {
  return randomBytes(32).toString("base64");
}

// The configured key, or null if none is set.
export function loadKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  if (env.CRM_SECRET_KEY_FILE) return parseKey(readFileSync(env.CRM_SECRET_KEY_FILE, "utf8"));
  if (env.CRM_SECRET_KEY) return parseKey(env.CRM_SECRET_KEY);
  return null;
}

export const isSealed = (stored: string) => stored.startsWith(PREFIX);

// Encrypt a secret for storage. A missing key is an error, never a silent fallback to plain text.
export function sealSecret(plain: string, userId: number, key: Buffer | null = loadKey()): string {
  if (!key) {
    throw new SecretsError(
      "No secret key is configured, so 2FA secrets cannot be stored safely. " +
      "Set CRM_SECRET_KEY_FILE (see SECURITY.md) and restart.",
    );
  }
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(`totp:${userId}`));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, body, c.getAuthTag()]).toString("base64");
}

// Read a stored secret. Old plain-text values (from before encryption was added) are still
// accepted so nobody is locked out; they are re-encrypted the next time that user logs in.
export function openSecret(stored: string, userId: number, key: Buffer | null = loadKey()): string {
  if (!isSealed(stored)) return stored;
  if (!key) throw new SecretsError("2FA secrets are encrypted but no secret key is configured (CRM_SECRET_KEY_FILE).");
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
  if (raw.length < 12 + 16) throw new SecretsError("Stored 2FA secret is damaged");
  try {
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAAD(Buffer.from(`totp:${userId}`));
    d.setAuthTag(raw.subarray(raw.length - 16));
    return Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8");
  } catch {
    throw new SecretsError("Cannot decrypt a stored 2FA secret: wrong key, or the value was altered or moved to another user");
  }
}
