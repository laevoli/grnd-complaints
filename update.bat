@echo off
setlocal EnableExtensions DisableDelayedExpansion
if /i "%~1"=="__ADMINTRACK_SAFE_COPY__" goto safe_copy_entry
set "ADMINTRACK_UPDATER_ROOT=%~dp0"
set "SAFE_UPDATER=%TEMP%\admintrack-update-%RANDOM%-%RANDOM%.bat"
copy /b "%~f0" "%SAFE_UPDATER%" >nul
if errorlevel 1 (
  echo ERROR: Could not create a temporary copy of update.bat. Nothing was changed.
  del /q "%SAFE_UPDATER%" >nul 2>&1
  exit /b 1
)
echo Starting the updater from a temporary copy so Git can safely update this file.
call "%SAFE_UPDATER%" __ADMINTRACK_SAFE_COPY__
set "SAFE_EXIT_CODE=%ERRORLEVEL%"
exit /b %SAFE_EXIT_CODE%

:safe_copy_entry
setlocal EnableExtensions EnableDelayedExpansion
set "UPDATER_STAGED="
set "MATCHING_UPDATER="
set "CURRENT_BRANCH="

rem Update the existing Git working copy in place. Never clone a new project folder.
set "DEFAULT_BRANCH=arena/53471627-grnd-complaints"
if not defined ADMINTRACK_INSTALLER_BRANCH set "ADMINTRACK_INSTALLER_BRANCH=%DEFAULT_BRANCH%"

pushd "%ADMINTRACK_UPDATER_ROOT%" >nul
set "PROJECT_DIR=%CD%"

echo.
echo === AdminTrack in-place updater ===
echo Project folder: "%PROJECT_DIR%"
echo Update branch: %ADMINTRACK_INSTALLER_BRANCH%
echo This updater will not create another project folder.
echo Untracked files are kept; conflicting local data stops the update.
echo No migrations, CSV imports, or automatic owner-account changes are run.
echo The app uses the configured ADMINTRACK_READ_ONLY setting; use false for normal work.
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

rem Never let Git replace a tracked environment file, regardless of its suffix or subfolder.
for /f "delims=" %%E in ('git -C "%PROJECT_DIR%" ls-files -- .env ".env.*" ":(glob)**/.env*" 2^>nul') do (
  if /i not "%%E"==".env.example" (
    echo ERROR: %%E is a tracked environment file. Nothing was changed.
    goto stop_error
  )
)

git -C "%PROJECT_DIR%" fetch origin "+refs/heads/%ADMINTRACK_INSTALLER_BRANCH%:refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto fetch_failed
git -C "%PROJECT_DIR%" show-ref --verify --quiet "refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto no_remote_branch

rem Require a fast-forward path from this checkout to the published update.
git -C "%PROJECT_DIR%" merge-base --is-ancestor HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%"
if errorlevel 1 goto branch_diverged

rem An ignored/untracked page inside an API route survives Git branch switching and breaks Next.js routing.
if exist "%PROJECT_DIR%\src\app\api\auth\register\page.tsx" (
  git -C "%PROJECT_DIR%" ls-files --error-unmatch "src/app/api/auth/register/page.tsx" >nul 2>&1
  if errorlevel 1 goto misplaced_register_page
)

rem Check local-file collisions before backing up/restoring tracked files.
set "MATCHING_UPDATER="
set "MATCHING_UPDATER_CANDIDATE="
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%" 2^>nul') do (
  set "RELATIVE_PATH=%%F"
  set "RELATIVE_PATH=!RELATIVE_PATH:/=\!"
  if exist "%PROJECT_DIR%\!RELATIVE_PATH!" (
    git -C "%PROJECT_DIR%" ls-files --error-unmatch "%%F" >nul 2>&1
    if errorlevel 1 (
      if /i "%%F"=="update.bat" (
        set "MATCHING_UPDATER_CANDIDATE=1"
      ) else (
        echo ERROR: A local file would be overwritten: %%F
        goto local_file_conflict
      )
    )
  )
)
if not defined MATCHING_UPDATER_CANDIDATE goto updater_verification_done
call :verify_matching_updater
if errorlevel 1 goto local_file_conflict
:updater_verification_done

rem Detect dependency changes before switching branches, while HEAD is still the old version.
set "DEPENDENCIES_CHANGED="
if not exist "%PROJECT_DIR%\node_modules" set "DEPENDENCIES_CHANGED=1"
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%" -- package.json package-lock.json 2^>nul') do set "DEPENDENCIES_CHANGED=1"

rem Back up tracked edits, then restore tracked paths so Git can switch safely.
call :backup_and_restore_tracked_files
if errorlevel 1 goto stop_error

rem Adopt the exact verified remote blob instead of staging the running batch file from disk.
if not defined MATCHING_UPDATER goto updater_staging_done
git -C "%PROJECT_DIR%" update-index --add --cacheinfo 100644 !REMOTE_UPDATER_HASH! update.bat
if errorlevel 1 goto updater_stage_failed
set "UPDATER_STAGED=1"
:updater_staging_done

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
echo Generating current Next.js route types...
call npm run typegen
if errorlevel 1 goto checks_failed

echo.
echo Checking TypeScript...
call npm run typecheck
if errorlevel 1 goto checks_failed

echo.
echo Running lint...
call npm run lint
if errorlevel 1 goto checks_failed

echo.
echo Running security and behavior tests...
call npm test
if errorlevel 1 goto checks_failed

