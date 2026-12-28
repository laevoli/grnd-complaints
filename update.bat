@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem One-file safe installer/updater for the current AdminTrack PR branch.
rem Always works in a separate sibling clone; the source project and its data stay untouched.

set "DEFAULT_REPO_URL=https://github.com/laevoli/grnd-complaints.git"
set "DEFAULT_BRANCH=arena/53471627-grnd-complaints"
if not defined ADMINTRACK_INSTALLER_REPO_URL set "ADMINTRACK_INSTALLER_REPO_URL=%DEFAULT_REPO_URL%"
if not defined ADMINTRACK_INSTALLER_BRANCH set "ADMINTRACK_INSTALLER_BRANCH=%DEFAULT_BRANCH%"

pushd "%~dp0" >nul
set "SOURCE_DIR=%CD%"
set "TARGET_DIR="

if defined ADMINTRACK_INSTALLER_TARGET (
  set "TARGET_DIR=%ADMINTRACK_INSTALLER_TARGET%"
) else (
  for %%I in ("%SOURCE_DIR%\..") do set "PARENT_DIR=%%~fI"
  set "TARGET_DIR=!PARENT_DIR!\grnd-complaints-latest"
)
for %%I in ("%TARGET_DIR%") do set "TARGET_DIR=%%~fI"
if /i "%SOURCE_DIR%"=="%TARGET_DIR%" goto same_directory

echo.
echo === AdminTrack safe installer and updater ===
echo Branch: %ADMINTRACK_INSTALLER_BRANCH%
echo Separate install folder: "%TARGET_DIR%"
echo Your current project, local files, Excel data, and PostgreSQL are not replaced.
echo No CSV import or database migration is run.
echo The local preview is launched in read-only mode; API writes are blocked.
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" echo Stop any other npm run dev window first if it is using port 3000.

where git >nul 2>&1
if errorlevel 1 goto no_git
where npm >nul 2>&1
if errorlevel 1 goto no_npm
where node >nul 2>&1
if errorlevel 1 goto no_node
node -e "const [major, minor] = process.versions.node.split('.').map(Number); if (major < 22 || (major === 22 && minor < 19)) process.exit(1)"
if errorlevel 1 goto old_node

if not exist "%TARGET_DIR%" (
  echo.
  echo Cloning the published branch into a separate folder...
  git clone --single-branch --branch "%ADMINTRACK_INSTALLER_BRANCH%" "%ADMINTRACK_INSTALLER_REPO_URL%" "%TARGET_DIR%"
  if errorlevel 1 goto clone_failed
  set "DEPENDENCIES_CHANGED=1"
) else (
  git -C "%TARGET_DIR%" rev-parse --is-inside-work-tree >nul 2>&1
  if errorlevel 1 goto target_not_git
  for /f "delims=" %%B in ('git -C "%TARGET_DIR%" branch --show-current') do set "TARGET_BRANCH=%%B"
  if /i not "!TARGET_BRANCH!"=="%ADMINTRACK_INSTALLER_BRANCH%" goto wrong_branch

  rem Never update a clone if it tracks a local environment/secrets file.
  for %%E in (.env .env.local .env.development .env.production .env.test .env.staging .env.development.local .env.production.local .env.test.local .env.staging.local) do (
    git -C "%TARGET_DIR%" ls-files --error-unmatch "%%E" >nul 2>&1
    if not errorlevel 1 (
      echo ERROR: %%E is tracked in the install folder. Nothing was updated.
      goto stop_error
    )
  )
  git -C "%TARGET_DIR%" diff --quiet
  if errorlevel 1 goto local_changes
  git -C "%TARGET_DIR%" diff --cached --quiet
  if errorlevel 1 goto local_changes

  git -C "%TARGET_DIR%" fetch origin "+refs/heads/%ADMINTRACK_INSTALLER_BRANCH%:refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
  if errorlevel 1 goto fetch_failed
  git -C "%TARGET_DIR%" show-ref --verify --quiet "refs/remotes/origin/%ADMINTRACK_INSTALLER_BRANCH%"
  if errorlevel 1 goto no_remote_branch

  rem Refuse to overwrite any existing untracked/ignored local file.
  for /f "delims=" %%F in ('git -C "%TARGET_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%"') do (
    set "RELATIVE_PATH=%%F"
    set "RELATIVE_PATH=!RELATIVE_PATH:/=\!"
    if exist "%TARGET_DIR%\!RELATIVE_PATH!" (
      git -C "%TARGET_DIR%" ls-files --error-unmatch "%%F" >nul 2>&1
      if errorlevel 1 (
        echo ERROR: A local file would be overwritten: %%F
        goto local_file_conflict
      )
    )
  )

  git -C "%TARGET_DIR%" merge-base --is-ancestor HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%"
  if errorlevel 1 goto branch_diverged

  set "DEPENDENCIES_CHANGED="
  if not exist "%TARGET_DIR%\node_modules" set "DEPENDENCIES_CHANGED=1"
  for /f "delims=" %%F in ('git -C "%TARGET_DIR%" diff --name-only HEAD "origin/%ADMINTRACK_INSTALLER_BRANCH%" -- package.json package-lock.json') do set "DEPENDENCIES_CHANGED=1"

  git -C "%TARGET_DIR%" merge --ff-only "origin/%ADMINTRACK_INSTALLER_BRANCH%"
  if errorlevel 1 goto merge_failed
)

