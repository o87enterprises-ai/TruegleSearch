# Windows twin of build-apk.sh, for machines where Git Bash cannot fork. $0, no GitHub Actions.
#   apps\android\build-apk.ps1          -> debug-signed truegle.apk at the repo root
#   apps\android\build-apk.ps1 -Sign    -> release-signed (asks for the keystore password)
# Needs: JDK 21 (JAVA_HOME), Node 22, Android SDK 35.
param([switch]$Sign, [string]$Keystore = "$HOME\truegle-release.jks")
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
function Invoke-Step([scriptblock]$cmd) { & $cmd; if ($LASTEXITCODE) { throw "failed (exit $LASTEXITCODE): $cmd" } }

if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$tools = "$env:ANDROID_HOME\build-tools\35.0.0"
if (-not (Test-Path "$tools\aapt2.exe")) { throw "Android SDK build-tools 35.0.0 not found in $env:ANDROID_HOME" }

$oldLocation = Get-Location
try {
    if ($Sign) {
        if (-not (Test-Path $Keystore)) { throw "No keystore at $Keystore" }
        $env:TRUEGLE_KEYSTORE = $Keystore
        $env:TRUEGLE_KEY_ALIAS = 'truegle'
        $env:TRUEGLE_KEYSTORE_PASSWORD = Read-Host 'Keystore password' -MaskInput
        $env:TRUEGLE_KEY_PASSWORD = $env:TRUEGLE_KEYSTORE_PASSWORD
    } else {
        Remove-Item Env:TRUEGLE_KEYSTORE -ErrorAction SilentlyContinue
    }

    Set-Location $root
    # --ignore-scripts: the backend's better-sqlite3 does not compile on newer Node, and the APK needs none of it
    if (-not (Test-Path node_modules\.bin\vite.cmd)) { Invoke-Step { npm ci --ignore-scripts --no-audit --no-fund } }
    Invoke-Step { npm --prefix apps/frontend run build }
    if (-not (Test-Path apps/android/node_modules)) { Invoke-Step { npm --prefix apps/android install --no-audit --no-fund } }
    Set-Location apps/android
    Invoke-Step { .\node_modules\.bin\cap.cmd sync android }

    Set-Location android
    $variant = if ($Sign) { 'release' } else { 'debug' }
    Invoke-Step { .\gradlew.bat "assemble$variant" --no-daemon }
    Copy-Item "app\build\outputs\apk\$variant\app-$variant.apk" "$root\truegle.apk" -Force

    # Same TV checks as build-apk.sh
    Set-Location $root
    git checkout -- apps/android/android/capacitor.settings.gradle 2>$null
    Remove-Item apps/android/package-lock.json -ErrorAction SilentlyContinue
    $badging = & "$tools\aapt2.exe" dump badging truegle.apk
    if (-not ($badging -match '^leanback-launchable-activity')) { throw 'FAIL: no TV launcher entry' }
    $bad = $badging -match "^\s*uses-(implied-)?feature: name='android\.hardware\.(touchscreen|faketouch|location|location\.gps|location\.network|bluetooth|camera|telephony)'"
    if ($bad) { throw "FAIL: hardware a TV may lack is marked required: $bad" }
    if ($Sign) { Invoke-Step { & "$tools\apksigner.bat" verify --print-certs truegle.apk } }
    Write-Host "OK: $root\truegle.apk ($variant), TV checks passed"
} finally {
    Remove-Item Env:TRUEGLE_KEYSTORE_PASSWORD, Env:TRUEGLE_KEY_PASSWORD -ErrorAction SilentlyContinue
    Set-Location $oldLocation
}
