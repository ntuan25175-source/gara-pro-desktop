# =====================================================================
# GaraPro Desktop - Script Tu Dong Tai & Cai Dat / Cap Nhat Tu GitHub
# Chay nhanh 1 dong lenh trong PowerShell:
#   irm https://raw.githubusercontent.com/ntuan25175-source/gara-pro-desktop/main/install.ps1 | iex
# =====================================================================

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = "ntuan25175-source/gara-pro-desktop"
$ApiUrl = "https://api.github.com/repos/$Repo/releases/latest"

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   GARAPRO - TAI VA CAI DAT PHAN MEM QUAN LY GARA O TO    " -ForegroundColor Cyan
Write-Host "   Nguon: https://github.com/$Repo" -ForegroundColor DarkCyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

try {
    Write-Host "[1/4] Dang kiem tra phien ban moi nhat tren GitHub..." -ForegroundColor Yellow
    $release = Invoke-RestMethod -Uri $ApiUrl -Headers @{ "User-Agent" = "GaraPro-Installer" }
    $version = $release.tag_name
    $asset = $release.assets | Where-Object { $_.name -like "*.exe" } | Select-Object -First 1

    if (-not $asset) {
        throw "Khong tim thay file bo cai .exe trong ban phat hanh $version tren GitHub."
    }

    $downloadUrl = $asset.browser_download_url
    $fileName = $asset.name
    $sizeMB = [math]::Round($asset.size / 1MB, 1)
    $destPath = Join-Path $env:TEMP $fileName

    Write-Host "      -> Tim thay phien ban: $version ($fileName - $sizeMB MB)" -ForegroundColor Green

    Write-Host "[2/4] Dang tai bo cai dat ve may ($destPath)..." -ForegroundColor Yellow
    $wc = New-Object System.Net.WebClient
    $wc.Headers.Add("User-Agent", "GaraPro-Installer")
    $wc.DownloadFile($downloadUrl, $destPath)

    if (-not (Test-Path $destPath)) {
        throw "Tai file that bai."
    }
    Write-Host "      -> Tai thanh cong!" -ForegroundColor Green

    Write-Host "[3/4] Dang dong phien ban GaraPro cu (neu dang mo)..." -ForegroundColor Yellow
    Get-Process -Name "GaraPro*" -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 1

    Write-Host "[4/4] Dang tien hanh cai dat GaraPro $version (Tao bieu tuong ngoai Desktop)..." -ForegroundColor Yellow
    $proc = Start-Process -FilePath $destPath -PassThru -Wait
    if ($proc.ExitCode -eq 0) {
        Write-Host ""
        Write-Host "==========================================================" -ForegroundColor Green
        Write-Host "   HOAN TAT! GaraPro $version da duoc cai dat thanh cong! " -ForegroundColor Green
        Write-Host "   Bieu tuong 'GaraPro - Quan Ly Gara O To' da co tren Desktop." -ForegroundColor Green
        Write-Host "   (Toan bo du lieu Gara duoc giu nguyen an toan 100%)" -ForegroundColor Green
        Write-Host "==========================================================" -ForegroundColor Green
    } else {
        Write-Host "Trinh cai dat ket thuc voi ma: $($proc.ExitCode)" -ForegroundColor Yellow
    }
}
catch {
    Write-Host ""
    Write-Host "[LOI] Khong the tai hoac cai dat tu GitHub: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Ban co the tai thu cong tai: https://github.com/$Repo/releases/latest" -ForegroundColor Yellow
    exit 1
}
