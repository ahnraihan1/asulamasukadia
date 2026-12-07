@echo off
setlocal EnableDelayedExpansion
title RAGE - 1-Click Setup Google Chrome ^& Ekstensi VPS
cd /d "%~dp0"

echo ======================================================================
echo   RAGE // 1-CLICK SETUP GOOGLE CHROME ^& EKSTENSI UNTUK VPS WINDOWS
echo ======================================================================
echo.

:: 1. Pastikan Path Node.js, Git & Chrome terbaca di sesi ini
set "NODE_USER_DIR=%LOCALAPPDATA%\Programs\nodejs"
set "GIT_USER_DIR=%LOCALAPPDATA%\Programs\mingit\cmd"
set "PATH=%PATH%;%NODE_USER_DIR%;C:\Program Files\nodejs;%GIT_USER_DIR%;C:\Program Files\Git\cmd;C:\Program Files\Google\Chrome\Application;C:\Program Files (x86)\Google\Chrome\Application;%LOCALAPPDATA%\Google\Chrome\Application"

:: 2. Auto-install Node.js v24 LTS bila belum ada
where node >nul 2>nul
if errorlevel 1 call :install_node
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js belum terinstal. Jalankan SETUP-AND-RUN-VPS.bat atau instal dari https://nodejs.org/
    pause
    exit /b 1
)
for /f "delims=" %%V in ('node -v') do echo [OK] Node.js siap: %%V

:: 3. Auto-install Git Portable bila belum ada
where git >nul 2>nul
if errorlevel 1 call :install_git

:: 4. Hindari berjalan di System32 jika dibuka via Admin CMD
if /i "%CD%"=="%SystemRoot%\System32" cd /d "%USERPROFILE%\Desktop"

:: 5. Pastikan berada di folder repo RAGE
if not exist "package.json" (
    if exist "RAGE\package.json" (
        cd /d "RAGE"
    ) else (
        where git >nul 2>nul
        if errorlevel 1 (
            echo [ERROR] Folder RAGE tidak ditemukan dan Git tidak tersedia.
            pause
            exit /b 1
        )
        echo [1/5] Mengunduh repository RAGE dari GitHub ke %CD%\RAGE...
        git clone https://github.com/ahnraihan1/asulamasukadia.git RAGE
        if errorlevel 1 (
            echo [ERROR] Gagal clone repository RAGE.
            pause
            exit /b 1
        )
        cd /d "RAGE"
    )
)

:: 6. Cek & Auto-Install Google Chrome (64-bit resmi) bila belum ada
call :detect_chrome
if not defined CHROME_EXE call :install_chrome
call :detect_chrome
if not defined CHROME_EXE (
    echo [ERROR] Google Chrome gagal dipasang otomatis. Silakan instal manual dari https://www.google.com/chrome/
    pause
    exit /b 1
)
echo [OK] Google Chrome siap: %CHROME_EXE%

:: 7. Pastikan dependensi & build server sudah siap
if not exist "node_modules" (
    echo [2/5] Menginstal dependensi npm...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install gagal.
        pause
        exit /b 1
    )
)
if not exist "dist\server\services\chromeMainManualService.js" (
    echo [2/5] Membangun bundle client ^& server RAGE...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] npm run build gagal.
        pause
        exit /b 1
    )
)

:: 8. Siapkan ekstensi Autofill RAGE Chrome Utama (v2.0.5) & OMOcaptcha MV3 Drop-in
echo.
echo [3/5] Menyiapkan ekstensi Roblox Form Autofill — RAGE Chrome Utama...
set "OMO_KEY="
set /p "OMO_KEY=Masukkan API Key OMOcaptcha Anda (kosongkan ^& Enter jika sudah pasang dari Web Store): "

