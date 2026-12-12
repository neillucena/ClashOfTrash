@echo off
rem Builds the Windows .exe (installer + portable) of Clash of Trash into electron\dist
rem Usage:
rem   build-windows-exe.bat            use the existing www\ folder
rem   build-windows-exe.bat refresh    regenerate www\ first (needs SUPABASE_URL and SUPABASE_ANON_KEY set)
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node 20 or newer from https://nodejs.org and try again.
  goto :fail
)

if /i "%~1"=="refresh" (
  if "%SUPABASE_URL%"=="" goto :needenv
  if "%SUPABASE_ANON_KEY%"=="" goto :needenv
  echo === Regenerating www\ ===
  if not exist node_modules ( call npm install || goto :fail )
  call npm run build:mobile || goto :fail
)

cd electron
if not exist node_modules (
  echo === Installing Electron tooling ===
  call npm install || goto :fail
)

echo === Building the Windows app ===
call npm run dist || goto :fail

echo.
echo Done. Your files are in %cd%\dist
explorer "%cd%\dist"
exit /b 0

:needenv
echo Set SUPABASE_URL and SUPABASE_ANON_KEY first, for example:
echo   set SUPABASE_URL=https://YOUR-PROJECT.supabase.co
echo   set SUPABASE_ANON_KEY=YOUR-ANON-KEY
goto :fail

:fail
echo.
echo Build failed. See the messages above.
pause
exit /b 1
