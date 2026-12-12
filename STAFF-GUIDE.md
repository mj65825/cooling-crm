# Cooling CRM: Staff Guide

For everyone who uses the CRM, and for anyone who has to explain it to a customer or a colleague.
Plain language, no technical knowledge needed. Parts marked **Admin** are for the person who looks after the system.

---

## 1. What this is, in thirty seconds

A CRM is a **shared notebook for selling**. Instead of customer details and deal progress being scattered across
spreadsheets, emails and memories, everything about every customer and every possible sale is in one place that
the whole team can see (the parts they are allowed to see).

It answers four questions:

1. **Who** are we selling to? (companies and the people who work there)
2. **What** are we trying to sell, and how far along is it? (deals and stages)
3. **What was said?** (the conversation log)
4. **What must happen next, and by when?** (follow-up reminders)

And it turns that into one picture of the pipeline: how much could we sell, how likely is it, and who is behind.

**What makes this one different:** it was built for selling data center cooling liquids. It has fields for
product, volume in litres, shipping terms, sample shipments and trial results. It handles many currencies side by side.
It is free to run, and the customer data stays on a computer the business owns.

---

## 2. Quick start

### Your first sign-in (once)

You receive **two things from your administrator, through two different channels**:

- a **link** (for example by email), and
- an **8-digit PIN** (for example by phone call or a different messaging app).

Why two? If someone steals the link, it is useless without the PIN. So do not send both in the same message.

1. Open the link. Type the **PIN**, then choose a **password** (at least 12 characters; a short sentence works well).
2. The next screen shows a **QR code**. On your phone, open an authenticator app and scan it:
   - **Microsoft Authenticator:** tap **+**, choose **Other account**, scan the code.
   - **Google Authenticator / Authy / 1Password:** tap **+**, choose **Scan a QR code**.
   - Cannot scan (for example you are on the same phone)? Open **"Cannot scan? Type the key instead"** and type the key into the app.
3. The app now shows a **6-digit number that changes every 30 seconds**. Type the current number into the page and finish.
4. Do **not** screenshot or share the QR code or key. They are private to you, and they are only shown once.

### Every day

Go to the CRM address your administrator gave you. Enter **email, password, and the 6-digit code** from your phone app.
You stay signed in for about 8 hours.

### Choosing a password

The rules follow current security guidance (NIST SP 800-63B): **length matters more than tricks**.

- **At least 12 characters**, up to 128. A **sentence of several random words** is easiest to remember and hard to guess:
  `purple tractor sings loudly at noon`. You do **not** need capitals or symbols.
- The page refuses: runs like `1234` or `abcd`, keyboard patterns like `qwerty` or `1qaz2wsx`, repeated characters or repeated
  chunks, very common passwords (`Password1!`, `Welcome2026`, `P@ssw0rd`), and anything containing **your name or email name**.
  It tells you why, so you can change it.
- **Saving it in your browser is fine** on your own computer: Chrome, Edge and Safari will offer to save your email and password and can
  even suggest a strong one. A password manager (Bitwarden, 1Password) is better. **Never save it on a shared or public computer.**
  The 6-digit phone code is never saved, because it must come from your phone.
- If someone steals your password they still cannot get in without your phone, but treat it as private all the same.

### Sign-in problems

| What you see | What to do |
|---|---|
| "Email, password or code is incorrect" | Wait for the **next** code in your phone app (each code works once) and try again. Check your phone's clock is set to automatic. |
| "Account temporarily locked" | Five wrong tries lock the account for 15 minutes. Wait, then try again. |
| "The invite link or PIN is not valid" | Check the PIN. Five wrong PINs cancel the invite: ask your administrator for a new one. |
| "Insecure connection blocked" | You used an address starting with `http://`. Ask for the secure `https://` address. |
| Lost or replaced phone | Tell your administrator at once. They reset your access and send a new link and PIN. |

---

## 3. Where do I click?

The top bar has **Pipeline, Companies, Deals** (and **Privacy** for admins), your name, and **Sign out**.

| I want to... | Go to |
|---|---|
| See how the whole pipeline is doing | **Pipeline** (the home page) |
| See what is overdue and tick it off | **Pipeline**, then **Mark done** beside a reminder |
| Add a new customer | **Companies**, then **Add a company** |
| Add a person at a customer | **Companies**, open the company, **Add a contact** |
| Start a new sales opportunity | **Companies**, open the company, **Add a deal** |
| See every deal, or only one stage | **Deals**, then the stage buttons across the top |
| Change a deal's stage, value, confidence or dates | Open the deal, **Edit deal** |
| Record a call, meeting, or paste an email | Open the deal, **Conversation log**, choose the type, type or paste, **Add to log** |
| Set a reminder | Open the deal, **Follow-ups**, pick a date and what to do, **Add reminder** |
| Handle a "tell me what you hold about me" request (admin) | **Privacy** |
| Invite, change or remove a person (admin) | **People** |

