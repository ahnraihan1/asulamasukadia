@echo off
setlocal EnableDelayedExpansion
title RAGE - 1-Click VPS Setup, Update ^& Run
cd /d "%~dp0"

echo ======================================================================
echo   RAGE // 1-CLICK ALL-IN-ONE VPS INSTALLER, UPDATER ^& LAUNCHER
echo ======================================================================
echo.

:: 1. Pastikan Path Node.js, Git & Firefox (baik sistem maupun per-user) terbaca di sesi saat ini
set "NODE_USER_DIR=%LOCALAPPDATA%\Programs\nodejs"
set "GIT_USER_DIR=%LOCALAPPDATA%\Programs\mingit\cmd"
set "PATH=%PATH%;%NODE_USER_DIR%;C:\Program Files\nodejs;%GIT_USER_DIR%;C:\Program Files\Git\cmd;C:\Program Files\Mozilla Firefox;%LOCALAPPDATA%\Mozilla Firefox"

:: 2. Cek & Auto-Install Node.js v24.22.3 LTS via Portable ZIP (tanpa butuh UAC/Admin)
where node >nul 2>nul
if errorlevel 1 call :install_node

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js gagal diinstal otomatis. Silakan cek koneksi internet VPS atau instal manual dari https://nodejs.org/
    pause
    exit /b 1
)

for /f "delims=" %%V in ('node -v') do echo [OK] Node.js siap: %%V

:: 3. Cek & Auto-Install MinGit Portable bila Git belum ada (tanpa butuh UAC/Admin)
where git >nul 2>nul
if errorlevel 1 call :install_git

where git >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Git gagal dipasang otomatis. Silakan instal manual dari https://git-scm.com/downloads
    pause
    exit /b 1
)

for /f "delims=" %%G in ('git --version') do echo [OK] Git siap: %%G

:: Matikan pager less agar 'git log' tidak error di MinGit VPS
call git config --global core.pager "" 2>nul

:: 4. Cek & Auto-Install Mozilla Firefox bila belum ada
set "FF_FOUND="
if exist "C:\Program Files\Mozilla Firefox\firefox.exe" set "FF_FOUND=1"
if exist "C:\Program Files (x86)\Mozilla Firefox\firefox.exe" set "FF_FOUND=1"
if exist "%LOCALAPPDATA%\Mozilla Firefox\firefox.exe" set "FF_FOUND=1"
if not defined FF_FOUND call :install_firefox

:: 5. Hindari clone di dalam System32 bila dijalankan dari Admin CMD default
if /i "%CD%"=="%SystemRoot%\System32" (
    cd /d "%USERPROFILE%"
)

:: 6. Jika file .bat ini dijalankan di luar folder project, otomatis git clone ke folder RAGE
if not exist "package.json" (
    if exist "RAGE\package.json" (
        cd /d "RAGE"
    ) else (
        echo [1/4] Mengunduh repository RAGE dari GitHub ke %CD%\RAGE...
        git clone https://github.com/ahnraihan1/asulamasukadia.git RAGE
        if errorlevel 1 (
            echo [ERROR] Gagal clone repository.
            pause
            exit /b 1
        )
        cd /d "RAGE"
    )
)

:: 7. Tarik update terbaru bila folder ini adalah repo git
if exist ".git" (
    echo [1/4] Menarik update terbaru dari GitHub (git pull^)...
    for /f "delims=" %%D in ('powershell -NoProfile -Command "$p=(Get-Location).Path -replace '\\','/'; Write-Output $p"') do (
        call git config --global --get-all safe.directory 2>nul | findstr /I /X /C:"%%D" >nul || call git config --global --add safe.directory "%%D" 2>nul
    )
    call git -c "safe.directory=*" pull --ff-only
)

:: 8. Install dependensi npm
echo [2/4] Memastikan dependensi npm terinstal...
call npm install
if errorlevel 1 (
    echo [ERROR] Gagal menjalankan npm install.
    pause
    exit /b 1
)