set "RAGE_SETUP_OMO_KEY=%OMO_KEY%"
node -e "const fs=require('node:fs'), path=require('node:path'); const { ensureChromeMainAutofillExtension } = require('./dist/server/services/chromeMainManualService.js'); const { ensureBundledChromiumExtensionsPrepared } = require('./dist/server/services/fingerprintChromiumService.js'); const extDir = ensureChromeMainAutofillExtension('http://127.0.0.1:4000', undefined, { stripDecorativeMedia: true }); console.log('[OK] Ekstensi Autofill RAGE siap di: ' + extDir); const omoKey = (process.env.RAGE_SETUP_OMO_KEY || '').trim(); if (omoKey) { const bundled = ensureBundledChromiumExtensionsPrepared(omoKey); if (bundled.omoDir && fs.existsSync(bundled.omoDir)) { const dropInOmo = path.resolve('data', 'chrome_extensions', 'omocaptcha'); fs.rmSync(dropInOmo, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dropInOmo), { recursive: true }); fs.cpSync(bundled.omoDir, dropInOmo, { recursive: true, force: true }); console.log('[OK] OMOcaptcha MV3 + API Key otomatis dipasang ke folder drop-in: ' + dropInOmo); } else { console.log('[WARN] Asset OMOcaptcha bundled tidak ditemukan.'); } } else { console.log('[INFO] API Key OMOcaptcha dilewati (akan memakai OMOcaptcha dari Chrome Utama jika ada).'); }"
if errorlevel 1 (
    echo [ERROR] Gagal menyiapkan ekstensi Chrome RAGE.
    pause
    exit /b 1
)

set "AUTOFILL_EXT_DIR=%CD%\data\chrome_main_autofill_ext\rage-chrome-autofill"
set "OMO_DROPIN_DIR=%CD%\data\chrome_extensions\omocaptcha"

:: 9. Inisialisasi profil Chrome Utama jika VPS baru (belum pernah buka Chrome sama sekali)
if not exist "%LOCALAPPDATA%\Google\Chrome\User Data\Default" (
    echo [4/5] Membuat profil awal Google Chrome Utama di VPS...
    start "" "%CHROME_EXE%" --no-first-run --no-default-browser-check about:blank
    timeout /t 4 /nobreak >nul
    taskkill /IM chrome.exe /F >nul 2>nul
    timeout /t 1 /nobreak >nul
)

:: 10. Opsi buka chrome://extensions bila user ingin pakai Mode Chrome Murni (Load unpacked manual)
echo.
echo ======================================================================
echo   PILIHAN SETUP CHROME UTAMA:
echo   - Jika memakai mode NORMAL (disarankan, tanpa centang Chrome Murni):
echo     Ekstensi Autofill + OMOcaptcha drop-in SUDAH OTOMATIS TERPASANG!
echo   - Jika ingin memakai centang "Chrome Murni Tanpa Remote Debugging Port":
echo     Pilih [Y] di bawah untuk membuka chrome://extensions ^& Load unpacked.
echo     Path ekstensi Autofill sudah disalin otomatis ke Clipboard Anda:
echo     %AUTOFILL_EXT_DIR%
echo ======================================================================
echo %AUTOFILL_EXT_DIR%| clip
set "OPEN_EXT="
set /p "OPEN_EXT=Buka chrome://extensions di Chrome Utama sekarang untuk Load unpacked? [y/N]: "
if /i "%OPEN_EXT%"=="Y" (
    echo [INFO] Membuka Chrome Utama di chrome://extensions ...
    echo        1. Nyalakan Developer Mode (kanan atas)
    echo        2. Klik "Load unpacked" ^> tekan Ctrl+V ^> Enter
    if exist "%OMO_DROPIN_DIR%\manifest.json" (
        echo        3. (Opsional) Klik "Load unpacked" lagi ke: %OMO_DROPIN_DIR%
    )
    echo        4. TUTUP seluruh jendela Chrome Utama, lalu tekan tombol apa saja di sini.
    start "" "%CHROME_EXE%" "chrome://extensions/"
    pause
    taskkill /IM chrome.exe /F >nul 2>nul
    timeout /t 1 /nobreak >nul
)

:: 11. Clone & sinkronkan profil Chrome Utama ke Worker 1..10
echo.
echo [5/5] Meng-clone profil Chrome Utama ^& ekstensi ke Worker #1..#10...
node -e "const { BrowserAssistService } = require('./dist/server/services/browserAssistService.js'); const res = BrowserAssistService.syncChromeExtensionsToAllWorkers(10); console.log('[OK] Sinkronisasi selesai untuk ' + res.syncedWorkers + ' worker. Terdeteksi ' + res.info.extensions.length + ' ekstensi:'); for (const e of res.info.extensions) { console.log('     - ' + e.name + ' (' + e.version + ' · ' + e.source + ')'); }"

