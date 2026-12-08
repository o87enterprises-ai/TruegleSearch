# Runs watchdog.ps1 hidden at every logon, and starts it now.   Uninstall:  .\install-startup.ps1 -Remove
param([switch]$Remove)

$name = 'Truegle OSINT'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $name
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
}
# Stopping the task does not always take the children with it.
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match 'watchdog\.ps1|uvicorn app:app|cloudflared.*truegle-osint' -and $_.ProcessId -ne $PID -and $_.Name -match '^(pwsh|powershell|python|cloudflared)' -and $_.CommandLine -notmatch 'install-startup' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
if ($Remove) { 'Removed.'; return }

$shell = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
if (-not $shell) { $shell = (Get-Command powershell).Source }
$user = "$env:USERDOMAIN\$env:USERNAME"
# conhost --headless: no console window at all.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$shell`" -NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\watchdog.ps1`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
# Priority 4 = normal. The default (7) runs below-normal with low memory priority, and on a
# busy machine lookups stalled for minutes and timed out.
$settings = New-ScheduledTaskSettingsSet -Priority 4 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -ErrorAction Stop | Out-Null
Start-ScheduledTask -TaskName $name
"Installed '$name': starts at logon and is running now."
