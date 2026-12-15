@echo off
title GaraPro - Tu Dong Tai va Cai Dat / Cap Nhat Tu GitHub
color 0B
echo ====================================================================
echo    GARAPRO - TU DONG TAI VA CAI DAT PHAN MEM QUAN LY GARA O TO
echo    Nguon: https://github.com/ntuan25175-source/gara-pro-desktop
echo ====================================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; " ^
  "$repo='ntuan25175-source/gara-pro-desktop'; " ^
  "Write-Host '[1/4] Dang kiem tra ban moi nhat tren GitHub...' -ForegroundColor Yellow; " ^
  "$rel=Invoke-RestMethod -Uri \"https://api.github.com/repos/$repo/releases/latest\" -Headers @{'User-Agent'='GaraPro'}; " ^
  "$asset=$rel.assets | Where-Object { $_.name -like '*.exe' } | Select-Object -First 1; " ^
  "if (-not $asset) { throw 'Khong tim thay file .exe tren GitHub Releases!' }; " ^
  "$dest=Join-Path $env:TEMP $asset.name; " ^
  "$mb=[math]::Round($asset.size/1MB,1); " ^
  "Write-Host \"      -> Phien ban moi nhat: $($rel.tag_name) ($($asset.name) - $mb MB)\" -ForegroundColor Green; " ^
  "Write-Host '[2/4] Dang tai bo cai dat ve may (vui long cho)...' -ForegroundColor Yellow; " ^
  "$wc=New-Object System.Net.WebClient; $wc.Headers.Add('User-Agent','GaraPro'); $wc.DownloadFile($asset.browser_download_url,$dest); " ^
  "Write-Host '      -> Tai thanh cong!' -ForegroundColor Green; " ^
  "Write-Host '[3/4] Dang dong GaraPro cu (neu dang mo)...' -ForegroundColor Yellow; " ^
  "Get-Process -Name 'GaraPro*' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Seconds 1; " ^
  "Write-Host '[4/4] Dang cai dat va tao bieu tuong ngoai Desktop...' -ForegroundColor Yellow; " ^
  "Start-Process -FilePath $dest -Wait; " ^
  "Write-Host 'HOAN TAT CAI DAT GARAPRO!' -ForegroundColor Green"

echo.
pause
