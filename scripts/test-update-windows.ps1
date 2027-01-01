$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$tempRoot = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [System.IO.Path]::GetTempPath() }
$testRoot = Join-Path $tempRoot ("admintrack-updater-smoke-" + [guid]::NewGuid().ToString("N"))
$origin = Join-Path $testRoot "origin.git"
$seed = Join-Path $testRoot "seed"
$project = Join-Path $testRoot "main-project"
$dirtyProject = Join-Path $testRoot "dirty-project"
$conflictProject = Join-Path $testRoot "conflict-project"
$divergedProject = Join-Path $testRoot "diverged-project"
$stagedProject = Join-Path $testRoot "staged-project"
$updateBranch = "preview/updates"
$updaterText = [System.IO.File]::ReadAllText((Join-Path $repoRoot "update.bat"))
if ([regex]::IsMatch($updaterText, "(?<!`r)`n")) {
  throw "update.bat must use CRLF line endings so Windows cmd.exe parses it consistently."
}

New-Item -ItemType Directory -Path $testRoot | Out-Null
New-Item -ItemType Directory -Path $seed | Out-Null

function Write-Utf8Lf {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Text
  )

  $normalized = $Text -replace "`r?`n", "`n"
  [System.IO.File]::WriteAllText($Path, $normalized, [System.Text.UTF8Encoding]::new($false))
}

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

function Set-PackageVersion {
  param(
    [Parameter(Mandatory = $true)][string]$ProjectPath,
    [Parameter(Mandatory = $true)][string]$Version
  )

  $path = Join-Path $ProjectPath "package.json"
  $package = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
  $package.version = $Version
  Write-Utf8Lf $path ($package | ConvertTo-Json -Depth 20)
}

function Refresh-Lockfile {
  param([Parameter(Mandatory = $true)][string]$ProjectPath)

  Push-Location -LiteralPath $ProjectPath
  try {
    & npm install --package-lock-only --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Could not refresh a temporary npm lockfile at $ProjectPath." }
  }
  finally {
    Pop-Location
  }
}

function New-ProjectClone {
  param([Parameter(Mandatory = $true)][string]$Path)

  & git -c core.autocrlf=false clone --single-branch --branch main $origin $Path 2>&1 | Write-Host
  if ($LASTEXITCODE -ne 0) { throw "Could not create a temporary main-branch project clone at $Path." }
  Invoke-Git $Path @("config", "core.autocrlf", "false") | Out-Null
  # This mirrors the downloaded updater users put into their original folder.
  Copy-Item -LiteralPath (Join-Path $repoRoot "update.bat") -Destination (Join-Path $Path "update.bat")
}

# A local bare remote keeps the test isolated from real projects and PostgreSQL.
& git init --bare --initial-branch=main $origin 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not initialize the temporary origin repository." }
Invoke-Git $seed @("init", "--initial-branch=main") | Out-Null
Invoke-Git $seed @("config", "user.name", "Windows updater test") | Out-Null
Invoke-Git $seed @("config", "user.email", "updater-test@example.invalid") | Out-Null
Invoke-Git $seed @("config", "core.autocrlf", "false") | Out-Null
Invoke-Git $seed @("remote", "add", "origin", $origin) | Out-Null

Write-Utf8Lf (Join-Path $seed ".gitignore") "node_modules/`n"
$fixtureDependency = Join-Path $seed "fixtures\updater-test-dep"
New-Item -ItemType Directory -Path $fixtureDependency -Force | Out-Null
Write-Utf8Lf (Join-Path $fixtureDependency "package.json") '{"name":"updater-test-dep","version":"1.0.0","main":"index.js"}'
Write-Utf8Lf (Join-Path $fixtureDependency "index.js") "module.exports = true;`n"