echo.
echo Updated in this folder; no new project folder was created.
echo Starting the local site with its configured mode. Set ADMINTRACK_READ_ONLY=false in .env.local for normal work.
echo Press Ctrl+C to stop it.
call npm run dev
set "EXIT_CODE=!ERRORLEVEL!"
popd
del /q "%~f0" >nul 2>&1
exit /b !EXIT_CODE!

:backup_and_restore_tracked_files
git -C "%PROJECT_DIR%" diff --cached --quiet 2>nul
if errorlevel 1 (
  echo ERROR: Staged changes were found. Nothing was changed.
  git -C "%PROJECT_DIR%" status --short
  exit /b 1
)
set "TRACKED_CHANGES="
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD 2^>nul') do set "TRACKED_CHANGES=1"
if not defined TRACKED_CHANGES exit /b 0

if /i "%ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP%"=="1" goto tracked_backup_approved
if /i "%ADMINTRACK_UPDATER_CONFIRM_TRACKED_BACKUP%"=="0" goto tracked_backup_declined
echo.
echo Tracked local changes were found. I can back them up before replacing them with the update-branch versions.
echo The backup will contain copies of changed files and a Git patch; unrelated untracked files stay in place.
choice /C YN /M "Create a backup and continue"
if errorlevel 2 goto tracked_backup_declined

:tracked_backup_approved
set "BACKUP_STAMP="
for /f "delims=" %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "BACKUP_STAMP=%%T"
if not defined BACKUP_STAMP (
  echo ERROR: Could not create a timestamp for the tracked-file backup.
  exit /b 1
)
set "BACKUP_DIR=%PROJECT_DIR%\.admintrack-update-backup-%BACKUP_STAMP%"
if exist "%BACKUP_DIR%" (
  echo ERROR: Backup folder already exists: "%BACKUP_DIR%"
  exit /b 1
)
mkdir "%BACKUP_DIR%" >nul 2>&1
if errorlevel 1 exit /b 1
git -C "%PROJECT_DIR%" diff --binary HEAD > "%BACKUP_DIR%\tracked-changes.patch" 2>nul
if errorlevel 1 exit /b 1
set "BACKUP_COPY_FAILED="
for /f "delims=" %%F in ('git -C "%PROJECT_DIR%" diff --name-only HEAD 2^>nul') do (
  set "BACKUP_RELATIVE=%%F"
  set "BACKUP_RELATIVE=!BACKUP_RELATIVE:/=\!"
  for %%D in ("%BACKUP_DIR%\!BACKUP_RELATIVE!") do if not exist "%%~dpD" mkdir "%%~dpD" >nul 2>&1
  if exist "%PROJECT_DIR%\!BACKUP_RELATIVE!" (
    copy /b /y "%PROJECT_DIR%\!BACKUP_RELATIVE!" "%BACKUP_DIR%\!BACKUP_RELATIVE!" >nul
    if errorlevel 1 set "BACKUP_COPY_FAILED=1"
  )
)
if defined BACKUP_COPY_FAILED (
  echo ERROR: Could not copy every modified tracked file. The original project files were left untouched.
  echo Partial backup location: "%BACKUP_DIR%"
  exit /b 1
)
echo Tracked changes backed up to: "%BACKUP_DIR%"

git -C "%PROJECT_DIR%" restore --worktree -- . 2>nul
if errorlevel 1 (
  echo ERROR: Could not restore tracked files safely. Backup remains at "%BACKUP_DIR%".
  exit /b 1
)
git -C "%PROJECT_DIR%" diff --quiet 2>nul
if errorlevel 1 (
  echo ERROR: Tracked changes remain after restoring from Git. Backup remains at "%BACKUP_DIR%".
  git -C "%PROJECT_DIR%" status --short
  exit /b 1
)
exit /b 0

:tracked_backup_declined
echo Update cancelled. No tracked files were changed and no backup was created.
exit /b 1

:verify_matching_updater
set "LOCAL_UPDATER_HASH="
set "REMOTE_UPDATER_HASH="
for /f "delims=" %%H in ('git -C "%PROJECT_DIR%" -c "core.autocrlf=true" hash-object --path=update.bat -- update.bat') do set "LOCAL_UPDATER_HASH=%%H"
for /f "delims=" %%H in ('git -C "%PROJECT_DIR%" rev-parse "origin/%ADMINTRACK_INSTALLER_BRANCH%:update.bat"') do set "REMOTE_UPDATER_HASH=%%H"
if not defined LOCAL_UPDATER_HASH (
  echo Could not calculate the local updater hash.
  echo Published updater hash: !REMOTE_UPDATER_HASH!
  exit /b 1
)
if not defined REMOTE_UPDATER_HASH (
  echo Could not read the published updater hash from the update branch.
  echo Local normalized updater hash: !LOCAL_UPDATER_HASH!
  exit /b 1
)
if /i not "!LOCAL_UPDATER_HASH!"=="!REMOTE_UPDATER_HASH!" (
  echo Downloaded update.bat does not match the published update-branch file.
  echo Local normalized hash: !LOCAL_UPDATER_HASH!
  echo Published file hash: !REMOTE_UPDATER_HASH!
  exit /b 1
)
set "MATCHING_UPDATER=1"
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
:misplaced_register_page
echo ERROR: Found src\app\api\auth\register\page.tsx beside the registration API route.
echo The user-facing page belongs at src\app\register\page.tsx. Back up and move this local API-folder page before updating.
goto stop_error
:local_file_conflict
echo ERROR: A local file would be overwritten or the downloaded updater does not match the update branch.
echo No branch switch was done; all local files were left in place.
goto stop_error
:updater_stage_failed
echo ERROR: The downloaded update.bat could not be staged safely.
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
del /q "%~f0" >nul 2>&1
exit /b 1