---

## 4. Who can see what

| Role | Sees |
|---|---|
| **Rep** | Only their own companies, contacts, deals and reminders. |
| **Manager** | Their own, plus everyone on their team. Also sees who has overdue reminders. |
| **Admin** | Everything. Only admins have the **Privacy** tool and can delete records. |

If you try to open something you are not allowed to see, the page says **"Not found"**. This is deliberate: it does not even
reveal that the record exists.

**Everything is owned by the company's owner.** The contacts, deals and reminders of a company belong to the same person.
If a manager adds a note to a rep's deal, the rep sees it.

---

## 5. Using it well

### Choosing a confidence percentage
Confidence is **your own honest estimate**, 0 to 100%, that the deal will close. The dashboard multiplies value by confidence
to give a more realistic forecast ("weighted pipeline"). Rough starting points (your judgment overrides these):

| Stage | Typical confidence |
|---|---|
| Lead | 5 to 15% |
| Qualified | 20 to 30% |
| Sample / Trial | 35 to 55% |
| Quote | 50 to 65% |
| Negotiation | 70 to 90% |
| Won / Lost | 100% / 0% |

Be honest rather than optimistic. A forecast built on wishful numbers helps nobody. Managers can see your won-versus-lost record over time.

### The conversation log
- Type what was said, or **paste the whole email**. There is no automatic email connection, so copy and paste is how emails get in.
- Phone calls and meetings are typed in by hand, right after, while you remember.
- Write **business facts**: needs, objections, prices discussed, next steps.
- **Do not record** health, religion, political views, ID or passport numbers, bank or card details, or other sensitive personal information.

### Reminders
Every deal in motion should have a next reminder. If it has none, it is probably stalling. Check **Overdue follow-ups** on the home page each morning.

### Currencies
Every deal has its own currency. Totals are shown **per currency and never added together** (rupees, dollars and euros are not mixed).
Type the three-letter code: USD, INR, EUR, AED, SGD.

### Shipping terms (Incoterms)
The "Shipping terms" field uses the standard codes (for example **DAP**: the seller delivers to the customer's site, the
customer clears import; **FOB**, **EXW**, **DDP**...). If unsure, ask your logistics contact.

---

## 6. Rules everyone must follow

1. **Your account is yours.** Never share your password or phone codes, and never sign in as someone else.
2. **Never paste customer data or prices into ChatGPT or any other public AI tool**, or any website. That sends confidential information to a third party.
3. **Never forward, screenshot or print customer lists** outside the business without permission.
4. **Sign out on shared computers.** Use the CRM only on the address you were given.
5. **Report immediately**: a lost phone, a suspicious message asking for your code, or an account that is acting strangely. Do not wait.
6. **Nobody legitimate will ever ask you for your 6-digit code.** Not the administrator, not the developer.

---

## 7. For the administrator

### Routine checks

| When | What |
|---|---|
| Daily | Glance at the Pipeline page. Nothing needed if it loads and numbers look normal. |
| Weekly | Open the backup folder: is there a new backup from the last day or two? |
| Monthly | **Restore drill**: `npm run backup:verify -- <newest backup file>`. It must say "Backup is good". Write the date in a log. |
| Monthly | Review who has access. Anyone who has left must be deactivated the same day. |
| When asked | Handle a privacy request (see below). |
| Quarterly | Update the software and re-run the tests (ask your developer). |

Full instructions for backups, the passphrase and the secret key file are in **BACKUPS.md**. Keep the backup passphrase and the key
file in a safe place, separate from each other and from the backups.

### A customer asks "what do you hold about me?" or "delete me"
Open **Privacy**. The page lists four steps. In short: confirm who they are, search for them, **download their data** and send it to them,
or **erase** them (tick the box to also blank their name, email and phone inside notes). Read the notes the page lists, because a first name
on its own is not found automatically. Old backups keep the data until they are deleted (about 60 days).

### Adding and removing people: the **People** tab

Open **People** in the top bar. Everything below is admin-only and recorded in the audit log.