$initialPackage = @'
{
  "name": "admintrack-updater-smoke-test",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "typegen": "node smoke.js typegen",
    "typecheck": "node smoke.js typecheck",
    "lint": "node smoke.js lint",
    "test": "node smoke.js test",
    "dev": "node smoke.js dev"
  },
  "devDependencies": {
    "updater-test-dep": "file:./fixtures/updater-test-dep"
  }
}
'@
Write-Utf8Lf (Join-Path $seed "package.json") $initialPackage
Write-Utf8Lf (Join-Path $seed "smoke.js") @'
const check = process.argv[2] || "command";
require("updater-test-dep");
if (check === "dev" && process.env.ADMINTRACK_READ_ONLY !== "false") {
  console.error("Updater did not preserve normal write mode for the local app.");
  process.exit(1);
}
console.log(`${check} passed`);
'@
$fixtureScripts = Join-Path $seed "scripts"
New-Item -ItemType Directory -Path $fixtureScripts -Force | Out-Null
Write-Utf8Lf (Join-Path $fixtureScripts "rename-local-owner.mjs") @'
import { writeFileSync } from "node:fs";
writeFileSync("owner-rename-ran.marker", "ran");
'@
Write-Utf8Lf (Join-Path $seed "app-version.txt") "v1`n"
Refresh-Lockfile $seed
Invoke-Git $seed @("add", ".gitignore", "package.json", "package-lock.json", "app-version.txt", "smoke.js", "scripts", "fixtures") | Out-Null
Invoke-Git $seed @("commit", "-m", "Create updater smoke-test base") | Out-Null
$baseCommit = (Invoke-Git $seed @("rev-parse", "HEAD") | Select-Object -Last 1).ToString().Trim()
Invoke-Git $seed @("push", "-u", "origin", "main") | Out-Null

# The update branch introduces the updater file and a newer package manifest/lock.
Invoke-Git $seed @("switch", "-c", $updateBranch) | Out-Null
Copy-Item -LiteralPath (Join-Path $repoRoot ".gitattributes") -Destination (Join-Path $seed ".gitattributes")
Copy-Item -LiteralPath (Join-Path $repoRoot "update.bat") -Destination (Join-Path $seed "update.bat")
Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v2" -NoNewline
Set-PackageVersion $seed "2.0.0"
Refresh-Lockfile $seed
Invoke-Git $seed @("add", ".gitattributes", "update.bat", "app-version.txt", "package.json", "package-lock.json") | Out-Null
Invoke-Git $seed @("commit", "-m", "Publish the first in-place update") | Out-Null
Invoke-Git $seed @("push", "-u", "origin", $updateBranch) | Out-Null

