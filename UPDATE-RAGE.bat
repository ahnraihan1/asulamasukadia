@echo off
title RAGE - Update ^& Build dari GitHub
cd /d "%~dp0"
set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs;C:\Program Files\nodejs;%LOCALAPPDATA%\Programs\mingit\cmd;C:\Program Files\Git\cmd"

echo ==========================================================
echo   RAGE // UPDATE DARI GITHUB ^& REBUILD
echo ==========================================================

where git >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Git belum terinstal di PC ini!
    echo Silakan instal Git dari https://git-scm.com/downloads
    pause
    exit /b 1
)

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js belum terinstal di PC ini!
    echo Silakan instal Node.js v22.13+ / v24 LTS dari https://nodejs.org/
    pause
    exit /b 1
)

echo [1/3] Mengambil update terbaru dari GitHub (git pull)...
for /f "delims=" %%D in ('powershell -NoProfile -Command "$p=(Get-Location).Path -replace '\\','/'; Write-Output $p"') do (
    call git config --global --get-all safe.directory 2>nul | findstr /I /X /C:"%%D" >nul || call git config --global --add safe.directory "%%D" 2>nul
)
call git -c "safe.directory=*" checkout -- package-lock.json 2>nul
call git -c "safe.directory=*" pull --ff-only
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Gagal menjalankan git pull. Pastikan tidak ada konflik lokal.
    pause
    exit /b 1
)

echo [2/3] Memastikan dependensi npm lengkap...
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Gagal menjalankan npm install.
    pause
    exit /b 1
)
call node scripts\patch-fpgen-zstd.cjs
call git -c "safe.directory=*" checkout -- package-lock.json 2>nul

echo [3/3] Membangun ulang client dan server...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Gagal menjalankan npm run build.
    pause
    exit /b 1
)

echo.
echo [SELESAI] Update berhasil! Jalankan START-RAGE.bat untuk membuka RAGE.
pause