| I want to... | Do this |
|---|---|
| **Invite a new person** | Fill in **Invite someone** (name, email, role, team) and click **Create invite**. A card shows the **link** and an 8-digit **PIN** with copy buttons. Send the **link** by email or chat (the **Open in my email program** button writes the email for you, link only) and give the **PIN** by a **different** channel, such as a phone call. **They are shown only once.** |
| Give someone a different role | Open their **Manage** panel, choose the role and team, click **Change role**. To make someone an admin you must also type the word ADMIN. It takes effect immediately. |
| Help someone who lost their phone or password | **Manage**, then **Reset access**. They are signed out, their old password and phone are removed, and you get a new link and PIN for them. |
| Remove someone who left | **Manage**, then **Deactivate**, the same day. They are signed out at once. Their records stay. |
| Bring someone back | Open their **Manage** panel and click **Reactivate**. They start again with new credentials; the old password and phone are not restored. |
| Add a team | **Teams** box at the bottom. Needed before inviting a manager. |

**Least privilege, in practice**
- The invite form starts at **Rep**, the lowest role. Raise a role only when the job needs it.
- **Keep to two admins**: one spare in case one loses their phone. The page counts them for you.
- **Admins should do their everyday selling from a normal Rep account.** Use the admin account only for administration.
- **Nobody can change their own role, reset their own access, or deactivate themselves.** Ask the other admin.
- Every **90 days**, read the list and click **I have reviewed the list**. The page shows how long ago that was and warns when it is overdue. It
  also flags anyone who has **never signed in** or has been **quiet for over 60 days**: do they still need access?

**The invite command** (`npm run create-admin`) is only for creating the very first administrator when the system is installed. Do not use
it for staff.

### Things only a developer should change
Anything in the code, database upgrades, the login system, and the security settings. Use the tests (`npm test`) before and after any change.

---

## 8. Explaining it to a customer (or to yourself)

### The short pitch
"We built a sales-tracking system for cooling-liquid companies. Every customer, every deal, every conversation and every follow-up
is in one place. You see the real pipeline in your own currencies, who is behind, and what is likely to close, without spreadsheets.
It runs on your own computer, so your customer data does not sit with a third party, and the software itself costs nothing."

### Who it suits
- Small sales teams (roughly 3 to 10 people) selling high-value, long-cycle, technical products to a limited number of customers.
- Teams selling in several currencies and countries.
- Businesses that handle sensitive customer and pricing data and want it under their own control.
- Businesses that currently live in spreadsheets and email.

### Questions to ask them
How many people sell? How many customers? What are your stages from first contact to order? What currencies? What do you track that
a spreadsheet cannot (samples, trials, volumes, delivery terms)? Who would look after the system?

### How to demonstrate
Follow **DEMO-GUIDE.md**: a 10-minute walkthrough with fake data, built to be followed in order.

### Honest answers to the hard questions

| They ask | A truthful answer |
|---|---|
| "Is it secure?" | "It uses a password plus a phone code, strict permissions so each person sees only what they should, a log of every change, encryption of backups and of the stored login secrets, and it refuses insecure connections. No system is unhackable, and we recommend an independent security review before it holds real customer data." |
| "Is it GDPR / privacy-law compliant?" | "No software can be 'compliant' by itself. It includes tools that help you comply: access controls, an audit log, data export and erasure on request. You are still responsible for your privacy notice, your legal basis, how long you keep data, and a breach plan. We recommend a qualified privacy adviser checks your setup." |
| "Why not HubSpot or Zoho?" | "Those are good products. Choose them if you want someone else to run everything. This is built for your specific products, costs nothing to license, and keeps your data on your own machine. The trade-off is that your business owns the upkeep." |
| "What happens if it breaks or the computer dies?" | "Encrypted backups are made automatically and tested. A restore on a new computer is a documented procedure." |
| "Who looks after it?" | "A named person in your business, with a developer on call for changes." |
| "Does it connect to email, phone, or accounting?" | "Not at the moment. Emails are pasted in, calls are typed in, and there is no invoicing. This keeps it simple and keeps your data from flowing to other services." |
| "Can I use it on my phone?" | "The pages adapt to a phone screen. It is reached over the business's private secure connection, not the open internet." |
| "Can it use AI?" | "No AI reads your data. That is deliberate. It means no customer information is sent to an AI company." |
| "Can you guarantee it will never be hacked?" | "No honest person can. We reduce the risk, limit the damage, log what happens, and plan for a breach." |

### What not to say
- Do not say it is "certified", "fully compliant", "unhackable", or "enterprise grade".
- Do not promise features that are not there (see Section 9).
- Do not show real customer data in a demo. Use the demo with fake data.

---

## 9. What it does not do (yet)

Be upfront about these.