$previousPauseSetting = $env:ADMINTRACK_UPDATER_NO_PAUSE
$previousInstallerBranch = $env:ADMINTRACK_INSTALLER_BRANCH
$previousBackupSetting = $env:ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP
$previousUpdaterStagedSetting = $env:UPDATER_STAGED
$previousReadOnlySetting = $env:ADMINTRACK_READ_ONLY
$env:ADMINTRACK_UPDATER_NO_PAUSE = "1"
$env:ADMINTRACK_INSTALLER_BRANCH = $updateBranch
$env:ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP = "1"
$env:ADMINTRACK_READ_ONLY = "false"
try {
  # Starting on main: tracked edits are backed up, CRLF-only noise is preserved,
  # and the downloaded untracked updater is matched/staged before in-place branch switch.
  New-ProjectClone $project
  Set-Content -LiteralPath (Join-Path $project "local-data.csv") -Value "keep-this" -NoNewline
  Set-Content -LiteralPath (Join-Path $project "app-version.txt") -Value "keep-local-edit" -NoNewline
  Set-PackageVersion $project "1.0.1"
  Refresh-Lockfile $project
  $smokePath = Join-Path $project "smoke.js"
  $smokeContents = [System.IO.File]::ReadAllText($smokePath)
  $crlfContents = [System.Text.RegularExpressions.Regex]::Replace($smokeContents, "`r?`n", "`r`n")
  [System.IO.File]::WriteAllText($smokePath, $crlfContents, [System.Text.UTF8Encoding]::new($false))
  $localSmokeHash = (Get-FileHash -LiteralPath $smokePath -Algorithm SHA256).Hash
  & git -C $project diff --quiet --ignore-cr-at-eol -- smoke.js
  if ($LASTEXITCODE -ne 0) { throw "The CRLF test fixture has a content difference, not just line-ending noise." }
  & git -C $project diff --quiet -- smoke.js
  if ($LASTEXITCODE -eq 0) { throw "The test did not create a CRLF-only worktree difference." }

  Write-Host "Testing in-place update with tracked-file backups, CRLF-only edits, untracked updater, and local data..."
  $firstUpdate = Invoke-Updater $project
  if ($firstUpdate.ExitCode -ne 0) {
    throw "The in-place update failed with exit code $($firstUpdate.ExitCode):`n$($firstUpdate.Output)"
  }
  $activeBranch = (Invoke-Git $project @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($activeBranch -ne $updateBranch) {
    throw "Expected branch $updateBranch after the in-place update, found $activeBranch. Updater output: $($firstUpdate.Output)"
  }
  $updatedVersion = (Get-Content -LiteralPath (Join-Path $project "app-version.txt") -Raw).Trim()
  if ($updatedVersion -ne "v2") {
    $actualHead = (Invoke-Git $project @("rev-parse", "HEAD") | Select-Object -Last 1).ToString().Trim()
    throw "The updater did not apply the update in the original project folder: branch=$activeBranch, HEAD=$actualHead, app-version=$updatedVersion. Output: $($firstUpdate.Output)"
  }
  if ((Get-Content -LiteralPath (Join-Path $project "local-data.csv") -Raw).Trim() -ne "keep-this") {
    throw "The updater changed non-conflicting local data."
  }
  if ((Get-Content -LiteralPath (Join-Path $project "package.json") -Raw | ConvertFrom-Json).version -ne "2.0.0") {
    throw "The updater did not use the update branch's package manifest."
  }
  $backup = Get-ChildItem -LiteralPath $project -Directory -Filter ".admintrack-update-backup-*" | Select-Object -First 1
  if (-not $backup) { throw "The updater did not create a local package backup." }
  if ((Get-Content -LiteralPath (Join-Path $backup.FullName "package.json") -Raw | ConvertFrom-Json).version -ne "1.0.1") {
    throw "The package backup does not contain the original local manifest."
  }
  $backupSmokePath = Join-Path $backup.FullName "smoke.js"
  if (-not (Test-Path $backupSmokePath)) {
    throw "The tracked-source backup is missing its line-ending-only change."
  }
  if ((Get-FileHash -LiteralPath $backupSmokePath -Algorithm SHA256).Hash -ne $localSmokeHash) {
    throw "The tracked-source backup did not preserve the exact local CRLF bytes."
  }
  if ((Get-Content -LiteralPath (Join-Path $backup.FullName "app-version.txt") -Raw).Trim() -ne "keep-local-edit") {
    throw "The tracked-source backup is missing the local content change."
  }
  $backupPatch = Join-Path $backup.FullName "tracked-changes.patch"
  if (-not (Test-Path $backupPatch)) {
    throw "The backup patch was not created."
  }
  Assert-Contains (Get-Content -LiteralPath $backupPatch -Raw) "+keep-local-edit" "Tracked-change patch"
  if (-not (Test-Path (Join-Path $project "node_modules\updater-test-dep\package.json"))) {
    throw "The updater did not install dependencies in the existing project folder."
  }
  $trackedUpdater = Invoke-Git $project @("ls-files", "--error-unmatch", "update.bat")
  if (-not $trackedUpdater) { throw "The downloaded updater was not safely adopted by Git." }
  Assert-Contains $firstUpdate.Output "temporary copy" "Safe updater runner"
  Assert-Contains $firstUpdate.Output "typegen passed" "In-place update"
  Assert-Contains $firstUpdate.Output "typecheck passed" "In-place update"
  Assert-Contains $firstUpdate.Output "lint passed" "In-place update"
  Assert-Contains $firstUpdate.Output "test passed" "In-place update"
  Assert-Contains $firstUpdate.Output "dev passed" "In-place update"
  if (Test-Path (Join-Path $project "owner-rename-ran.marker")) {
    throw "The updater ran the owner-login rename helper."
  }
  if (Test-Path (Join-Path $testRoot "grnd-complaints-latest")) {
    throw "The updater created a separate grnd-complaints-latest folder."
  }

  # Publish another release and ensure the same working copy fast-forwards again.
  Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v3" -NoNewline
  Set-PackageVersion $seed "2.0.1"
  Refresh-Lockfile $seed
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
  Assert-Contains $secondUpdate.Output "typegen passed" "Subsequent update"
  Assert-Contains $secondUpdate.Output "test passed" "Subsequent update"
  Assert-Contains $secondUpdate.Output "dev passed" "Subsequent update"

  Write-Host "Testing that declining the tracked-file backup leaves the project unchanged..."
  New-ProjectClone $dirtyProject
  Set-Content -LiteralPath (Join-Path $dirtyProject "app-version.txt") -Value "local-edit" -NoNewline
  $env:ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP = "0"
  $dirty = Invoke-Updater $dirtyProject
  if ($dirty.ExitCode -ne 1) {
    throw "The updater did not stop after backup was declined (exit $($dirty.ExitCode)). Output: $($dirty.Output)"
  }
  Assert-Contains $dirty.Output "Update cancelled. No tracked files were changed and no backup was created." "Backup-decline guard"
  if ((Get-Content -LiteralPath (Join-Path $dirtyProject "app-version.txt") -Raw).Trim() -ne "local-edit") {
    throw "Declining the backup changed the local file."
  }
  if (Get-ChildItem -LiteralPath $dirtyProject -Directory -Filter ".admintrack-update-backup-*" | Select-Object -First 1) {
    throw "Declining the backup unexpectedly created a backup folder."
  }
  $dirtyBranch = (Invoke-Git $dirtyProject @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($dirtyBranch -ne "main") { throw "The updater switched branches after backup was declined." }
  $env:ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP = "1"

  Write-Host "Testing that staged changes stay staged and are never reset..."
  New-ProjectClone $stagedProject
  Set-Content -LiteralPath (Join-Path $stagedProject "app-version.txt") -Value "staged-local-edit" -NoNewline
  Invoke-Git $stagedProject @("add", "app-version.txt", "update.bat") | Out-Null
  $env:UPDATER_STAGED = "1"
  $staged = Invoke-Updater $stagedProject
  if ($staged.ExitCode -ne 1) { throw "The updater did not reject staged changes (exit $($staged.ExitCode))." }
  Assert-Contains $staged.Output "Staged changes were found. Nothing was changed." "Staged-change guard"
  if ((Get-Content -LiteralPath (Join-Path $stagedProject "app-version.txt") -Raw).Trim() -ne "staged-local-edit") {
    throw "The staged-change guard changed the local file."
  }
  foreach ($stagedPath in @("app-version.txt", "update.bat")) {
    & git -C $stagedProject diff --cached --quiet -- $stagedPath
    if ($LASTEXITCODE -eq 0) { throw "The staged-change guard unexpectedly unstaged $stagedPath." }
  }
  $stagedBranch = (Invoke-Git $stagedProject @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($stagedBranch -ne "main") { throw "The updater switched branches despite staged changes." }
  if (Get-ChildItem -LiteralPath $stagedProject -Directory -Filter ".admintrack-update-backup-*" | Select-Object -First 1) {
    throw "The staged-change guard unexpectedly created a backup folder."
  }
  if ($null -eq $previousUpdaterStagedSetting) { Remove-Item Env:UPDATER_STAGED -ErrorAction SilentlyContinue } else { $env:UPDATER_STAGED = $previousUpdaterStagedSetting }

  Write-Host "Testing that an untracked data-file collision stops and unstages only the updater..."
  New-ProjectClone $conflictProject
  Set-Content -LiteralPath (Join-Path $conflictProject "z-local.csv") -Value "keep-me" -NoNewline
  Set-Content -LiteralPath (Join-Path $seed "app-version.txt") -Value "v4" -NoNewline
  Set-Content -LiteralPath (Join-Path $seed "z-local.csv") -Value "remote-file" -NoNewline
  Invoke-Git $seed @("add", "app-version.txt", "z-local.csv") | Out-Null
  Invoke-Git $seed @("commit", "-m", "Publish a path that conflicts with local data") | Out-Null
  Invoke-Git $seed @("push", "origin", $updateBranch) | Out-Null

  $conflict = Invoke-Updater $conflictProject
  if ($conflict.ExitCode -ne 1) { throw "The updater did not reject an untracked-file conflict (exit $($conflict.ExitCode))." }
  Assert-Contains $conflict.Output "A local file would be overwritten" "Untracked-file guard"
  if ((Get-Content -LiteralPath (Join-Path $conflictProject "z-local.csv") -Raw).Trim() -ne "keep-me") {
    throw "The untracked-file guard changed the local file."
  }
  $conflictBranch = (Invoke-Git $conflictProject @("branch", "--show-current") | Select-Object -Last 1).ToString().Trim()
  if ($conflictBranch -ne "main") { throw "The updater switched branches despite an untracked-file conflict." }
  $updaterStaged = & git -C $conflictProject diff --cached --quiet -- update.bat
  if ($LASTEXITCODE -ne 0) { throw "The failed update left the updater staged." }

  Write-Host "Testing that an unrelated local commit is not discarded..."
  New-ProjectClone $divergedProject
  Set-Content -LiteralPath (Join-Path $divergedProject "local-commit.txt") -Value "keep-commit" -NoNewline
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
  if ($null -eq $previousBackupSetting) { Remove-Item Env:ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP = $previousBackupSetting }
  if ($null -eq $previousUpdaterStagedSetting) { Remove-Item Env:UPDATER_STAGED -ErrorAction SilentlyContinue } else { $env:UPDATER_STAGED = $previousUpdaterStagedSetting }
  if ($null -eq $previousReadOnlySetting) { Remove-Item Env:ADMINTRACK_READ_ONLY -ErrorAction SilentlyContinue } else { $env:ADMINTRACK_READ_ONLY = $previousReadOnlySetting }
}

Write-Host "All Windows in-place updater smoke tests passed. No owner rename or read-only override occurred. No real project, environment file, CSV, or PostgreSQL was used."
# Expected guard failures launch cmd.exe with exit code 1; clear it so CI succeeds.
$global:LASTEXITCODE = 0
