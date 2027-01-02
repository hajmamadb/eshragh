param(
  [string]$OutDir = "",
  [string]$Runtime = "linux-x64"
)

$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
if ([string]::IsNullOrWhiteSpace($OutDir)) {
  $OutDir = Join-Path $root "publish"
}

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: .NET 9 SDK (dotnet) is not installed on this machine." -ForegroundColor Red
  Write-Host "Install from: https://dotnet.microsoft.com/download/dotnet/9.0" -ForegroundColor Yellow
  exit 1
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$services = @(
  "Identity",
  "ProfileActivity",
  "SmartDossier",
  "Evaluation",
  "Gamification",
  "Communications",
  "HubServices",
  "AdminOps"
)

foreach ($svc in $services) {
  $proj = Join-Path $root "backend\src\Services\Eshragh.$svc.Service\Eshragh.$svc.Service.csproj"
  $dest = Join-Path $OutDir "services\$svc"
  Write-Host "Publishing Eshragh.$svc.Service -> $dest" -ForegroundColor Cyan
  dotnet publish $proj -c Release -r $Runtime --self-contained false -o $dest
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$gwProj = Join-Path $root "backend\src\Gateway\Eshragh.ApiGateway\Eshragh.ApiGateway.csproj"
$gwDest = Join-Path $OutDir "gateway"
Write-Host "Publishing Eshragh.ApiGateway -> $gwDest" -ForegroundColor Cyan
dotnet publish $gwProj -c Release -r $Runtime --self-contained false -o $gwDest
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Building Next.js 15 frontend..." -ForegroundColor Cyan
Push-Location (Join-Path $root "apps\web")
try {
  pnpm build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

Write-Host "Bare-metal native publish complete: $OutDir" -ForegroundColor Green
