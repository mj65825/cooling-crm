// Creates the FIRST admin and prints a one-time invite link.
// Usage: npm run create-admin -- you@example.com "Your Name"
// Uses CRM_DB_PATH if set, otherwise the default live database in the CoolingCRM-data folder in your home folder.
import { defaultDbPath, openDb } from "../src/lib/db.ts";
import { resetAccess } from "../src/lib/auth.ts";

const [email, name] = process.argv.slice(2);
if (!email || !name) {
  console.error('Usage: npm run create-admin -- you@example.com "Your Name"');
  process.exit(1);
}

const db = openDb(process.env.CRM_DB_PATH ?? defaultDbPath());
const existing = db.prepare("select id from users where email = ?").get(email.toLowerCase());
let id: number;
if (existing) {
  id = (existing as { id: number }).id;
} else {
  const r = db
    .prepare("insert into users (email, full_name, role) values (?,?, 'admin')")
    .run(email.trim().toLowerCase(), name.trim());
  id = Number(r.lastInsertRowid);
}
// The new admin vouches for themselves once; later users are invited from inside the app.
const invite = resetAccess(db, { id, role: "admin", team_id: null }, new Date(), id);
const token = invite.token;
const base = process.env.CRM_BASE_URL ?? "http://localhost:3000";
console.log(`\nInvite LINK (valid 72 hours, works once):\n  ${base}/invite/${token}`);
console.log(`\nInvite PIN (needed on the setup page):\n  ${invite.pin}`);
console.log("\nGive the person the link and the PIN through DIFFERENT channels (for example the link by email");
console.log("and the PIN by phone call or a different messaging app). A stolen link alone cannot be used.\n");
