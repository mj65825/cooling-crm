// Runs the CRM with FAKE demo data on this computer only.
//   npm run demo          start (creates demo data the first time)
//   npm run demo:reset    throw away the demo data and start fresh
//
// Safety: the demo uses its own database file (data/demo.db) and listens on
// 127.0.0.1, so only this computer can reach it. It is separate from any real database.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/lib/db.ts";
import { totpCode } from "../src/lib/auth.ts";
import { openSecret, parseKey } from "../src/lib/secrets.ts";
import { DEMO_PASSWORD, DEMO_SECRET_KEY, seedDemo } from "./seed-demo.ts";
import type { DemoAccount } from "./seed-demo.ts";

// The demo always uses its own fixed demo key, never a real deployment's key.
delete process.env.CRM_SECRET_KEY_FILE;
process.env.CRM_SECRET_KEY = DEMO_SECRET_KEY;

const DB = "./data/demo.db";
const PORT = process.env.DEMO_PORT ?? "3000";
const URL = `http://localhost:${PORT}`;

if (process.argv.includes("--reset")) {
  for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) rmSync(f, { force: true });
  console.log("Demo data cleared.");
}

// 1. Demo data
let accounts: DemoAccount[];
if (!existsSync(DB)) {
  console.log("Creating fake demo data (about 10 seconds)...");
  const db = openDb(DB);
  accounts = seedDemo(db);
  db.close();
} else {
  const db = new DatabaseSync(DB);
  const demoKey = parseKey(DEMO_SECRET_KEY);
  accounts = (db.prepare(
    "select id, email, full_name as name, role, totp_secret as secret from users order by id",
  ).all() as (DemoAccount & { id: number })[]).map((r) => ({ ...r, secret: openSecret(r.secret, r.id, demoKey) }));
  db.close();
}

// 2. Build the app once if needed
if (!existsSync(".next/BUILD_ID")) {
  console.log("Building the app (first time only, about a minute)...");
  const r = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit" });
  if (r.status !== 0) { console.error("Build failed."); process.exit(1); }
}

// 3. Start the server, reachable from this computer only
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", PORT, "-H", "127.0.0.1"],
  { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, CRM_DB_PATH: DB, CRM_SECRET_KEY: DEMO_SECRET_KEY, CRM_SECRET_KEY_FILE: "" } },
);
const stop = () => { server.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => { if (code) console.error(`Server stopped (code ${code}).`); process.exit(code ?? 0); });

// 4. Show the logins. The 6-digit code changes every 30 seconds, like a phone app.
const roleHint: Record<string, string> = {
  admin: "sees everything, manages the system",
  manager: "sees their team's deals",
  rep: "sees only their own deals",
};
let lastStep = -1;
function draw() {
  const step = Math.floor(Date.now() / 30_000);
  const left = 30 - (Math.floor(Date.now() / 1000) % 30);
  if (step !== lastStep) {
    lastStep = step;
  }
  console.clear();
  console.log("==================  COOLING CRM DEMO  (fake data only)  ==================\n");
  console.log(`  Open in your browser:  ${URL}\n`);
  console.log(`  Password for every account:  ${DEMO_PASSWORD}`);
  console.log("  6-digit code: use the number below (it replaces the phone app)\n");
  console.log("  Who            Email                 Code      What they can see");
  console.log("  -------------  --------------------  --------  ------------------------------------");
  for (const a of accounts) {
    console.log(
      `  ${a.name.padEnd(13)}  ${a.email.padEnd(20)}  ${totpCode(a.secret, step).padEnd(8)}  ${roleHint[a.role] ?? ""}`,
    );
  }
  console.log(`\n  Codes change in ${String(left).padStart(2)} s. If a login says "incorrect", wait for the next code.`);
  console.log("  Each code works once. Press Ctrl+C in this window to stop the demo.");
}
draw();
setInterval(draw, 1000);
