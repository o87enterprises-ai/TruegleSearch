# Keeps the OSINT service and its tunnel running in the background, restarting either one if it dies.
# Shows one error popup if https://osint.truegle.info can't be reached while Wi-Fi is connected.
# Installed to run at logon by install-startup.ps1. Log: watchdog.log in this folder.
param(
  [string]$Tunnel = 'truegle-osint',
  [string]$PublicUrl = 'https://osint.truegle.info/health',
  [int]$IntervalSeconds = 30,
  [int]$FailuresBeforeAlert = 4
)

$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot

# Only one watchdog at a time.
$created = $false
$mutex = [System.Threading.Mutex]::new($true, 'TruegleOsintWatchdog', [ref]$created)
if (-not $created) { exit 0 }

$log = Join-Path $PSScriptRoot 'watchdog.log'
function Write-Log([string]$Text) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) { Move-Item $log "$log.old" -Force }
  Add-Content $log "$(Get-Date -Format 's') $Text"
}

function Show-Error([string]$Text) {
  # Separate process so the dialog never blocks the watchdog.
  $code = "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('$($Text -replace "'", "''")', 'Truegle OSINT', 'OK', 'Error') | Out-Null"
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))
  Start-Process powershell.exe -ArgumentList '-NoProfile', '-EncodedCommand', $enc -WindowStyle Hidden
}

function Test-Wifi {
  [bool](Get-NetAdapter -Physical -ErrorAction SilentlyContinue |
    Where-Object { $_.Status -eq 'Up' -and $_.PhysicalMediaType -match '802\.11' })
}

function Test-Url([string]$Url) {
  try { return (Invoke-RestMethod $Url -TimeoutSec 15).ok -eq $true } catch { return $false }
}

function Stop-Tree($Process) {
  if ($Process -and -not $Process.HasExited) { taskkill /PID $Process.Id /T /F 2>$null | Out-Null }
}

if (-not (Test-Path .token)) {
  $bytes = [byte[]]::new(32); [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $_.ToString('x2') }) | Set-Content .token -NoNewline
}
$env:OSINT_SERVICE_TOKEN = (Get-Content .token -Raw).Trim()
$env:PATH = "$PSScriptRoot\.venv\Scripts;$env:PATH"
$env:PYTHONUTF8 = '1'

$cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cf) { $cf = "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe" }

$api = $null; $tun = $null; $failures = 0; $alerted = $false
Write-Log 'watchdog started'
try {
  while ($true) {
    if (-not $api -or $api.HasExited) {
      Write-Log 'starting service'
      $api = Start-Process "$PSScriptRoot\.venv\Scripts\python.exe" -ArgumentList '-m uvicorn app:app --host 127.0.0.1 --port 7860 --no-access-log' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    }
    if (-not $tun -or $tun.HasExited) {
      Write-Log 'starting tunnel'
      $tun = Start-Process $cf -ArgumentList "tunnel --logfile `"$PSScriptRoot\tunnel.log`" --loglevel warn run --url http://127.0.0.1:7860 $Tunnel" -WindowStyle Hidden -PassThru
    }

    Start-Sleep -Seconds $IntervalSeconds

    $local = Test-Url 'http://127.0.0.1:7860/health'
    if ($local -and (Test-Url $PublicUrl)) {
      if ($failures) { Write-Log 'connected again' }
      $failures = 0; $alerted = $false
      continue
    }

    # Offline with no Wi-Fi is expected: stay quiet and don't count it.
    if (-not (Test-Wifi)) { $failures = 0; continue }

    $failures++
    Write-Log "check failed ($failures): service=$local"
    if ($failures -ge $FailuresBeforeAlert -and -not $alerted) {
      $alerted = $true
      $what = if ($local) { 'The service is running but the tunnel cannot connect.' } else { 'The OSINT service is not starting.' }
      Show-Error "Deep scan is offline although Wi-Fi is connected. $what Details: $log"
      # Fresh processes on the next pass.
      Stop-Tree $api; Stop-Tree $tun
    }
  }
}
finally {
  Stop-Tree $api; Stop-Tree $tun
  Write-Log 'watchdog stopped'
}
