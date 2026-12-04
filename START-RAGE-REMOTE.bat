@echo off
setlocal EnableDelayedExpansion
title RAGE - Remote Access (Cloudflare Tunnel HTTPS)
cd /d "%~dp0"

set "NODE_USER_DIR=%LOCALAPPDATA%\Programs\nodejs"
set "CF_USER_DIR=%LOCALAPPDATA%\Programs\cloudflared"
set "PATH=%PATH%;%NODE_USER_DIR%;C:\Program Files\nodejs;%CF_USER_DIR%"
if not defined UV_THREADPOOL_SIZE set "UV_THREADPOOL_SIZE=16"

echo ======================================================================
echo   RAGE // REMOTE ACCESS PC ^& HP (HTTPS VIA CLOUDFLARE TUNNEL)
echo ======================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js belum terdeteksi! Jalankan SETUP-AND-RUN-VPS.bat dulu.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/4] Menginstal dependensi npm...
    call npm install
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] Gagal menjalankan npm install.
        pause
        exit /b 1
    )
)

if not exist "dist\server\index.js" (
    echo [1/4] Membangun bundle client ^& server...
    call npm run build
    if !ERRORLEVEL! NEQ 0 (
        echo [ERROR] Gagal build RAGE.
        pause
        exit /b 1
    )
)

:: 2. Deteksi atau Auto-Download cloudflared (tanpa butuh winget / UAC)
set "CF_BIN="
where cloudflared >nul 2>nul
if not errorlevel 1 (
    for /f "delims=" %%I in ('where cloudflared') do if not defined CF_BIN set "CF_BIN=%%I"
)
if not defined CF_BIN if exist "%CF_USER_DIR%\cloudflared.exe" set "CF_BIN=%CF_USER_DIR%\cloudflared.exe"
if not defined CF_BIN if exist "C:\Windows\System32\cloudflared.exe" set "CF_BIN=C:\Windows\System32\cloudflared.exe"
if not defined CF_BIN if exist "C:\Program Files\cloudflared\cloudflared.exe" set "CF_BIN=C:\Program Files\cloudflared\cloudflared.exe"
if not defined CF_BIN if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CF_BIN=C:\Program Files (x86)\cloudflared\cloudflared.exe"

if not defined CF_BIN call :install_cloudflared

if not exist "%CF_BIN%" (
    echo [ERROR] cloudflared gagal diunduh otomatis. Cek koneksi internet VPS.
    pause
    exit /b 1
)

:: 3. Pastikan server RAGE terbaru berjalan sehat di port 4000 (restart proses lama agar tidak stale)
echo [2/4] Memastikan server RAGE terbaru aktif di http://127.0.0.1:4000 ...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
timeout /t 1 /nobreak >nul
start "RAGE Core Server" /min cmd /k node dist\server\index.js

echo [3/4] Menunggu RAGE Core Server siap...
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 20;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:4000/api/v1/system/health' -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo [ERROR] Server RAGE tidak merespons di port 4000. Cek jendela "RAGE Core Server".
    pause
    exit /b 1
)
echo [OK] Server RAGE aktif dan sehat di port 4000!
echo.

:: 4. Buka Cloudflare Tunnel dengan HTTP/2 (lebih stabil di VPS dibanding QUIC UDP, anti-HTTP 530)
echo [4/4] Membuka HTTPS Tunnel Cloudflare (HTTP/2 Stabil) ke http://127.0.0.1:4000 ...
echo       Salin link https://xxxx.trycloudflare.com di bawah lalu buka di PC / HP!
echo       CATATAN: Biarkan jendela ini ^& "RAGE Core Server" tetap terbuka (jangan ditutup).
echo       Jika muncul HTTP 530 di browser, berarti link lama sudah kadaluarsa — pakai link baru dari jendela ini.
echo.
"%CF_BIN%" tunnel --url http://127.0.0.1:4000 --protocol http2 --no-autoupdate
if !ERRORLEVEL! EQU 0 (
    pause
    exit /b 0
)

echo.
echo [WARN] Cloudflare Quick Tunnel gagal / terkena rate-limit 429!
echo        Beralih otomatis ke Fallback #1: HTTPS Tunnel via localhost.run ...
echo.
where ssh >nul 2>nul
if errorlevel 1 (
    echo [ERROR] OpenSSH Client ^(ssh^) tidak ditemukan di Windows ini untuk fallback tunnel.
    echo         Tunggu 10-30 menit lalu jalankan ulang, atau gunakan Named Tunnel Cloudflare.
    pause
    exit /b 1
)

echo       Salin link https://xxxx.lhr.life di bawah lalu buka di PC / HP!
echo.
ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -R 80:127.0.0.1:4000 nokey@localhost.run
if !ERRORLEVEL! EQU 0 (
    pause
    exit /b 0
)

echo.
echo [WARN] Tunnel localhost.run terputus / gagal. Beralih ke Fallback #2: pinggy.io ...
echo       Salin link https://xxxx.a.free.pinggy.link di bawah lalu buka di PC / HP!
echo.
ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -p 443 -R0:127.0.0.1:4000 a.pinggy.io
pause
exit /b 0

:install_cloudflared
echo [SETUP] cloudflared belum ada. Mengunduh cloudflared-windows-amd64.exe (tanpa winget)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $dir=Join-Path $env:LOCALAPPDATA 'Programs\cloudflared'; New-Item -ItemType Directory -Force -Path $dir | Out-Null; $exe=Join-Path $dir 'cloudflared.exe'; (New-Object Net.WebClient).DownloadFile('https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe', $exe)"
set "CF_BIN=%CF_USER_DIR%\cloudflared.exe"
exit /b 0
