@echo off
title GaraPro - Tai Ma Nguon (Git Clone) va Dong Goi .exe Tu GitHub
color 0A
echo ====================================================================
echo    GARAPRO - TAI MA NGUON TU GIT VA KHOI CHAY CHO MAY BAO TRI / DEV
echo    Repo: https://github.com/ntuan25175-source/gara-pro-desktop.git
echo ====================================================================
echo.

where git >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [LOI] May tinh chua cai Git. Vui long tai Git tai https://git-scm.com
    pause
    exit /b 1
)

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [LOI] May tinh chua cai Node.js. Vui long tai Node.js LTS tai https://nodejs.org
    pause
    exit /b 1
)

if exist "gara-pro-desktop\.git" (
    echo [1/3] Dang cap nhat ma nguon moi nhat tu GitHub ^(git pull^)...
    cd gara-pro-desktop
    git pull origin main
) else (
    echo [1/3] Dang tai ma nguon tu GitHub ^(git clone^)...
    git clone https://github.com/ntuan25175-source/gara-pro-desktop.git
    cd gara-pro-desktop
)

echo [2/3] Dang cai dat thu vien ^(npm install^)...
call npm install

echo [3/3] Dang bien dich va mo phan mem...
call npm start
pause
