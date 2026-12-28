param(
    [string]$Sdk = $env:CONNECTIQ_HOME,
    [string]$Key = "$HOME/.garmin-gymtracker/developer_key.der"
)
$ErrorActionPreference = "Stop"
if (!$Sdk) {
    $current = Join-Path $env:APPDATA "Garmin/ConnectIQ/current-sdk.cfg"
    if (Test-Path $current) { $Sdk = (Get-Content $current -Raw).Trim() }
    else { $Sdk = Join-Path $PSScriptRoot "../.runtime/droid/ciq/sdk" }
}
$compiler = Join-Path $Sdk "bin/monkeyc.bat"
if (!(Test-Path $compiler)) { throw "Set CONNECTIQ_HOME to your Connect IQ SDK folder." }
if (!(Test-Path $Key)) { throw "Supply your private Connect IQ developer key with -Key." }
$keyPath = (Resolve-Path $Key).Path
$localJava = Join-Path $PSScriptRoot "../.runtime/droid/jdk-17.0.21.1+2/bin"
$oldPath = $env:Path
Push-Location $PSScriptRoot
try {
    if (Test-Path $localJava) { $env:Path = "$localJava;$oldPath" }
    New-Item -ItemType Directory -Force build | Out-Null
    & $compiler -f monkey.jungle -d venu -o build/GymTracker.prg -y $keyPath -w
    if ($LASTEXITCODE -ne 0) { throw "Venu build failed. Check the Venu device profile in Garmin SDK Manager." }
    Get-Item build/GymTracker.prg
} finally {
    $env:Path = $oldPath
    Pop-Location
}