call :copy_env_if_requested
if errorlevel 1 goto env_copy_failed

if not exist "%TARGET_DIR%\node_modules" set "DEPENDENCIES_CHANGED=1"
if defined DEPENDENCIES_CHANGED (
  echo.
  echo Installing locked npm dependencies in the separate install folder...
  pushd "%TARGET_DIR%" >nul
  call npm ci
  set "NPM_EXIT=!ERRORLEVEL!"
  popd
  if not "!NPM_EXIT!"=="0" goto npm_failed
)

echo.
echo Checking TypeScript...
pushd "%TARGET_DIR%" >nul
call npm run typecheck
set "CHECK_EXIT=!ERRORLEVEL!"
if not "!CHECK_EXIT!"=="0" (
  popd
  goto checks_failed
)

echo.
echo Running lint...
call npm run lint
set "CHECK_EXIT=!ERRORLEVEL!"
if not "!CHECK_EXIT!"=="0" (
  popd
  goto checks_failed
)
popd

if /i not "%ADMINTRACK_UPDATER_OPEN_VSCODE%"=="0" (
  where code >nul 2>&1
  if not errorlevel 1 start "" code -n "%TARGET_DIR%"
)

echo.
echo Starting the latest local site in READ-ONLY mode.
echo Next.js prints the local address below. Press Ctrl+C to stop the server.
set "ADMINTRACK_READ_ONLY=true"
pushd "%TARGET_DIR%" >nul
call npm run dev
set "EXIT_CODE=!ERRORLEVEL!"
popd
popd
exit /b !EXIT_CODE!

:copy_env_if_requested
if not exist "%SOURCE_DIR%\.env.local" exit /b 0
if exist "%TARGET_DIR%\.env.local" (
  echo Existing install .env.local found; it was left untouched.
  exit /b 0
)
if /i "%ADMINTRACK_INSTALLER_COPY_ENV%"=="no" exit /b 0
if /i "%ADMINTRACK_INSTALLER_COPY_ENV%"=="0" exit /b 0
if /i "%ADMINTRACK_INSTALLER_COPY_ENV%"=="yes" goto copy_env_file
if /i "%ADMINTRACK_INSTALLER_COPY_ENV%"=="1" goto copy_env_file
if /i "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" exit /b 0

echo.
echo A .env.local was found beside this installer.
echo You may copy it to the separate read-only preview folder; the original stays unchanged.
choice /C YN /M "Copy .env.local to the install folder"
if errorlevel 2 exit /b 0
:copy_env_file
copy /b /y "%SOURCE_DIR%\.env.local" "%TARGET_DIR%\.env.local" >nul
if errorlevel 1 exit /b 1
echo .env.local copied to the separate install folder. The original is unchanged.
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
:clone_failed
echo ERROR: Could not clone the selected branch. Check network and GitHub access.
goto stop_error
:target_not_git
echo ERROR: The install folder exists but is not a Git clone. Nothing there was changed.
goto stop_error
:wrong_branch
echo ERROR: The install folder is on !TARGET_BRANCH!, not %ADMINTRACK_INSTALLER_BRANCH%.
echo No files were changed.
goto stop_error
:local_changes
echo ERROR: The install folder contains tracked local changes. Nothing was updated.
git -C "%TARGET_DIR%" status --short
goto stop_error
:fetch_failed
echo ERROR: Could not fetch from origin. Check network and GitHub access.
goto stop_error
:no_remote_branch
echo ERROR: The expected remote branch was not found.
goto stop_error
:local_file_conflict
echo Back up or move that local file, then run this updater again. No merge was done.
goto stop_error
:branch_diverged
echo ERROR: The install branch diverged. Fast-forward-only update refused; no reset was attempted.
goto stop_error
:merge_failed
echo ERROR: Fast-forward update failed. No reset or forced overwrite was attempted.
goto stop_error
:env_copy_failed
echo ERROR: Could not copy .env.local. The original file was not changed.
goto stop_error
:npm_failed
echo ERROR: npm ci failed. Source files remain in the separate install folder.
goto stop_error
:checks_failed
echo ERROR: A code check failed. The server was not started.
goto stop_error
:same_directory
echo ERROR: The install folder must be separate from the folder containing this BAT.
goto stop_error
:stop_error
echo.
echo Installer stopped safely. It ran no migration or CSV import and changed no PostgreSQL data.
popd
if /i not "%ADMINTRACK_UPDATER_NO_PAUSE%"=="1" pause
exit /b 1
