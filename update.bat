@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem Update the existing Git working copy in place. Never clone a new project folder.
set "DEFAULT_BRANCH=arena/53471627-grnd-complaints"
if not defined ADMINTRACK_INSTALLER_BRANCH set "ADMINTRACK_INSTALLER_BRANCH=%DEFAULT_BRANCH%"

pushd "%~dp0" >nul
set "PROJECT_DIR=%CD%"

echo.
echo === AdminTrack in-place updater ===
echo Project folder: "%PROJECT_DIR%"
echo Update branch: %ADMINTRACK_INSTALLER_BRANCH%
echo This updater will not create another project folder.
echo Tracked local edits are preserved by stopping before update; unrelated local files are left alone.
echo No database migration or CSV import is run. The local server will use read-only mode.
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" echo Stop any existing npm run dev window first if it is using port 3000.

where git >nul 2>&1
if errorlevel 1 goto no_git
where npm >nul 2>&1
if errorlevel 1 goto no_npm
where node >nul 2>&1
if errorlevel 1 goto no_node
node -e "const [major, minor] = process.versions.node.split('.').map(Number); if (major < 22 || (major === 22 && minor < 19)) process.exit(1)"
if errorlevel 1 goto old_node

if not exist "%PROJECT_DIR%\package.json" goto not_project_root
git -C "%PROJECT_DIR%" rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 goto not_git_repo
for /f "delims=" %%B in ('git -C "%PROJECT_DIR%" branch --show-current') do set "CURRENT_BRANCH=%%B"
if not defined CURRENT_BRANCH goto detached_head

rem Never let Git replace a tracked secrets file.
for %%E in (.env .env.local .env.development .env.production .env.test .env.staging .env.development.local .env.production.local .env.test.local .env.staging.local) do (
  git -C "%PROJECT_DIR%" ls-files --error-unmatch "%%E" >nul 2>&1
  if not errorlevel 1 (
    echo ERROR: %%E is tracked by Git. Nothing was changed.
    goto stop_error
  )
)

rem Stop rather than overwrite edits or staged changes.
git -C "%PROJECT_DIR%" diff --quiet
if errorlevel 1 goto local_changes
git -C "%PROJECT_DIR%" diff --cached --quiet
if errorlevel 1 goto local_changes

git -C "%PROJECT_DIR%" fetch origin "+refs/heads/%ADMINTRACK_INSTALLER_BRANCH%:refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto fetch_failed
git -C "%PROJECT_DIR%" show-ref --verify --quiet "refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto no_remote_branch

rem Require a fast-forward path from this checkout to the published update.
git -C "%PROJECT_DIR%" merge-base --is-ancestor HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto branch_diverged

rem Don't switch/update if an untracked or ignored local file collides with upstream.
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%"') do (
  set "RELATIVE_PATH=%%F"
  set "RELATIVE_PATH=!RELATIVE_PATH:/=\!"
  if exist "%PROJECT_DIR%\!RELATIVE_PATH!" (
    git -C "%PROJECT_DIR%" ls-files --error-unmatch "%%F" >nul 2>&1
    if errorlevel 1 (
      echo ERROR: A local file would be overwritten: %%F
      goto local_file_conflict
    )
  )
)

rem Detect dependency changes before switching branches, while HEAD is still the old version.
set "DEPENDENCIES_CHANGED="
if not exist "%PROJECT_DIR%\node_modules" set "DEPENDENCIES_CHANGED=1"
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%" -- package.json package-lock.json') do set "DEPENDENCIES_CHANGED=1"

rem If the user starts on main, switch this same folder to the update branch.
rem Preserve the existing main branch; do not reset or force-move it.
if /i "!CURRENT_BRANCH!"=="%ADMINTRACK_INSTALLER_BRANCH%" goto update_current_branch

git -C "%PROJECT_DIR%" show-ref --verify --quiet "refs/heads/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto create_update_branch

git -C "%PROJECT_DIR%" merge-base --is-ancestor "refs/heads/%ADMINTRACK_INSTALLER_BRANCH%" "origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto branch_diverged
git -C "%PROJECT_DIR%" switch "%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto branch_switch_failed
goto update_current_branch

:create_update_branch
set "BRANCH_FETCH_CONFIGURED="
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" config --get-all remote.origin.fetch 2^>nul') do (
  if /i "%%F"=="+refs/heads/*:refs/remotes/origin/*" set "BRANCH_FETCH_CONFIGURED=1"
  if /i "%%F"=="+refs/heads/%ADMINTRACK_INSTALLER_BRANCH%:refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%" set "BRANCH_FETCH_CONFIGURED=1"
)
if not defined BRANCH_FETCH_CONFIGURED (
  git -C "%PROJECT_DIR%" config --add remote.origin.fetch "+refs/heads/%ADMINTRACK_INSTALLER_BRANCH%:refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
  if errorlevel 1 goto branch_tracking_failed
)
git -C "%PROJECT_DIR%" switch --track --create "%ADMINTRACK_INSTALLER_BRANCH%" "origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto branch_switch_failed

:update_current_branch
git -C "%PROJECT_DIR%" merge --ff-only "origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto merge_failed

if defined DEPENDENCIES_CHANGED (
  echo.
  echo Installing locked npm dependencies in this project folder...
  pushd "%PROJECT_DIR%" >nul
  call npm ci
  set "NPM_EXIT=!ERRORLEVEL!"
  popd
  if not "!NPM_EXIT!"=="0" goto npm_failed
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
echo Updated in this folder; no new project folder was created.
echo Starting the local site in READ-ONLY mode. Press Ctrl+C to stop it.
set "ADMINTRACK_READ_ONLY=true"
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
echo ERROR: Node.js 22.19 or newer is required.
goto stop_error
:not_project_root
echo ERROR: Put update.bat in the project root beside package.json, then run it there.
goto stop_error
:not_git_repo
echo ERROR: This project folder is not a Git clone. Nothing was changed.
echo In-place updates require the original Git working copy and its .git folder.
goto stop_error
:detached_head
echo ERROR: Git is in detached-HEAD mode. Switch to a named branch before updating.
goto stop_error
:local_changes
echo ERROR: The project has tracked local changes. Nothing was updated.
git -C "%PROJECT_DIR%" status --short
echo Save or review those edits, then run the updater again.
goto stop_error
:fetch_failed
echo ERROR: Could not fetch the update branch from origin. Check network and GitHub access.
goto stop_error
:no_remote_branch
echo ERROR: The expected update branch was not found on origin.
goto stop_error
:branch_diverged
echo ERROR: This folder has commits not included in the update branch.
echo No branch switch or reset was attempted; your project was left in place.
goto stop_error
:local_file_conflict
echo Back up or move that local file, then run the updater again. No branch switch was done.
goto stop_error
:branch_tracking_failed
echo ERROR: Git could not configure the update branch safely. No project files were changed.
goto stop_error
:branch_switch_failed
echo ERROR: Git could not switch branches safely. No reset or forced overwrite was attempted.
goto stop_error
:merge_failed
echo ERROR: Fast-forward update failed. No reset or forced overwrite was attempted.
goto stop_error
:npm_failed
echo ERROR: npm ci failed. Updated source files remain in this project folder.
goto stop_error
:checks_failed
echo ERROR: A code check failed. Updated source files remain; the server was not started.
goto stop_error
:stop_error
echo.
echo Updater stopped safely. It ran no database migration or CSV import.
popd
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" pause
exit /b 1