- No automatic email or phone integration (paste and type instead).
- No call recording or transcription.
- No invoices, quotes or contract generation.
- No customer login or customer-facing portal.
- No screen yet for changing the time zone or number style, or for **viewing the audit log** (it is recorded but has no page).
- Records of someone who left are not yet reassigned from a screen (a reassign function exists in the code but has no button).
- No spreadsheet **import** or **CSV export** yet.
- No one-time **recovery codes** for a lost phone (an admin reset is the way back).
- Not yet reviewed by an independent security professional.

---

## 10. Frequently asked questions

**Where is our data stored?**
In one database file on the computer that runs the CRM, in a folder outside the program folder. It is not on a cloud service.

**Who can see my deals?**
You, your manager (if the deal is on their team), and admins. Nobody else.

**I made a mistake on a deal. Can I fix it?**
Yes: open the deal and **Edit deal**. Only an admin can delete a deal or a company. Every change is recorded in a log.

**Can I delete a contact?**
Not yourself. An admin can erase a contact through **Privacy**. Mention it to your administrator.

**Two of us edit the same deal at once. What happens?**
The last person to click Save wins: their version of the deal form replaces the earlier one, so check the deal before editing it. Notes and reminders are added separately and are never overwritten.

**What if I forget my password?**
Ask your administrator to reset your access. You will get a new link and a new PIN.

**What if I lose my phone?**
Tell your administrator immediately. They reset your access; the old phone then stops working for the CRM.

**Why does my code not work?**
Each code works **once** and lasts 30 seconds. Wait for a fresh one. Make sure your phone's date and time are set to automatic.

**Can I use two phones?**
Not at the moment. One account has one authenticator. Ask for a reset if you change phones.

**Why does it say "Not found" for a page I was sent?**
Either it does not exist or it belongs to someone else. They look the same on purpose.

**Why are my totals shown in several currencies?**
Because adding rupees to dollars would give a meaningless number. Each currency is totalled separately.

**What does "weighted" mean?**
Deal value multiplied by the confidence you chose. A 1,000,000 deal at 30% counts as 300,000.

**Can I import my existing spreadsheet?**
Not yet. Ask your developer; an import tool is planned. Until then, add customers by hand.

**Can I export a list to Excel?**
Not yet. A safe CSV export is planned (it will protect against spreadsheet formulas hidden in customer names).

**Does it send emails or text messages?**
No. It never contacts anyone by itself.

**Does it work in other time zones?**
Yes, it works anywhere. "Overdue" is decided by one business time zone chosen for the whole company (India by default).

**Who do I call when something is wrong?**
Your administrator first. For software faults, the developer. Put both names and numbers here: ________________

**Is it okay to use ChatGPT to write an email to a customer?**
Do not paste customer details, prices or notes into it. Write generically, then add the details yourself in your own email program.

**A customer wants us to delete everything about them.**
Tell the administrator. They use the **Privacy** page (Section 7) and tell the customer what was done.

**What happens when someone leaves the company?**
The administrator deactivates their account the same day. Their records stay and can be reassigned to someone else.

---

## 11. Glossary

| Word | Meaning |
|---|---|
| **CRM** | Customer relationship management: the shared notebook for customers and deals. |
| **Pipeline** | All your open deals, laid out by stage. |
| **Stage** | Where a deal is: Lead, Qualified, Sample / Trial, Quote, Negotiation, Won or Lost. |
| **Confidence** | Your estimate, 0 to 100%, that a deal will close. |
| **Weighted pipeline** | Value times confidence, added up: the realistic forecast. |
| **Follow-up** | A dated reminder to do something on a deal. |
| **Overdue** | A reminder whose date has passed and that was not marked done. |
| **Contact role** | A person's part in the purchase: engineering, procurement, or decision maker. |
| **Incoterm** | A standard code for who handles shipping and import (DAP, FOB, EXW...). |
| **Two-factor (2FA)** | A second proof it is you: a code from your phone, besides your password. |
| **Authenticator app** | The phone app (such as Microsoft Authenticator) that shows the 6-digit code. |
| **Invite PIN** | The 8-digit number, sent separately from the link, needed to accept an invitation. |
| **Audit log** | A permanent record of who changed what and when. It cannot be edited. |
| **Backup** | An encrypted copy of all the data, kept elsewhere, for emergencies. |
| **Privacy request** | A person asking what you hold about them, or asking you to delete it. |

---

*Keep this guide with the other documents: DEMO-GUIDE.md (how to present), BACKUPS.md (backups and the key file), SECURITY.md (what protects the system and what does not).*
