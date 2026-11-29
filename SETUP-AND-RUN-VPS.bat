@echo off
setlocal EnableDelayedExpansion
title RAGE - 1-Click VPS Setup, Update ^& Run
cd /d "%~dp0"

echo ======================================================================
echo   RAGE // 1-CLICK ALL-IN-ONE VPS INSTALLER, UPDATER ^& LAUNCHER
echo ======================================================================
echo.

:: 1. Pastikan Path Node.js & Git terbaca di sesi saat ini
set "PATH=%PATH%;C:\Program Files\nodejs;C:\Program Files\Git\cmd;C:\Program Files\Mozilla Firefox"

:: 2. Cek & Auto-Install Node.js v22 LTS bila belum ada
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [SETUP] Node.js belum terdeteksi. Mengunduh ^& menginstal Node.js v22.14.0 LTS...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " ^
      "$msiJoin = Join-Path $env:TEMP 'node-v22-x64.msi'; " ^
      "Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi' -OutFile $msiJoin; " ^
      "Start-Process msiexec.exe -ArgumentList '/i', $msiJoin, '/qn', '/norestart' -Wait"
    set "PATH=%PATH%;C:\Program Files\nodejs"
)

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js gagal diinstal otomatis. Silakan instal manual dari https://nodejs.org/
    pause
    exit /b 1
)

:: 3. Cek & Auto-Install Git bila belum ada
where git >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [SETUP] Git belum terdeteksi. Mencoba menginstal Git...
    where winget >nul 2>nul
    if %ERRORLEVEL% EQU 0 (
        winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements --silent
    ) else (
        powershell -NoProfile -ExecutionPolicy Bypass -Command ^
          "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " ^
          "$gitExe = Join-Path $env:TEMP 'Git-Setup.exe'; " ^
          "Invoke-WebRequest -Uri 'https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/Git-2.47.1-64-bit.exe' -OutFile $gitExe; " ^
          "Start-Process $gitExe -ArgumentList '/VERYSILENT', '/NORESTART' -Wait"
    )
    set "PATH=%PATH%;C:\Program Files\Git\cmd"
)

:: 4. Cek & Auto-Install Mozilla Firefox bila belum ada
if not exist "C:\Program Files\Mozilla Firefox\firefox.exe" (
    if not exist "C:\Program Files (x86)\Mozilla Firefox\firefox.exe" (
        echo [SETUP] Mozilla Firefox belum terdeteksi. Mengunduh ^& menginstal Mozilla Firefox...
        powershell -NoProfile -ExecutionPolicy Bypass -Command ^
          "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " ^
          "$ffExe = Join-Path $env:TEMP 'Firefox-Setup.exe'; " ^
          "Invoke-WebRequest -Uri 'https://download.mozilla.org/?product=firefox-latest-ssl&os=win64&lang=en-US' -OutFile $ffExe; " ^
          "Start-Process $ffExe -ArgumentList '-ms' -Wait"
    )
)

:: 5. Jika file .bat ini dijalankan di luar folder project, otomatis git clone ke folder RAGE
if not exist "package.json" (
    if exist "RAGE\package.json" (
        cd /d "RAGE"
    ) else (
        echo [1/4] Mengunduh repository RAGE dari GitHub...
        git clone https://github.com/ahnraihan1/asulamasukadia.git RAGE
        if %ERRORLEVEL% NEQ 0 (
            echo [ERROR] Gagal clone repository.
            pause
            exit /b 1
        )
        cd /d "RAGE"
    )
)

:: 6. Tarik update terbaru bila folder ini adalah repo git
if exist ".git" (
    echo [1/4] Menarik update terbaru dari GitHub (git pull)...
    call git pull --ff-only
)

:: 7. Install dependensi npm
echo [2/4] Memastikan dependensi npm terinstal...
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Gagal menjalankan npm install.
    pause
    exit /b 1
)

:: 8. Build bundle produksi
echo [3/4] Membangun bundle produksi client ^& server...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Gagal menjalankan npm run build.
    pause
    exit /b 1
)

:: 9. Matikan proses node port 4000 lama jika masih menggantung, lalu jalankan RAGE
powershell -NoProfile -Command ^
  "Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"

echo [4/4] Menyalakan RAGE Engine di http://127.0.0.1:4000 ...
start "" "http://127.0.0.1:4000"
call npm start
pause
