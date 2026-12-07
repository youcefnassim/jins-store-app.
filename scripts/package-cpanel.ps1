# Script PowerShell de préparation du package de déploiement pour Octenium cPanel (Node.js / Passenger)
param(
    [switch]$Rebuild
)

$ErrorActionPreference = "Stop"

$appDir = Resolve-Path "$PSScriptRoot\.."
$zipPath = Join-Path $appDir "cpanel-deploy.zip"
$tempDir = Join-Path $appDir "deploy-staging"

Write-Host "=================================================" -ForegroundColor Cyan
Write-Host " Preparation du package Octenium cPanel (Node.js)" -ForegroundColor Cyan
Write-Host "=================================================" -ForegroundColor Cyan

# 1. Build frais si demande ou si .next est absent
if ($Rebuild -or -not (Test-Path "$appDir\.next\BUILD_ID")) {
    Write-Host "[1/5] Compilation production (npm run build)..." -ForegroundColor Yellow
    Push-Location $appDir
    npm run build
    if ($LASTEXITCODE -ne 0) {
        Pop-Location
        throw "Echec de npm run build"
    }
    Pop-Location
}

# 2. Nettoyer les anciens residus
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
if (Test-Path $tempDir) { Remove-Item $tempDir -Recurse -Force }
New-Item -ItemType Directory -Path $tempDir | Out-Null

Write-Host "[2/5] Copie des dossiers et fichiers runtime..." -ForegroundColor Green

# Dossiers indispensables au serveur Next.js + Assets + Traductions + Donnees locales
$folders = @(".next", "public", "messages", "data")
foreach ($folder in $folders) {
    $src = Join-Path $appDir $folder
    if (Test-Path $src) {
        Write-Host "  -> Copie de $folder..."
        Copy-Item -Path $src -Destination (Join-Path $tempDir $folder) -Recurse
    }
}

# Inclure src/i18n pour la resolution next-intl/config au demarrage Node.js
$i18nSrc = Join-Path $appDir "src\i18n"
if (Test-Path $i18nSrc) {
    Write-Host "  -> Copie de src\i18n..."
    New-Item -ItemType Directory -Path (Join-Path $tempDir "src") -Force | Out-Null
    Copy-Item -Path $i18nSrc -Destination (Join-Path $tempDir "src\i18n") -Recurse
}

# Fichiers racine necessaires sur Octenium cPanel
$files = @(
    "package.json",
    "package-lock.json",
    "server.js",
    "next.config.ts",
    "tsconfig.json",
    ".env.example",
    "OCTENIUM_DEPLOY_GUIDE.md"
)
foreach ($file in $files) {
    $src = Join-Path $appDir $file
    if (Test-Path $src) {
        Write-Host "  -> Copie de $file..."
        Copy-Item -Path $src -Destination (Join-Path $tempDir $file)
    }
}

# 3. Alleger .next en supprimant le cache et fichiers dev non necessaires en production
Write-Host "[3/5] Nettoyage du cache de compilation (.next/cache, types, dev)..." -ForegroundColor Yellow
foreach ($sub in @(".next\cache", ".next\types", ".next\dev")) {
    $p = Join-Path $tempDir $sub
    if (Test-Path $p) {
        Remove-Item $p -Recurse -Force
    }
}

Write-Host "[4/5] Compression en cpanel-deploy.zip..." -ForegroundColor Green
Compress-Archive -Path "$tempDir\*" -DestinationPath $zipPath -CompressionLevel Optimal

Write-Host "[5/5] Nettoyage du dossier temporaire..." -ForegroundColor Green
Remove-Item $tempDir -Recurse -Force

$zipItem = Get-Item $zipPath
$sizeMb = [math]::Round($zipItem.Length / 1MB, 2)

Write-Host "=================================================" -ForegroundColor Green
Write-Host " [SUCCES] Archive Octenium prete !" -ForegroundColor Green
Write-Host " Fichier : $zipPath" -ForegroundColor White
Write-Host " Taille  : $sizeMb Mo" -ForegroundColor White
Write-Host "=================================================" -ForegroundColor Green
