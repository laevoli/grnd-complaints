$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$tempRoot = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [System.IO.Path]::GetTempPath() }
$testRoot = Join-Path $tempRoot "admintrack-updater-smoke"
$origin = Join-Path $testRoot "origin.git"
$seed = Join-Path $testRoot "seed"
$project = Join-Path $testRoot "main-project"
$dirtyProject = Join-Path $testRoot "dirty-project"
$conflictProject = Join-Path $testRoot "conflict-project"
$divergedProject = Join-Path $testRoot "diverged-project"
$updateBranch = "preview/updates"

if (Test-Path $testRoot) {
  Remove-Item -LiteralPath $testRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $testRoot | Out-Null
New-Item -ItemType Directory -Path $seed | Out-Null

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
  param([Parameter(Mandatory = $true)][string]$ProjectPath)

  Push-Location -LiteralPath $ProjectPath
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

function New-ProjectClone {
  param([Parameter(Mandatory = $true)][string]$Path)

  & git clone --single-branch --branch main $origin $Path 2>&1 | Write-Host
  if ($LASTEXITCODE -ne 0) { throw "Could not create a temporary main-branch project clone at $Path." }
}

# A local bare remote keeps this test isolated from real projects and PostgreSQL.
& git init --bare --initial-branch=main $origin 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not initialize the temporary origin repository." }
Invoke-Git $seed @("init", "--initial-branch=main") | Out-Null
Invoke-Git $seed @("config", "user.name", "Windows updater test") | Out-Null
Invoke-Git $seed @("config", "user.email", "updater-test@example.invalid") | Out-Null
Invoke-Git $seed @("remote", "add", "origin", $origin) | Out-Null

@'
node_modules/
'@ | Set-Content -LiteralPath (Join-Path $seed ".gitignore") -Encoding utf8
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
Copy-Item -LiteralPath (Join-Path $repoRoot "update.bat") -Destination (Join-Path $seed "update.bat")

Push-Location -LiteralPath $seed
try {
  & npm install --package-lock-only --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "Could not create the temporary npm lockfile." }
}
finally {
  Pop-Location
}

Invoke-Git $seed @("add", ".gitignore", "package.json", "package-lock.json", "app-version.txt", "update.bat", "smoke.js", "fixtures") | Out-Null
Invoke-Git $seed @("commit", "-m", "Create updater smoke-test base") | Out-Null
$baseCommit = (Invoke-Git $seed @("rev-parse", "HEAD") | Select-Object -Last 1).ToString().Trim()
Invoke-Git $seed @("push", "-u", "origin", "main") | Out-Null

Invoke-Git $seed @("switch", "-c", $updateBranch) | Out-Null
Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v2" -Encoding utf8
Invoke-Git $seed @("add", "app-version.txt") | Out-Null
Invoke-Git $seed @("commit", "-m", "Publish the first in-place update") | Out-Null
Invoke-Git $seed @("push", "-u", "origin", $updateBranch) | Out-Null

