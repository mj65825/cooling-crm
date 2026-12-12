# Backups: keeping the business's data safe

The CRM keeps everything in **one file** (the database). If that file is lost (dead disk, stolen
laptop, ransomware, a mistake), the business loses its customer records. A backup is a copy kept
somewhere else. Only a backup that has been **tested** counts.

## How it works

- Each backup is a complete copy of the database, taken safely **while the CRM is running**.
- It is **encrypted** with a passphrase, because it holds customer data. If a USB stick is lost or a
  cloud account is hacked, nobody can read the backup without the passphrase.
- Right after it is made, the tool **opens it again and checks it** against the live data. If the
  check fails, it says so instead of pretending all is well.
- A small `.sha256` file sits beside each backup so later damage or tampering is detected.
- Old backups are deleted after **60 days** (you can change this). This matters for privacy: a customer
  who asked to be erased still exists inside old backups until those are deleted.

> **THE PASSPHRASE IS THE KEY.** Without it, nobody (not the developer, not anyone) can open a backup.
> Write it down and keep it somewhere safe that is NOT the same place as the backups
> (for example a password manager and a printed copy in a locked drawer). Give it to two trusted people.

## One-time setup

1. Choose where backups go. Use a place **outside this computer**: a USB drive that is kept elsewhere, or a
   cloud folder that syncs (OneDrive, Google Drive). Because backups are encrypted, a cloud folder is fine.
   Never inside the project folder, never next to the database.
2. Pick a long passphrase (at least 12 characters; a sentence of four or five random words is good).
3. Set these in PowerShell (replace the values):

```powershell
[Environment]::SetEnvironmentVariable("CRM_BACKUP_DIR", "D:\CRM-Backups", "User")
[Environment]::SetEnvironmentVariable("CRM_BACKUP_PASSPHRASE", "your long secret passphrase here", "User")
```

   (The passphrase is then stored in that Windows user account. Anyone who can sign in to that account can read it,
   so use a private account with a password. A stricter option is a passphrase file: see `CRM_BACKUP_PASSPHRASE_FILE`
   in `scripts/backup.ts`.)
4. Close and reopen PowerShell, go to the project folder, and make the first backup:

```powershell
npm run backup
```

   You should see "Backup created and checked". Look in your backup folder: there is a `.crmbak` file and a `.sha256` file.

## Make it automatic (daily)

Run once, as the person whose PC hosts the CRM (it creates a Windows scheduled task at 2:00 am):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\schedule-backup.ps1 -Time 02:00
```

The task runs whenever the PC is on; if the PC was off at 2:00 am it runs at the next start. Results are
written to `CoolingCRM-data\backup.log` in the home folder.

## Check that it is really working (do this)

- **Every week:** open the backup folder and check there is a file from the last day or two.
- **Every month: the restore drill.** Pick the newest backup and run:

```powershell
npm run backup:verify -- "D:\CRM-Backups\crm-backup-20261210T020000Z.crmbak"
```

  It decrypts the backup, checks its integrity and the counts of customers and deals, and does **not touch** the
  live data. If it says "Backup is good", you could restore from it. Write the date in a log.

## If something goes wrong: restoring

1. **Stop the CRM** (close the window running it, or stop the service).
2. Run (use your newest good backup):

```powershell
npm run backup:restore -- "D:\CRM-Backups\crm-backup-20261210T020000Z.crmbak"
```

3. It checks the backup first and refuses a damaged one. It keeps the replaced database next to the new one as
   `crm.db.before-restore-<time>`, so even a restore can be undone.
4. Start the CRM and look at the data. Anything entered after that backup was taken has to be re-entered.

**On a new computer:** install the CRM, set `CRM_DB_PATH` if needed, and run the same restore command. It works on an
empty machine.

## Where the live database is

By default in `CoolingCRM-data\crm.db` in the home folder, deliberately **outside the project folder**, so customer data
is not part of the code, is not in OneDrive's Desktop sync, and is not seen by any AI tool pointed at the code.
Do not move it into the project folder. Set `CRM_DB_PATH` only if there is a reason.

## Rules of thumb

- Keep at least **two places**: one at the office, one elsewhere (cloud folder or a USB drive kept offsite).
- A backup you have never tested is a hope, not a backup.
- After a privacy erasure request, remember old backups still hold the data until they age out.
- Disk encryption (BitLocker) on the CRM computer is still needed: the live database itself is not encrypted.

## The secret key file (very important)

The CRM encrypts each user's 2FA secret inside the database with a **key stored in a separate file**
(`CRM_SECRET_KEY_FILE`; create it once with `npm run secrets:generate-key -- <file>`, see SECURITY.md).

- **Back this file up** in the same safe place as the backup passphrase, and **never** inside the backup folder or next to the database.
- A backup restored on a new computer needs **both**: the backup passphrase and this key file.
- If the key file is lost, backups still restore, but nobody's 2FA works until an admin re-enrols every user.
- Never email it, never put it in the project folder, never paste it into an AI tool.
