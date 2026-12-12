@echo off
rem Publishes a game update to your players.
rem Builds game-update\ (manifest + changed files) from www\, commits it and pushes it to GitHub.
rem Players get it the next time they open the game.
rem Usage:
rem   publish-update.bat            use the existing www\ folder
rem   publish-update.bat refresh    regenerate www\ first (needs SUPABASE_URL and SUPABASE_ANON_KEY set)
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node 20 or newer from https://nodejs.org and try again.
  goto :fail
)
where git >nul 2>nul
if errorlevel 1 (
  echo Git was not found. Install it from https://git-scm.com and try again.
  goto :fail
)

if /i "%~1"=="refresh" (
  if "%SUPABASE_URL%"=="" goto :needenv
  if "%SUPABASE_ANON_KEY%"=="" goto :needenv
  echo === Regenerating www\ ===
  call npm run build:mobile || goto :fail
)

echo === Building the update ===
node electron\make-manifest.js || goto :fail

git add game-update || goto :fail
git diff --cached --quiet -- game-update
if not errorlevel 1 (
  echo.
  echo Nothing changed since the last update. Nothing to publish.
  pause
  exit /b 0
)

echo === Publishing to GitHub ===
git commit -m "Game update" -- game-update || goto :fail
git push || goto :fail

echo.
echo Done. Players receive the update the next time they open the game.
echo (GitHub can take a few minutes to show the new files.)
pause
exit /b 0

:needenv
echo Set SUPABASE_URL and SUPABASE_ANON_KEY first, for example:
echo   set SUPABASE_URL=https://YOUR-PROJECT.supabase.co
echo   set SUPABASE_ANON_KEY=YOUR-ANON-KEY
goto :fail

:fail
echo.
echo Publish failed. See the messages above.
pause
exit /b 1
