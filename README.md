# Cooling CRM

A free, self-hosted CRM for a company that supplies cooling liquid to data centers. Designed, built and tested in one month.

**[Try the interactive demo](https://mj65825.github.io/cooling-crm/)** (fictional data only; nothing you do is saved)

![Dashboard](docs/images/dashboard.jpg)

## At a glance

| | |
|---|---|
| **Client** | A small supplier of cooling liquids (dielectric immersion fluids, glycol coolants) selling to data centers worldwide |
| **Problem** | Deals, contacts and pricing lived in Excel spreadsheets and handwritten notes |
| **Solution** | A custom web CRM: pipeline by stage, multi-currency totals, follow-up reminders, role-based access, two-factor sign-in |
| **Users** | 3 to 5 people across India, Europe and the Americas; under 100 customers |
| **Type** | Volunteer project, done for experience |
| **Timeline** | One month, against a December 31, 2026 handover deadline |
| **Cost to run** | $0. No subscriptions, no cloud service. Data stays on the owner's own computer. Avoids per-user CRM fees that commonly reach hundreds of dollars a year for a team this size (estimate) |
| **Stack** | Next.js, React, TypeScript, Tailwind, SQLite (built into Node), no external services |
| **Tests** | 152 automated tests |

## Why this project existed

Off-the-shelf CRMs charge per user, keep customer data on someone else's servers, and are built for general sales teams. This business needed something small, free and private: it handles customer contacts and pricing that must not leak, works across several currencies and time zones, and has no IT department. The goal was a tool simple enough for a non-technical owner to run and maintain.

The old process (spreadsheets plus handwritten notes) made it hard to answer basic questions: which deals are at which stage, what is the weighted pipeline in each currency, and which follow-ups are overdue. The CRM is designed to answer those at a glance.

## What it does

- **Pipeline dashboard:** open deals by stage (Lead, Qualified, Sample/Trial, Quote, Negotiation, Won, Lost), weighted value per currency (never mixed), win rate, overdue follow-ups by person
- **Companies, contacts and deals:** deal value, rep-chosen confidence, expected close, product, volume, shipping terms, sample and trial tracking
- **Conversation log:** type call notes or paste an email. Stored and shown as plain text only
- **Follow-up reminders** with overdue alerts
- **Roles:** Admin sees everything, Manager sees their team, Rep sees only their own customers
- **People management:** invite by one-time link plus a separate PIN, change roles, deactivate leavers the same day, 90-day access review prompt
- **Privacy tools (admin only):** find, export, erase or delete a person's data
- **Encrypted, self-verifying backups** with retention rules

| Deal page | Rep view (sees only their own deals) |
|---|---|
| ![Deal](docs/images/deal.jpg) | ![Rep view](docs/images/rep-view.jpg) |

## Security and privacy by design

Designed around least privilege and the realities of a small team handling sensitive data. See [SECURITY.md](SECURITY.md) for the threat model and an honest status table.

| Area | What I implemented |
|---|---|
| Sign-in | Salted scrypt password hashing (slow and memory-hard), TOTP two-factor codes (single-use), lockout after 5 failures, rate limiting |
| Passwords | 12 to 128 characters, blocks common, sequential, repeated, keyboard-walk and personal-info passwords |
| Invites | 256-bit random link (only its hash is stored) plus an 8-digit PIN sent by a different channel; 5 wrong PINs destroys the invite |
| Access control | Role scoping enforced in one data layer; records you cannot see return "Not found" |
| Data at rest | 2FA secrets encrypted with AES-256-GCM; encrypted backups; database kept outside the project folder |
| Web hardening | Per-request CSP nonce, no inline styles, frame and sniffing protections, HTTPS-only guard, CSV formula-injection protection |
| Audit | Append-only audit log (enforced by database triggers) that records record numbers, not personal data |
| Privacy | Export and erase tools for data-subject requests; data-minimising notes guidance |
| AI risk | No AI features inside the app, so no prompt injection or data leakage to AI tools from customer data |

## How it was built

I directed this project end to end: gathered requirements from the owner, chose the stack and the security model, wrote the specifications, and reviewed and tested every part. I built it with an AI coding assistant (Claude Code). My work was writing precise, constraint-driven prompts (requirements, threat model, acceptance tests), reviewing what came back, and rejecting or correcting what was wrong. Examples of that review loop:

- Caught a Referrer-Policy setting that silently broke server actions, and fixed it
- Found an HTTPS guard that trusted the wrong address, found through live testing, and fixed it
- Wrote tests that exposed password-rule gaps (keyboard walks, leetspeak plus a year) and closed them
- Verified every flow in a real browser: invite, PIN, QR setup, first sign-in, blocked admin pages, deactivation

I do not claim the AI-generated code is risk-free. That is why the repo has tests, a threat model and a list of known limits.

## Status and honest limits

The system is feature-complete for the agreed scope and tested, and has been handed over to the business, whose owner reviewed it and approved it for use. I security-tested and reviewed it myself, but it has **not** had a third-party security review or a legal privacy review, and I make no compliance claims. Not built yet: CSV import/export, an audit-log viewer page, a settings screen, recovery codes. See [SECURITY.md](SECURITY.md) and [BACKUPS.md](BACKUPS.md).

## About the demo page

The hosted demo in [`docs/index.html`](docs/index.html) is a single static page with **entirely fictional** names, companies and numbers. It has no server and no database. Changes exist only in your open browser tab and disappear when you refresh. It is a preview of the real app's screens and role behavior, not the app itself, so it has no real sign-in or two-factor step.

## Run it locally

Requires Node.js 26 or newer.

```bash
npm install
npm test                 # 152 tests
npm run demo:reset       # fake data, localhost only
npm run demo             # open http://localhost:3000
```

Demo accounts and sign-in codes are printed in the terminal. The real system is set up with `npm run create-admin`, then staff are invited from the People page. See [STAFF-GUIDE.md](STAFF-GUIDE.md) and [BACKUPS.md](BACKUPS.md).

## Repo map

- `src/lib/` data layer, authentication, access control, backups, with a test file beside each module
- `src/app/` pages and server actions
- `scripts/` admin, demo, backup and key tools
- `docs/` the static demo page (served by GitHub Pages)
