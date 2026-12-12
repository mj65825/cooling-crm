// Tools for the secret key that encrypts 2FA secrets inside the database.
//   npm run secrets:generate-key -- <file>   create a new key file (refuses to overwrite)
//   npm run secrets:encrypt                  encrypt any 2FA secrets still stored in plain text
//
// Read SECURITY.md first. Keep the key file AWAY from the database and the backups, and back it up
// somewhere safe: if it is lost, every user must be re-enrolled by an admin.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { defaultDbPath, openDb } from "../src/lib/db.ts";
import { encryptAllSecrets } from "../src/lib/auth.ts";
import { generateKey, loadKey } from "../src/lib/secrets.ts";

const [command, fileArg] = process.argv.slice(2);

try {
  if (command === "generate-key") {
    if (!fileArg) throw new Error("Usage: npm run secrets:generate-key -- <file path>");
    const file = resolve(fileArg);
    if (existsSync(file)) throw new Error(`${file} already exists. Refusing to overwrite a key: that would make every stored 2FA secret unreadable.`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, generateKey() + "\n", { flag: "wx", mode: 0o600 });
    try { chmodSync(file, 0o600); } catch { /* not supported on this system */ }
    console.log(`Key file created: ${file}\n`);
    console.log("NEXT STEPS:");
    console.log("  1. Make a copy of this file and store it somewhere safe and separate (password manager, locked drawer).");
    console.log("     Without it, stored 2FA secrets cannot be read and every user must be re-enrolled.");
    console.log("  2. On Windows, restrict the file to your own account (File > Properties > Security) or run:");
    console.log(`       icacls "${file}" /inheritance:r /grant:r "%USERNAME%:R"`);
    console.log("  3. Tell the CRM where it is (then restart the CRM):");
    console.log(`       [Environment]::SetEnvironmentVariable("CRM_SECRET_KEY_FILE", "${file}", "User")`);
    console.log("  4. Put the file OUTSIDE the project folder and not next to the database or the backups.");
  } else if (command === "encrypt") {
    if (!loadKey()) throw new Error("No key configured. Set CRM_SECRET_KEY_FILE first (npm run secrets:generate-key).");
    const db = openDb(process.env.CRM_DB_PATH ?? defaultDbPath());
    const n = encryptAllSecrets(db);
    console.log(n === 0 ? "Nothing to do: every 2FA secret is already encrypted." : `Encrypted ${n} stored 2FA secret(s).`);
    db.close();
  } else {
    console.error("Usage: npm run secrets:generate-key -- <file> | npm run secrets:encrypt");
    process.exit(2);
  }
} catch (e) {
  console.error(`\nProblem: ${(e as Error).message}`);
  process.exit(1);
}
