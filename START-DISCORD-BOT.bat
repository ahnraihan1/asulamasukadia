@echo off
title KeztoxItems - Discord Auto-Store Bot (USDT BEP20 ^& LTC)
cd /d "%~dp0discord-store-bot"
set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs;C:\Program Files\nodejs"

echo ==============================================================
echo   KEZTOXITEMS // DISCORD AUTO-STORE BOT (USDT BEP20 ^& LTC)
echo ==============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js belum terdeteksi! Jalankan SETUP-AND-RUN-VPS.bat dulu.
    pause
    exit /b 1
)

if not exist ".env" (
    echo [ERROR] File discord-store-bot\.env belum ada!
    echo Salin .env.example menjadi .env lalu isi DISCORD_BOT_TOKEN ^& alamat wallet kamu.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/3] Menginstal dependensi bot Discord...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Gagal menjalankan npm install.
        pause
        exit /b 1
    )
)

if not exist "dist\index.js" (
    echo [2/3] Membangun TypeScript bot...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] Gagal menjalankan npm run build.
        pause
        exit /b 1
    )
)

echo [3/3] Menyalakan Bot KeztoxItems (Tekan Ctrl+C untuk berhenti)...
call npm start
pause
