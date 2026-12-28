$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$tempRoot = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [System.IO.Path]::GetTempPath() }
$testRoot = Join-Path $tempRoot "admintrack-updater-smoke"
$origin = Join-Path $testRoot "origin.git"
$seed = Join-Path $testRoot "seed"
$installerSource = Join-Path $testRoot "installer-source"
$freshTarget = Join-Path $testRoot "fresh-install"
$happyClone = Join-Path $testRoot "happy-clone"
$dirtyClone = Join-Path $testRoot "dirty-clone"
$conflictClone = Join-Path $testRoot "conflict-clone"

if (Test-Path $testRoot) {
  Remove-Item -LiteralPath $testRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $testRoot | Out-Null
New-Item -ItemType Directory -Path $seed | Out-Null
New-Item -ItemType Directory -Path $installerSource | Out-Null

function Invoke-Git {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )

  $output = & git -C $Path @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "git -C `"$Path`" $($Arguments -join ' ') failed:`n$($output -join "`n")"
  }
  return $output
}

function Invoke-Updater {
  param([Parameter(Mandatory = $true)][string]$TargetPath)

  $env:ADMINTRACK_INSTALLER_TARGET = $TargetPath
  Push-Location -LiteralPath $installerSource
  try {
    $output = & cmd.exe /d /c update.bat 2>&1
    $exitCode = $LASTEXITCODE
    $output | ForEach-Object { Write-Host $_ }
    return [pscustomobject]@{
      ExitCode = $exitCode
      Output = $output -join "`n"
    }
  }
  finally {
    Pop-Location
  }
}

function Assert-Contains {
  param(
    [Parameter(Mandatory = $true)][string]$Text,
    [Parameter(Mandatory = $true)][string]$Expected,
    [Parameter(Mandatory = $true)][string]$Context
  )

  if (-not $Text.Contains($Expected)) {
    throw "$Context did not contain expected text: $Expected"
  }
}

# A local bare remote keeps the test isolated from real repositories and PostgreSQL.
& git init --bare --initial-branch=main $origin 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not initialize the temporary origin repository." }
Invoke-Git $seed @("init", "--initial-branch=main") | Out-Null
Invoke-Git $seed @("config", "user.name", "Windows updater test") | Out-Null
Invoke-Git $seed @("config", "user.email", "updater-test@example.invalid") | Out-Null
Invoke-Git $seed @("remote", "add", "origin", $origin) | Out-Null

$fixtureDependency = Join-Path $seed "fixtures\updater-test-dep"
New-Item -ItemType Directory -Path $fixtureDependency -Force | Out-Null
@'
{"name":"updater-test-dep","version":"1.0.0","main":"index.js"}
'@ | Set-Content -LiteralPath (Join-Path $fixtureDependency "package.json") -Encoding utf8
@'
module.exports = true;
'@ | Set-Content -LiteralPath (Join-Path $fixtureDependency "index.js") -Encoding utf8

@'
{
  "name": "admintrack-updater-smoke-test",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "typecheck": "node smoke.js typecheck",
    "lint": "node smoke.js lint",
    "dev": "node smoke.js dev"
  },
  "devDependencies": {
    "updater-test-dep": "file:./fixtures/updater-test-dep"
  }
}
'@ | Set-Content -LiteralPath (Join-Path $seed "package.json") -Encoding utf8
@'
const check = process.argv[2] || "command";
require("updater-test-dep");
if (check === "dev" && process.env.ADMINTRACK_READ_ONLY !== "true") {
  console.error("Installer did not enable read-only mode for the local preview.");
  process.exit(1);
}
console.log(`${check} passed`);
'@ | Set-Content -LiteralPath (Join-Path $seed "smoke.js") -Encoding utf8
Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v1" -Encoding utf8
Copy-Item -LiteralPath (Join-Path $repoRoot "update.bat") -Destination (Join-Path $installerSource "update.bat")

