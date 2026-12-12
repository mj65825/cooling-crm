# Security model: Cooling CRM

Goal: a custom CRM the business owners can rely on with sensitive customer contacts and pricing.
Status key: DONE (built + tested), TODO (must be built before launch), PROCESS (people/habits, not code).

## 1. AI-related risks (prompt injection, shadow AI, bias)

This CRM contains NO AI features in v1. It never sends data to any AI service. That is deliberate.

| Risk | What it means here | Defence |
|---|---|---|
| Prompt injection | Pasted emails and notes are untrusted text. If anyone later feeds notes to an AI (including AI summaries, or Claude Code reading exported data), hidden instructions in an email could manipulate it. | No AI reads CRM data in v1. Notes are stored and shown as plain text only. If AI is ever added: treat all notes as data not instructions, give it read-only access to one record at a time, never let it send email or change records without a human click. |
| Shadow AI | Staff paste customer lists or pricing into ChatGPT or similar to "summarise" or "draft an email", leaking data to a third party. | PROCESS: written rule in the handover guide: customer data and pricing never go into consumer AI tools. Provide the CSV export only to admins and log it. |
| Bias | Confidence is chosen by the rep, so optimism or favouritism skews forecasts. There is no algorithm to be biased. | Show forecast accuracy per rep over time (won-rate by confidence band) so managers can calibrate. Any future AI scoring needs a bias review before use. |
| Dev-time AI risk | Code is written with AI help. AI-written code can contain mistakes or insecure patterns. | Automated role and security tests, an independent human security review before real data, minimal dependencies, lockfile committed. |

## 2. Web application attacks

| Attack | Defence | Status |
|---|---|---|
| Broken access control (reading/editing other people's records by guessing ids) | All queries scoped by role in one data layer; tests per role | DONE |
| SQL injection | Parameterised queries only; test with hostile text | DONE |
| Stolen / guessed passwords | scrypt hashes, 12+ char minimum, lockout after 5 failures | DONE |
| Stolen password alone is not enough | Mandatory TOTP 2FA, codes single-use | DONE |
| Session theft or reuse | Random tokens, only hashes stored, 8h expiry, logout and deactivate kill sessions | DONE |
| Audit tampering | Append-only audit log enforced by database triggers | DONE |
| CSV formula injection (a customer name like `=HYPERLINK(...)` runs when opened in Excel) | Export neutralises cells starting with = + - @ | DONE (src/lib/csv.ts) |
| XSS (script hidden in a pasted email) | React escapes output; no dangerouslySetInnerHTML; strict nonce-based Content-Security-Policy (verified in a real browser) | DONE |
| CSRF (another site makes your browser submit actions) | SameSite=Lax cookies + Next.js Server Actions reject requests whose Origin does not match (seen working: it blocked a form until Referrer-Policy was fixed) | DONE |
| Session cookie theft over the network | httpOnly + Secure (production) + SameSite=Lax cookies, no-store caching. HTTPS still required at deployment (Tailscale HTTPS) | PARTLY |
| Brute force from one address | In-memory per-address limit (20 per 10 min) on login and invites. Caveat: behind a proxy all users may share one address, and it resets on restart | PARTLY |
| Oversized / malicious input | Length limits on every field, server-side validation | PARTLY |
| Clickjacking, sniffing | frame-ancestors none, X-Frame-Options, nosniff, Referrer-Policy same-origin, HSTS in production | DONE |
| Vulnerable dependencies | Few dependencies, `npm audit` in the checklist, lockfile | PROCESS |

## 3. Host, data and people

| Risk | Defence | Status |
|---|---|---|
| Database file copied or stolen (stray backup, synced folder, AI tool reading it) | 2FA secrets are encrypted inside the database (AES-256-GCM) with a key kept in a separate file, bound per user; backups are encrypted too; live database lives outside the project folder | DONE |
| Whole computer stolen or taken over | BitLocker disk encryption on the host; strong Windows account password; the key file also sits on that computer, so encryption of the secrets does NOT help if the running machine is controlled by an attacker | TODO (BitLocker) |
| Invite link intercepted (whoever opens it first becomes that user) | Link works once and expires in 72 hours, AND an 8-digit PIN given through a different channel is required; PIN stored hashed; 5 wrong guesses destroy the invite | DONE |
| Setup key or QR code seen over the network | App refuses plain HTTP everywhere except on the computer itself (https:// or localhost only); QR made on the server, never by an online service; shown once; no-store caching | DONE |
| Lost secret key file | Every user must be re-enrolled by an admin. Key must be backed up separately from the backups | PROCESS |
| Phone lost / stolen | Admin resets access (new link + PIN). Recovery codes not built yet | PARTLY |
| Data loss (disk failure, ransomware, mistake) | Nightly backup to a second place, tested restore, one backup kept offline | TODO |
| Public exposure | Not on the open internet; reached through a free private network (Tailscale) | TODO |
| Phishing of staff | PROCESS: staff only enter the 2FA code on the CRM address; admin can reset access fast | PROCESS |
| Leaver keeps access | Admin deactivates user, which ends sessions immediately | DONE |
| Single admin loses access | Two admins from day one; documented recovery | PROCESS |
| Secrets in the repo | .gitignore excludes the database and env files | DONE |
| Out-of-date software on the host | Monthly update routine in the handover guide | PROCESS |

## 4. Before real customer data goes in (launch gate)
1. Every TODO above done and tested.
2. `npm audit` clean or each finding explained.
3. Independent security review by a human developer.
4. Backup restored successfully at least once.
5. Two admins exist; every user has completed 2FA.
6. Handover guide includes the AI-use rule and the monthly update routine.

## Honest limits
No software is "unhackable". Custom-built means the business, not a vendor, owns the risk and the
updates. This document lists what is covered and what is not so nobody assumes more than is true.

## Notes from testing
- A signed-out visitor requesting a page gets a client-side redirect to /login (the response is streamed); no customer data is in that response.
- Pages are rendered per request (no static pre-build) so the CSP nonce works. Do not re-enable Cache Components without revisiting the CSP.

## Passwords (NIST SP 800-63B approach)
- 12 to 128 characters; pasting and password managers allowed; NO forced upper/lower/symbol rules.
- Refused: runs like 1234/abcd, keyboard walks, repeated characters or chunks, a built-in list of very common passwords (including
  Password1!/p@ssw0rd patterns), and passwords containing the person's name or email name. Nothing is sent to an outside service.
- Defence in depth: slow salted hash (scrypt), 5-try lockout, mandatory phone code. Limits: the common-password list is small, not the full
  breach lists; there is no "change password" screen yet (an admin reset is the only way to change one).

## Least privilege and managing people (People page)
- Default role on every invite is Rep (lowest). Admin needs the word ADMIN typed (server-checked); a manager needs a team.
- Nobody can change their own role, reset their own access, or deactivate themselves; leavers are deactivated at once (sessions ended) and return only with new credentials.
- Role changes apply immediately, even to an open session (the role is read from the database on every request).
- Every action is audited by record number (e.g. INVITE_AS_REP, ROLE_REP_TO_MANAGER, REACTIVATE); the log holds no names or emails.
- Invite link and PIN are shown once, in the browser only; the optional email button includes the link only, never the PIN.
- 90-day access review prompt; accounts that never signed in or have been quiet 60+ days are flagged.
- Limits: no approval step needs a SECOND admin (one admin can still invite another admin, with the typed word); no automatic alert to the person
  when their account is activated; reassigning a leaver's records has no button yet.