$previousPauseSetting = $env:ADMINTRACK_UPDATER_NO_PAUSE
$previousInstallerBranch = $env:ADMINTRACK_INSTALLER_BRANCH
$env:ADMINTRACK_UPDATER_NO_PAUSE = "1"
$env:ADMINTRACK_INSTALLER_BRANCH = $updateBranch
try {
  # Starting on main must update this same folder and preserve non-conflicting local data.
  New-ProjectClone $project
  Set-Content -LiteralPath (Join-Path $project "local-data.csv") -Value "keep-this" -Encoding utf8
  Write-Host "Testing an in-place switch from main, dependency install, checks, and read-only launch..."
  $firstUpdate = Invoke-Updater $project
  if ($firstUpdate.ExitCode -ne 0) {
    throw "The in-place update failed with exit code $($firstUpdate.ExitCode):`n$($firstUpdate.Output)"
  }
  if ((Get-Content -LiteralPath (Join-Path $project "app-version.txt") -Raw).Trim() -ne "v2") {
    throw "The updater did not apply the update in the original project folder."
  }
  $activeBranch = (Invoke-Git $project @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($activeBranch -ne $updateBranch) { throw "Expected branch $updateBranch after the in-place update, found $activeBranch." }
  if ((Get-Content -LiteralPath (Join-Path $project "local-data.csv") -Raw).Trim() -ne "keep-this") {
    throw "The updater changed non-conflicting local data."
  }
  if (Test-Path (Join-Path $testRoot "grnd-complaints-latest")) {
    throw "The updater created a separate grnd-complaints-latest folder."
  }
  if (-not (Test-Path (Join-Path $project "node_modules\updater-test-dep\package.json"))) {
    throw "The updater did not install dependencies in the existing project folder."
  }
  Assert-Contains $firstUpdate.Output "typecheck passed" "In-place branch switch"
  Assert-Contains $firstUpdate.Output "lint passed" "In-place branch switch"
  Assert-Contains $firstUpdate.Output "dev passed" "In-place branch switch"

  # Publish a dependency-file update and ensure the already-installed project runs npm ci again.
  Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v3" -Encoding utf8
  $package = Get-Content -LiteralPath (Join-Path $seed "package.json") -Raw | ConvertFrom-Json
  $package.version = "1.0.1"
  $package | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $seed "package.json") -Encoding utf8
  Push-Location -LiteralPath $seed
  try {
    & npm install --package-lock-only --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Could not update the temporary npm lockfile." }
  }
  finally {
    Pop-Location
  }
  Invoke-Git $seed @("add", "app-version.txt", "package.json", "package-lock.json") | Out-Null
  Invoke-Git $seed @("commit", "-m", "Publish the second in-place update") | Out-Null
  Invoke-Git $seed @("push", "origin", $updateBranch) | Out-Null

  Write-Host "Testing a subsequent fast-forward in the same folder..."
  $secondUpdate = Invoke-Updater $project
  if ($secondUpdate.ExitCode -ne 0) {
    throw "The subsequent update failed with exit code $($secondUpdate.ExitCode):`n$($secondUpdate.Output)"
  }
  if ((Get-Content -LiteralPath (Join-Path $project "app-version.txt") -Raw).Trim() -ne "v3") {
    throw "The updater did not apply the subsequent update in place."
  }
  Assert-Contains $secondUpdate.Output "Installing locked npm dependencies in this project folder" "Dependency update"
  Assert-Contains $secondUpdate.Output "dev passed" "Subsequent update"

  Write-Host "Testing that tracked local edits stop before branch switch..."
  New-ProjectClone $dirtyProject
  Set-Content -LiteralPath (Join-Path $dirtyProject "app-version.txt") -Value "local-edit" -Encoding utf8
  $dirty = Invoke-Updater $dirtyProject
  if ($dirty.ExitCode -ne 1) { throw "The updater did not reject a tracked local edit (exit $($dirty.ExitCode))." }
  Assert-Contains $dirty.Output "tracked local changes" "Dirty-tree guard"
  if ((Get-Content -LiteralPath (Join-Path $dirtyProject "app-version.txt") -Raw).Trim() -ne "local-edit") {
    throw "The dirty-tree guard changed a local file."
  }
  $dirtyBranch = (Invoke-Git $dirtyProject @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($dirtyBranch -ne "main") { throw "The updater switched branches despite tracked local changes." }

  Write-Host "Testing that an untracked-file collision stops before branch switch..."
  New-ProjectClone $conflictProject
  Set-Content -LiteralPath (Join-Path $conflictProject "reserved-local.txt") -Value "keep-me" -Encoding utf8
  Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v4" -Encoding utf8
  Set-Content -LiteralPath (Join-Path $seed "reserved-local.txt") -Value "remote-file" -Encoding utf8
  Invoke-Git $seed @("add", "app-version.txt", "reserved-local.txt") | Out-Null
  Invoke-Git $seed @("commit", "-m", "Publish a path that conflicts with local data") | Out-Null
  Invoke-Git $seed @("push", "origin", $updateBranch) | Out-Null

  $conflict = Invoke-Updater $conflictProject
  if ($conflict.ExitCode -ne 1) { throw "The updater did not reject an untracked-file conflict (exit $($conflict.ExitCode))." }
  Assert-Contains $conflict.Output "A local file would be overwritten" "Untracked-file guard"
  if ((Get-Content -LiteralPath (Join-Path $conflictProject "reserved-local.txt") -Raw).Trim() -ne "keep-me") {
    throw "The untracked-file guard changed the local file."
  }
  $conflictBranch = (Invoke-Git $conflictProject @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($conflictBranch -ne "main") { throw "The updater switched branches despite an untracked-file conflict." }

  Write-Host "Testing that an unrelated local commit is not discarded..."
  New-ProjectClone $divergedProject
  Set-Content -LiteralPath (Join-Path $divergedProject "local-commit.txt") -Value "keep-commit" -Encoding utf8
  Invoke-Git $divergedProject @("add", "local-commit.txt") | Out-Null
  Invoke-Git $divergedProject @("-c", "user.name=Updater test", "-c", "user.email=updater-test@example.invalid", "commit", "-m", "Keep this local commit") | Out-Null
  $localHead = (Invoke-Git $divergedProject @("rev-parse", "HEAD") | Select-Object -Last 1).ToString().Trim()
  $diverged = Invoke-Updater $divergedProject
  if ($diverged.ExitCode -ne 1) { throw "The updater did not reject an unrelated local commit (exit $($diverged.ExitCode))." }
  Assert-Contains $diverged.Output "commits not included in the update branch" "Diverged-branch guard"
  $afterDiverged = (Invoke-Git $divergedProject @("rev-parse", "HEAD") | Select-Object -Last 1).ToString().Trim()
  if ($afterDiverged -ne $localHead) { throw "The diverged-branch guard moved the local commit." }
}
finally {
  if ($null -eq $previousPauseSetting) { Remove-Item Env:ADMINTRACK_UPDATER_NO_PAUSE -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_UPDATER_NO_PAUSE = $previousPauseSetting }
  if ($null -eq $previousInstallerBranch) { Remove-Item Env:ADMINTRACK_INSTALLER_BRANCH -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_INSTALLER_BRANCH = $previousInstallerBranch }
}

Write-Host "All Windows in-place updater smoke tests passed. No real project, environment file, CSV, or PostgreSQL was used."
# Expected guard failures launch cmd.exe with exit code 1; clear it so CI succeeds.
$global:LASTEXITCODE = 0
