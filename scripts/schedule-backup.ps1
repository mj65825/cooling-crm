# Creates a daily Windows scheduled task that runs `npm run backup`.
# Run it ONCE, on the computer that hosts the CRM, as the user who owns the data.
#   powershell -ExecutionPolicy Bypass -File scripts\schedule-backup.ps1 -Time 02:00
# Needs CRM_BACKUP_DIR and CRM_BACKUP_PASSPHRASE (or CRM_BACKUP_PASSPHRASE_FILE) set as User
# environment variables first. See BACKUPS.md. Remove later with:
#   Unregister-ScheduledTask -TaskName "Cooling CRM daily backup" -Confirm:$false
param(
  [string]$Time = "02:00",
  [string]$TaskName = "Cooling CRM daily backup"
)

$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $env:USERPROFILE "CoolingCRM-data"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "backup.log"

foreach ($v in "CRM_BACKUP_DIR") {
  if (-not [Environment]::GetEnvironmentVariable($v, "User")) { throw "Set $v first (see BACKUPS.md)." }
}
if (-not ([Environment]::GetEnvironmentVariable("CRM_BACKUP_PASSPHRASE", "User") -or
          [Environment]::GetEnvironmentVariable("CRM_BACKUP_PASSPHRASE_FILE", "User"))) {
  throw "Set CRM_BACKUP_PASSPHRASE or CRM_BACKUP_PASSPHRASE_FILE first (see BACKUPS.md)."
}

$command = "cd /d `"$project`" && echo ==== %date% %time% >> `"$log`" && npm run backup >> `"$log`" 2>&1"
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c $command"
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "Encrypted daily backup of the Cooling CRM database" -Force | Out-Null

Write-Host "Scheduled '$TaskName' every day at $Time."
Write-Host "Log file: $log"
Write-Host "Test it now with:  Start-ScheduledTask -TaskName '$TaskName'"
