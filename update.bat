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
echo It will keep untracked files and stop before replacing conflicting local data.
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

rem Normalize CRLF-only changes. Other source changes stop; package files get backed up and require confirmation.
call :prepare_local_files
if errorlevel 1 goto stop_error

git -C "%PROJECT_DIR%" fetch origin "+refs/heads/%ADMINTRACK_INSTALLER_BRANCH%:refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto fetch_failed
git -C "%PROJECT_DIR%" show-ref --verify --quiet "refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto no_remote_branch

rem Require a fast-forward path from this checkout to the published update.
git -C "%PROJECT_DIR%" merge-base --is-ancestor HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto branch_diverged

rem Don't switch/update if an untracked or ignored local file collides with upstream.
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%" 2^>nul') do (
  set "RELATIVE_PATH=%%F"
  set "RELATIVE_PATH=!RELATIVE_PATH:/=\!"
  if exist "%PROJECT_DIR%\!RELATIVE_PATH!" (
    git -C "%PROJECT_DIR%" ls-files --error-unmatch "%%F" >nul 2>&1
    if errorlevel 1 (
      if /i "%%F"=="update.bat" (
        call :stage_matching_updater
        if errorlevel 1 goto local_file_conflict
      ) else (
        echo ERROR: A local file would be overwritten: %%F
        goto local_file_conflict
      )
    )
  )
)

rem Detect dependency changes before switching branches, while HEAD is still the old version.
set "DEPENDENCIES_CHANGED="
if not exist "%PROJECT_DIR%\node_modules" set "DEPENDENCIES_CHANGED=1"
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%" -- package.json package-lock.json 2^>nul') do set "DEPENDENCIES_CHANGED=1"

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
set "UPDATER_STAGED="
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

:prepare_local_files
git -C "%PROJECT_DIR%" diff --cached --quiet 2>nul
if errorlevel 1 (
  echo ERROR: Staged local changes were found. Nothing was updated.
  git -C "%PROJECT_DIR%" status --short
  exit /b 1
)
set "PACKAGE_CHANGES="
set "OTHER_TRACKED_CHANGES="
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only --ignore-cr-at-eol HEAD 2^>nul') do (
  if /i "%%F"=="package.json" set "PACKAGE_CHANGES=1"
  if /i "%%F"=="package-lock.json" set "PACKAGE_CHANGES=1"
  if /i not "%%F"=="package.json" if /i not "%%F"=="package-lock.json" set "OTHER_TRACKED_CHANGES=1"
)
if defined OTHER_TRACKED_CHANGES (
  echo ERROR: Tracked code changes beyond package.json/package-lock.json were found.
  echo Nothing was changed. Review and save those edits before updating.
  git -C "%PROJECT_DIR%" status --short
  exit /b 1
)
if defined PACKAGE_CHANGES call :backup_package_files
if errorlevel 1 exit /b 1

rem Any remaining tracked differences are CRLF-only; restore tracked files from the local index.
git -C "%PROJECT_DIR%" restore --worktree -- . 2>nul
if errorlevel 1 (
  echo ERROR: Could not normalize line endings safely. No branch update was attempted.
  exit /b 1
)
git -C "%PROJECT_DIR%" diff --quiet 2>nul
if errorlevel 1 (
  echo ERROR: Tracked changes remain after line-ending normalization. Nothing was updated.
  git -C "%PROJECT_DIR%" status --short
  exit /b 1
)
exit /b 0

:backup_package_files
if /i "%ADMINTRACK_UPDATER_CONFIRM_PACKAGE_BACKUP%"=="1" goto package_backup_approved

echo.
echo Local package.json/package-lock.json changes were detected.
echo The update branch has its own dependency versions and lockfile.
echo I can save your current package files in a timestamped backup folder, then use the branch versions.
choice /C YN /M "Back up local package files and continue"
if errorlevel 2 exit /b 1

:package_backup_approved
for /f "delims=" %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "BACKUP_STAMP=%%T"
if not defined BACKUP_STAMP (
  echo ERROR: Could not create a timestamp for the package backup.
  exit /b 1
)
set "BACKUP_DIR=%PROJECT_DIR%\.admintrack-update-backup-%BACKUP_STAMP%"
if exist "%BACKUP_DIR%" (
  echo ERROR: Backup folder already exists: "%BACKUP_DIR%"
  exit /b 1
)
mkdir "%BACKUP_DIR%" >nul 2>&1
if errorlevel 1 exit /b 1
if exist "%PROJECT_DIR%\package.json" copy /b /y "%PROJECT_DIR%\package.json" "%BACKUP_DIR%\package.json" >nul
if errorlevel 1 exit /b 1
if exist "%PROJECT_DIR%\package-lock.json" copy /b /y "%PROJECT_DIR%\package-lock.json" "%BACKUP_DIR%\package-lock.json" >nul
if errorlevel 1 exit /b 1
echo Local dependency files backed up to: "%BACKUP_DIR%"
exit /b 0

:stage_matching_updater
set "LOCAL_UPDATER_HASH="
set "REMOTE_UPDATER_HASH="
for /f "delims=" %%H in ('git -C "%PROJECT_DIR%" hash-object --path=update.bat -- update.bat 2^>nul') do set "LOCAL_UPDATER_HASH=%%H"
for /f "delims=" %%H in ('git -C "%PROJECT_DIR%" rev-parse "origin/%ADMINTRACK_INSTALLER_BRANCH%:update.bat" 2^>nul') do set "REMOTE_UPDATER_HASH=%%H"
if not defined LOCAL_UPDATER_HASH exit /b 1
if /i not "!LOCAL_UPDATER_HASH!"=="!REMOTE_UPDATER_HASH!" exit /b 1
git -C "%PROJECT_DIR%" add -- update.bat
if errorlevel 1 exit /b 1
set "UPDATER_STAGED=1"
exit /b 0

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
echo ERROR: A local file would be overwritten or the downloaded updater does not match the update branch.
echo No branch switch was done; all local files were left in place.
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
if defined UPDATER_STAGED git -C "%PROJECT_DIR%" restore --staged -- update.bat >nul 2>&1
echo.
echo Updater stopped safely. It ran no database migration or CSV import.
popd
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" pause
exit /b 1