Push-Location -LiteralPath $seed
try {
  & npm install --package-lock-only --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "Could not create the temporary npm lockfile." }
}
finally {
  Pop-Location
}

Invoke-Git $seed @("add", "package.json", "package-lock.json", "app-version.txt", "smoke.js", "fixtures") | Out-Null
Invoke-Git $seed @("commit", "-m", "Create updater smoke-test base") | Out-Null
$baseCommit = (Invoke-Git $seed @("rev-parse", "HEAD") | Select-Object -Last 1).ToString().Trim()
Invoke-Git $seed @("push", "-u", "origin", "main") | Out-Null

$previousPauseSetting = $env:ADMINTRACK_UPDATER_NO_PAUSE
$previousInstallerRepo = $env:ADMINTRACK_INSTALLER_REPO_URL
$previousInstallerBranch = $env:ADMINTRACK_INSTALLER_BRANCH
$previousOpenVscode = $env:ADMINTRACK_UPDATER_OPEN_VSCODE
$previousCopyEnv = $env:ADMINTRACK_INSTALLER_COPY_ENV
$previousTarget = $env:ADMINTRACK_INSTALLER_TARGET
$env:ADMINTRACK_UPDATER_NO_PAUSE = "1"
$env:ADMINTRACK_INSTALLER_REPO_URL = $origin
$env:ADMINTRACK_INSTALLER_BRANCH = "main"
$env:ADMINTRACK_UPDATER_OPEN_VSCODE = "0"
$env:ADMINTRACK_INSTALLER_COPY_ENV = "no"
try {
  # Advance the isolated remote, then verify a completely fresh install.
  Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v2" -Encoding utf8
  Invoke-Git $seed @("add", "app-version.txt") | Out-Null
  Invoke-Git $seed @("commit", "-m", "Publish a test update") | Out-Null
  Invoke-Git $seed @("push", "origin", "main") | Out-Null

  Write-Host "Testing fresh clone, locked npm install, code checks, read-only environment, and local launch..."
  $fresh = Invoke-Updater $freshTarget
  if ($fresh.ExitCode -ne 0) {
    throw "The fresh install failed with exit code $($fresh.ExitCode):`n$($fresh.Output)"
  }
  if ((Get-Content -LiteralPath (Join-Path $freshTarget "app-version.txt") -Raw).Trim() -ne "v2") {
    throw "The fresh installer did not clone the latest remote version."
  }
  if (-not (Test-Path (Join-Path $freshTarget "node_modules\updater-test-dep\package.json"))) {
    throw "The fresh installer did not install dependencies."
  }
  Assert-Contains $fresh.Output "typecheck passed" "Fresh install"
  Assert-Contains $fresh.Output "lint passed" "Fresh install"
  Assert-Contains $fresh.Output "dev passed" "Fresh install"

  # Start an older clean clone and verify a safe fast-forward update.
  & git clone $origin $happyClone 2>&1 | Write-Host
  if ($LASTEXITCODE -ne 0) { throw "Could not clone the temporary repository for the success test." }
  Invoke-Git $happyClone @("reset", "--hard", $baseCommit) | Out-Null
  Write-Host "Testing fast-forward update of an existing clean clone..."
  $success = Invoke-Updater $happyClone
  if ($success.ExitCode -ne 0) {
    throw "The clean update failed with exit code $($success.ExitCode):`n$($success.Output)"
  }
  if ((Get-Content -LiteralPath (Join-Path $happyClone "app-version.txt") -Raw).Trim() -ne "v2") {
    throw "The clean updater did not apply the remote file update."
  }
  Assert-Contains $success.Output "typecheck passed" "Fast-forward update"
  Assert-Contains $success.Output "lint passed" "Fast-forward update"
  Assert-Contains $success.Output "dev passed" "Fast-forward update"

  Write-Host "Testing that tracked local edits stop before merge..."
  & git clone $origin $dirtyClone 2>&1 | Write-Host
  if ($LASTEXITCODE -ne 0) { throw "Could not clone the temporary repository for the dirty-tree test." }
  Invoke-Git $dirtyClone @("reset", "--hard", $baseCommit) | Out-Null
  Set-Content -LiteralPath (Join-Path $dirtyClone "app-version.txt") -Value "local-edit" -Encoding utf8
  $dirty = Invoke-Updater $dirtyClone
  if ($dirty.ExitCode -ne 1) { throw "The updater did not reject a tracked local edit (exit $($dirty.ExitCode))." }
  Assert-Contains $dirty.Output "tracked local changes" "Dirty-tree guard"
  if ((Get-Content -LiteralPath (Join-Path $dirtyClone "app-version.txt") -Raw).Trim() -ne "local-edit") {
    throw "The dirty-tree guard changed a local file."
  }

  Write-Host "Testing that an untracked file conflict stops before merge..."
  & git clone $origin $conflictClone 2>&1 | Write-Host
  if ($LASTEXITCODE -ne 0) { throw "Could not clone the temporary repository for the untracked-file test." }
  Invoke-Git $conflictClone @("reset", "--hard", $baseCommit) | Out-Null
  Set-Content -LiteralPath (Join-Path $conflictClone "reserved-local.txt") -Value "keep-me" -Encoding utf8
  Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v3" -Encoding utf8
  Set-Content -LiteralPath (Join-Path $seed "reserved-local.txt") -Value "remote-file" -Encoding utf8
  Invoke-Git $seed @("add", "app-version.txt", "reserved-local.txt") | Out-Null
  Invoke-Git $seed @("commit", "-m", "Add a path that may conflict locally") | Out-Null
  Invoke-Git $seed @("push", "origin", "main") | Out-Null

  $conflict = Invoke-Updater $conflictClone
  if ($conflict.ExitCode -ne 1) { throw "The updater did not reject an untracked-file conflict (exit $($conflict.ExitCode))." }
  Assert-Contains $conflict.Output "A local file would be overwritten" "Untracked-file guard"
  if ((Get-Content -LiteralPath (Join-Path $conflictClone "reserved-local.txt") -Raw).Trim() -ne "keep-me") {
    throw "The untracked-file guard changed the local file."
  }
  if ((Get-Content -LiteralPath (Join-Path $conflictClone "app-version.txt") -Raw).Trim() -ne "v1") {
    throw "The untracked-file guard partially merged the remote update."
  }
}
finally {
  if ($null -eq $previousPauseSetting) { Remove-Item Env:ADMINTRACK_UPDATER_NO_PAUSE -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_UPDATER_NO_PAUSE = $previousPauseSetting }
  if ($null -eq $previousInstallerRepo) { Remove-Item Env:ADMINTRACK_INSTALLER_REPO_URL -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_INSTALLER_REPO_URL = $previousInstallerRepo }
  if ($null -eq $previousInstallerBranch) { Remove-Item Env:ADMINTRACK_INSTALLER_BRANCH -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_INSTALLER_BRANCH = $previousInstallerBranch }
  if ($null -eq $previousOpenVscode) { Remove-Item Env:ADMINTRACK_UPDATER_OPEN_VSCODE -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_UPDATER_OPEN_VSCODE = $previousOpenVscode }
  if ($null -eq $previousCopyEnv) { Remove-Item Env:ADMINTRACK_INSTALLER_COPY_ENV -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_INSTALLER_COPY_ENV = $previousCopyEnv }
  if ($null -eq $previousTarget) { Remove-Item Env:ADMINTRACK_INSTALLER_TARGET -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_INSTALLER_TARGET = $previousTarget }
}

Write-Host "All Windows updater smoke tests passed. No real project, environment file, CSV, or PostgreSQL was used."
# Expected guard failures launch cmd.exe with exit code 1; clear it so CI succeeds.
$global:LASTEXITCODE = 0
