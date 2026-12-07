# Starts the OSINT service and its Cloudflare tunnel. Keep this window open; Ctrl+C stops both.
# Fixed address https://osint.truegle.info (tunnel truegle-osint):  .\start.ps1
# With -Tunnel '' a quick tunnel is used and its https://*.trycloudflare.com address changes every run.
param([string]$Tunnel = 'truegle-osint')

Set-Location $PSScriptRoot
if (-not (Test-Path .token)) {
  $bytes = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
  [Convert]::ToHexString($bytes).ToLower() | Set-Content .token -NoNewline
}
$env:OSINT_SERVICE_TOKEN = (Get-Content .token -Raw).Trim()
$env:PATH = "$PSScriptRoot\.venv\Scripts;$env:PATH"
$env:PYTHONUTF8 = '1'

$api = Start-Process .\.venv\Scripts\python.exe -ArgumentList '-m uvicorn app:app --host 127.0.0.1 --port 7860 --no-access-log' -PassThru -NoNewWindow
try {
  $cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
  if (-not $cf) { $cf = "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe" }
  if ($Tunnel) { & $cf tunnel run --url http://127.0.0.1:7860 $Tunnel }
  else { & $cf tunnel --url http://127.0.0.1:7860 }
}
# /T: the venv python.exe is a launcher; the real server is its child.
finally { taskkill /PID $api.Id /T /F 2>$null | Out-Null }