echo.
echo ======================================================================
echo   [SELESAI] Google Chrome ^& Ekstensi RAGE VPS siap digunakan!
echo   Jalankan START-RAGE.bat (lokal) atau START-RAGE-REMOTE.bat (HP/PC).
echo ======================================================================
pause
exit /b 0

:detect_chrome
set "CHROME_EXE="
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
exit /b 0

:install_chrome
echo [SETUP] Google Chrome belum terdeteksi. Mengunduh ^& memasang Google Chrome 64-bit resmi...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $msi=Join-Path $env:TEMP 'GoogleChromeStandaloneEnterprise64.msi'; Write-Host '[INFO] Mengunduh GoogleChromeStandaloneEnterprise64.msi...'; (New-Object Net.WebClient).DownloadFile('https://dl.google.com/dl/chrome/install/googlechromestandaloneenterprise64.msi', $msi); Write-Host '[INFO] Memasang Google Chrome (silent)...'; $p=Start-Process msiexec.exe -ArgumentList '/i', ('\"'+$msi+'\"'), '/qn', '/norestart' -Wait -PassThru; Remove-Item $msi -Force -EA SilentlyContinue; if ($p.ExitCode -ne 0) { Write-Host '[WARN] MSI exit code:' $p.ExitCode }"
call :detect_chrome
if not defined CHROME_EXE (
    echo [SETUP] Mencoba installer Chrome per-user (tanpa Admin)...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $exe=Join-Path $env:TEMP 'ChromeSetup.exe'; (New-Object Net.WebClient).DownloadFile('https://dl.google.com/chrome/install/latest/chrome_installer.exe', $exe); Start-Process $exe -ArgumentList '/silent','/install' -Wait; Remove-Item $exe -Force -EA SilentlyContinue"
)
exit /b 0

:install_node
echo [SETUP] Node.js belum terdeteksi. Mengunduh ^& memasang Node.js v24.22.3 LTS...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $zip=Join-Path $env:TEMP 'node-v24.22.3-win-x64.zip'; $stage=Join-Path $env:TEMP 'node-stage'; $target=Join-Path $env:LOCALAPPDATA 'Programs\nodejs'; (New-Object Net.WebClient).DownloadFile('https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip', $zip); if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }; Expand-Archive -Path $zip -DestinationPath $stage -Force; $exe=Get-ChildItem -Path $stage -Filter 'node.exe' -Recurse | Select-Object -First 1; New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null; if (Test-Path $target) { Remove-Item $target -Recurse -Force }; Move-Item -Path $exe.DirectoryName -Destination $target; $cur=[Environment]::GetEnvironmentVariable('Path','User'); if (-not $cur) { $cur='' }; if ($cur.IndexOf($target,[StringComparison]::OrdinalIgnoreCase) -lt 0) { [Environment]::SetEnvironmentVariable('Path', ($cur.TrimEnd(';') + ';' + $target).TrimStart(';'), 'User') }; Remove-Item $zip, $stage -Recurse -Force -EA SilentlyContinue"
set "PATH=%PATH%;%NODE_USER_DIR%;C:\Program Files\nodejs"
exit /b 0

:install_git
echo [SETUP] Git belum terdeteksi. Mengunduh ^& memasang MinGit Portable...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $zip=Join-Path $env:TEMP 'MinGit-2.47.1-64-bit.zip'; $target=Join-Path $env:LOCALAPPDATA 'Programs\mingit'; (New-Object Net.WebClient).DownloadFile('https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/MinGit-2.47.1-64-bit.zip', $zip); if (Test-Path $target) { Remove-Item $target -Recurse -Force }; New-Item -ItemType Directory -Force -Path $target | Out-Null; Expand-Archive -Path $zip -DestinationPath $target -Force; $cmdDir=Join-Path $target 'cmd'; $cur=[Environment]::GetEnvironmentVariable('Path','User'); if (-not $cur) { $cur='' }; if ($cur.IndexOf($cmdDir,[StringComparison]::OrdinalIgnoreCase) -lt 0) { [Environment]::SetEnvironmentVariable('Path', ($cur.TrimEnd(';') + ';' + $cmdDir).TrimStart(';'), 'User') }; Remove-Item $zip -Force -EA SilentlyContinue"
set "PATH=%PATH%;%GIT_USER_DIR%;C:\Program Files\Git\cmd"
exit /b 0
