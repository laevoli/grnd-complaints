@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem Safe AdminTrack updater for a Windows Git clone on the main branch.
rem It never resets/cleans the worktree and never modifies PostgreSQL.

pushd "%~dp0" >nul

echo.
echo === AdminTrack safe updater ===
echo This updates code from origin/main only. It does not import CSV or run database migrations.
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" (
  echo Stop any running npm run dev window before continuing, then press a key.
  pause >nul
)

where git >nul 2>&1
if errorlevel 1 goto no_git
where npm >nul 2>&1
if errorlevel 1 goto no_npm
where node >nul 2>&1
if errorlevel 1 goto no_node
node -e "const [major, minor] = process.versions.node.split('.').map(Number); if (major < 22 || (major === 22 && minor < 19)) process.exit(1)"
if errorlevel 1 goto old_node

git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 goto not_git_repo

for /f "delims=" %%B in ('git branch --show-current') do set "CURRENT_BRANCH=%%B"
if /i not "!CURRENT_BRANCH!"=="main" goto wrong_branch

rem Never allow a tracked environment file to be replaced by an update.
for %%E in (.env .env.local .env.development .env.production .env.test .env.staging .env.development.local .env.production.local .env.test.local .env.staging.local) do (
  git ls-files --error-unmatch "%%E" >nul 2>&1
  if not errorlevel 1 (
    echo ERROR: %%E is tracked by Git. Move secrets out of Git before updating.
    goto stop_error
  )
)

rem Stop before updating if any tracked edits are present.
git diff --quiet
if errorlevel 1 goto local_changes
git diff --cached --quiet
if errorlevel 1 goto local_changes

git fetch origin
if errorlevel 1 goto fetch_failed
git show-ref --verify --quiet refs/remotes/origin/main
if errorlevel 1 goto no_remote_main

rem Refuse an update if it would overwrite an untracked or ignored local file.
for /f "delims=" %%F in ('git diff --name-only HEAD origin/main') do (
  set "RELATIVE_PATH=%%F"
  set "RELATIVE_PATH=!RELATIVE_PATH:/=\!"
  if exist "%CD%\!RELATIVE_PATH!" (
    git ls-files --error-unmatch "%%F" >nul 2>&1
    if errorlevel 1 (
      echo ERROR: A local, untracked file would be overwritten: %%F
      goto local_file_conflict
    )
  )
)

set "DEPENDENCIES_CHANGED="
if not exist "node_modules" set "DEPENDENCIES_CHANGED=1"
for /f "delims=" %%F in ('git diff --name-only HEAD origin/main -- package.json package-lock.json') do set "DEPENDENCIES_CHANGED=1"

git merge --ff-only origin/main
if errorlevel 1 goto merge_failed

if defined DEPENDENCIES_CHANGED (
  echo.
  echo Dependencies are missing or package files changed. Installing locked dependencies...
  call npm ci
  if errorlevel 1 goto npm_failed
)

echo.
echo Checking TypeScript...
call npm run typecheck
if errorlevel 1 goto checks_failed

echo.
echo Running lint...
call npm run lint
if errorlevel 1 goto checks_failed

echo.
echo Code update complete. PostgreSQL and local environment files were not changed.
echo Starting the local development server. Press Ctrl+C to stop it.
call npm run dev
set "EXIT_CODE=!ERRORLEVEL!"
popd
exit /b !EXIT_CODE!

:no_git
echo ERROR: Git was not found. Install Git for Windows and try again.
goto stop_error

:no_npm
echo ERROR: npm was not found. Install Node.js and try again.
goto stop_error

:no_node
echo ERROR: Node.js was not found. Install Node.js 22 LTS and try again.
goto stop_error

:old_node
echo ERROR: Node.js 22.19 or newer is required. Install Node.js 22 LTS and try again.
goto stop_error

:not_git_repo
echo ERROR: This folder is not a Git working copy.
goto stop_error

:wrong_branch
echo ERROR: Expected branch main, but the current branch is !CURRENT_BRANCH!.
echo No files were changed.
goto stop_error

:local_changes
echo ERROR: The project has tracked local changes. Nothing was updated.
echo Back them up and review them before reconciling with origin/main.
echo Do not discard local changes to bypass this check.
git status --short
goto stop_error

:fetch_failed
echo ERROR: Could not fetch from origin. Check network and GitHub access.
goto stop_error

:no_remote_main
echo ERROR: origin/main was not found.
goto stop_error

:local_file_conflict
echo Move or back up that local file, then run the updater again. Nothing was merged.
goto stop_error

:merge_failed
echo ERROR: Fast-forward update failed. No reset or forced overwrite was attempted.
echo Resolve the branch divergence manually after making a backup.
goto stop_error

:npm_failed
echo ERROR: npm ci failed. The source update is preserved; check the npm output.
goto stop_error

:checks_failed
echo ERROR: A project check failed. The source update is preserved; review the output before starting the app.
goto stop_error

:stop_error
echo.
echo Updater stopped safely. It did not run any database import or migration.
popd
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" pause
exit /b 1