:: 9. Build bundle produksi
echo [3/4] Membangun bundle produksi client ^& server...
call npm run build
if errorlevel 1 (
    echo [ERROR] Gagal menjalankan npm run build.
    pause
    exit /b 1
)

:: 10. Matikan proses node port 4000 lama jika masih menggantung, lalu jalankan RAGE
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"

echo [4/4] Menyalakan RAGE Engine di http://127.0.0.1:4000 ...
start "" "http://127.0.0.1:4000"
call npm start
pause
exit /b 0

:install_node
echo [SETUP] Node.js belum terdeteksi. Mengunduh ^& memasang Node.js v24.22.3 LTS...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $zip=Join-Path $env:TEMP 'node-v24.22.3-win-x64.zip'; $stage=Join-Path $env:TEMP 'node-stage'; $target=Join-Path $env:LOCALAPPDATA 'Programs\nodejs'; Write-Host '[INFO] Mengunduh node-v24.22.3-win-x64.zip...'; (New-Object Net.WebClient).DownloadFile('https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip', $zip); if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }; Expand-Archive -Path $zip -DestinationPath $stage -Force; $exe=Get-ChildItem -Path $stage -Filter 'node.exe' -Recurse | Select-Object -First 1; if (-not $exe) { throw 'node.exe tidak ditemukan.' }; New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null; if (Test-Path $target) { Remove-Item $target -Recurse -Force }; Move-Item -Path $exe.DirectoryName -Destination $target; $cur=[Environment]::GetEnvironmentVariable('Path','User'); if (-not $cur) { $cur='' }; if ($cur.IndexOf($target,[StringComparison]::OrdinalIgnoreCase) -lt 0) { [Environment]::SetEnvironmentVariable('Path', ($cur.TrimEnd(';') + ';' + $target).TrimStart(';'), 'User') }; Remove-Item $zip, $stage -Recurse -Force -EA SilentlyContinue"
set "PATH=%PATH%;%NODE_USER_DIR%;C:\Program Files\nodejs"
exit /b 0

:install_git
echo [SETUP] Git belum terdeteksi. Mengunduh ^& memasang MinGit Portable...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $zip=Join-Path $env:TEMP 'MinGit-2.47.1-64-bit.zip'; $target=Join-Path $env:LOCALAPPDATA 'Programs\mingit'; Write-Host '[INFO] Mengunduh MinGit-2.47.1-64-bit.zip...'; (New-Object Net.WebClient).DownloadFile('https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/MinGit-2.47.1-64-bit.zip', $zip); if (Test-Path $target) { Remove-Item $target -Recurse -Force }; New-Item -ItemType Directory -Force -Path $target | Out-Null; Expand-Archive -Path $zip -DestinationPath $target -Force; $cmdDir=Join-Path $target 'cmd'; $cur=[Environment]::GetEnvironmentVariable('Path','User'); if (-not $cur) { $cur='' }; if ($cur.IndexOf($cmdDir,[StringComparison]::OrdinalIgnoreCase) -lt 0) { [Environment]::SetEnvironmentVariable('Path', ($cur.TrimEnd(';') + ';' + $cmdDir).TrimStart(';'), 'User') }; Remove-Item $zip -Force -EA SilentlyContinue"
set "PATH=%PATH%;%GIT_USER_DIR%;C:\Program Files\Git\cmd"
exit /b 0

:install_firefox
echo [SETUP] Mozilla Firefox belum terdeteksi. Mengunduh ^& menginstal Mozilla Firefox...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $ffExe=Join-Path $env:TEMP 'Firefox-Setup.exe'; (New-Object Net.WebClient).DownloadFile('https://download.mozilla.org/?product=firefox-latest-ssl&os=win64&lang=en-US', $ffExe); Start-Process $ffExe -ArgumentList '-ms' -Wait"
exit /b 0
