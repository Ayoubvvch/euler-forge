param(
    [int]$WaitPid = 0,
    [string]$Repo = "Ayoubvvch/euler-forge",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ExePath = Join-Path $AppDir "EulerForge.exe"
$VersionFile = Join-Path $AppDir "version.txt"

function Write-Info([string]$msg) { Write-Host "[Euler Forge] $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "[Euler Forge] $msg" -ForegroundColor Green }
function Write-Warn([string]$msg) { Write-Host "[Euler Forge] $msg" -ForegroundColor Yellow }

function Parse-SemVer([string]$raw) {
    $clean = ($raw -replace '^v', '' -replace '[^0-9\.]', '').Trim('.')
    $parts = $clean.Split('.')
    while ($parts.Count -lt 3) { $parts += '0' }
    return [version]("$($parts[0]).$($parts[1]).$($parts[2])")
}

Write-Info "Checking latest release on GitHub ($Repo)..."
$Headers = @{
    "User-Agent" = "EulerForge-PortableUpdater/1.0"
    "Accept"     = "application/vnd.github+json"
}

try {
    $Release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers $Headers -TimeoutSec 20
} catch {
    Write-Warn "Could not reach GitHub Releases API: $($_.Exception.Message)"
    exit 1
}

$LatestTag = [string]$Release.tag_name
$LatestVer = Parse-SemVer $LatestTag
$CurrentVer = [version]"0.0.0"

if (Test-Path $VersionFile) {
    try {
        $CurrentVer = Parse-SemVer (Get-Content $VersionFile -Raw)
    } catch {
        $CurrentVer = [version]"0.0.0"
    }
} elseif (Test-Path $ExePath) {
    try {
        $fv = (Get-Item $ExePath).VersionInfo.ProductVersion
        if ($fv) { $CurrentVer = Parse-SemVer $fv }
    } catch {}
}

Write-Info "Installed: v$CurrentVer | Latest: v$LatestVer ($LatestTag)"

if (-not $Force -and $LatestVer -le $CurrentVer) {
    Write-Ok "Already up to date!"
    if ($WaitPid -gt 0 -and (Test-Path $ExePath)) {
        Start-Process -FilePath $ExePath -WorkingDirectory $AppDir | Out-Null
    }
    exit 0
}

$Asset = $Release.assets | Where-Object { $_.name -eq "Euler-Forge-Portable-win64.zip" } | Select-Object -First 1
if (-not $Asset) {
    Write-Warn "Portable ZIP asset not found in release $LatestTag."
    exit 2
}

if ($WaitPid -gt 0) {
    Write-Info "Waiting for Euler Forge (PID $WaitPid) to close..."
    for ($i = 0; $i -lt 40; $i++) {
        $p = Get-Process -Id $WaitPid -ErrorAction SilentlyContinue
        if (-not $p) { break }
        Start-Sleep -Milliseconds 300
    }
}

# Also wait briefly if EulerForge.exe or euler-cas.exe is still locking files
foreach ($procName in @("EulerForge", "euler-cas")) {
    $running = Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($AppDir, [StringComparison]::OrdinalIgnoreCase) }
    if ($running) {
        Write-Info "Closing running $procName..."
        $running | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 600
    }
}

$TempRoot = Join-Path $env:TEMP ("euler-forge-update-" + [guid]::NewGuid().ToString("N"))
$ZipPath = Join-Path $TempRoot "Euler-Forge-Portable-win64.zip"
$ExtractDir = Join-Path $TempRoot "extracted"
$BackupDir = Join-Path $TempRoot "backup"

try {
    New-Item -ItemType Directory -Force -Path $TempRoot, $ExtractDir, $BackupDir | Out-Null
    Write-Info "Downloading $($Asset.name) ($([math]::Round($Asset.size / 1MB, 2)) MB)..."
    Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $ZipPath -Headers $Headers -UseBasicParsing

    Write-Info "Extracting archive..."
    Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force

    $NewExe = Join-Path $ExtractDir "EulerForge.exe"
    $NewCas = Join-Path $ExtractDir "resources\cas-engine\euler-cas.exe"
    if (-not (Test-Path $NewExe) -or -not (Test-Path $NewCas)) {
        throw "Downloaded archive is missing EulerForge.exe or resources\cas-engine\euler-cas.exe"
    }

    Write-Info "Backing up current binaries..."
    if (Test-Path $ExePath) { Copy-Item $ExePath (Join-Path $BackupDir "EulerForge.exe") -Force }
    $CurRes = Join-Path $AppDir "resources\cas-engine"
    if (Test-Path $CurRes) {
        Copy-Item -Recurse -Force $CurRes (Join-Path $BackupDir "cas-engine")
    }

    Write-Info "Installing v$LatestVer..."
    Copy-Item $NewExe $ExePath -Force

    $NewDll = Join-Path $ExtractDir "WebView2Loader.dll"
    if (Test-Path $NewDll) {
        Copy-Item $NewDll (Join-Path $AppDir "WebView2Loader.dll") -Force
    }

    $TargetRes = Join-Path $AppDir "resources\cas-engine"
    if (Test-Path $TargetRes) { Remove-Item -Recurse -Force $TargetRes }
    New-Item -ItemType Directory -Force -Path (Join-Path $AppDir "resources") | Out-Null
    Copy-Item -Recurse -Force (Join-Path $ExtractDir "resources\cas-engine") $TargetRes

    foreach ($helper in @("version.txt", "update-portable.bat", "update-portable.ps1")) {
        $src = Join-Path $ExtractDir $helper
        if (Test-Path $src) {
            Copy-Item $src (Join-Path $AppDir $helper) -Force
        }
    }
    Set-Content -Path $VersionFile -Value $LatestVer.ToString() -NoNewline -Encoding UTF8

    Write-Ok "Updated successfully to v$LatestVer!"
    if (Test-Path $ExePath) {
        Start-Process -FilePath $ExePath -WorkingDirectory $AppDir | Out-Null
    }
} catch {
    Write-Warn "Update failed: $($_.Exception.Message)"
    Write-Warn "Restoring backup..."
    try {
        $BkExe = Join-Path $BackupDir "EulerForge.exe"
        if (Test-Path $BkExe) { Copy-Item $BkExe $ExePath -Force }
        $BkCas = Join-Path $BackupDir "cas-engine"
        if (Test-Path $BkCas) {
            $TargetRes = Join-Path $AppDir "resources\cas-engine"
            if (Test-Path $TargetRes) { Remove-Item -Recurse -Force $TargetRes }
            Copy-Item -Recurse -Force $BkCas $TargetRes
        }
    } catch {
        Write-Warn "Rollback warning: $($_.Exception.Message)"
    }
    exit 3
} finally {
    if (Test-Path $TempRoot) {
        Remove-Item -Recurse -Force $TempRoot -ErrorAction SilentlyContinue
    }
}
