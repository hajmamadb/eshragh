$ErrorActionPreference = "Stop"

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: .NET 9 SDK (dotnet) is not installed on this machine." -ForegroundColor Red
  Write-Host "Install from: https://dotnet.microsoft.com/download/dotnet/9.0" -ForegroundColor Yellow
  exit 1
}

$sdkVersion = dotnet --version
Write-Host "Using .NET SDK: $sdkVersion" -ForegroundColor Cyan

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$projects = @(
  @{ Name = "Identity";        Port = 5101; Path = "backend\src\Services\Eshragh.Identity.Service" },
  @{ Name = "ProfileActivity"; Port = 5102; Path = "backend\src\Services\Eshragh.ProfileActivity.Service" },
  @{ Name = "SmartDossier";    Port = 5103; Path = "backend\src\Services\Eshragh.SmartDossier.Service" },
  @{ Name = "Evaluation";      Port = 5104; Path = "backend\src\Services\Eshragh.Evaluation.Service" },
  @{ Name = "Gamification";    Port = 5105; Path = "backend\src\Services\Eshragh.Gamification.Service" },
  @{ Name = "Communications";  Port = 5106; Path = "backend\src\Services\Eshragh.Communications.Service" },
  @{ Name = "HubServices";     Port = 5107; Path = "backend\src\Services\Eshragh.HubServices.Service" },
  @{ Name = "AdminOps";        Port = 5108; Path = "backend\src\Services\Eshragh.AdminOps.Service" },
  @{ Name = "ApiGateway";      Port = 5000; Path = "backend\src\Gateway\Eshragh.ApiGateway" }
)

Write-Host "Launching 8 microservices + YARP API Gateway..." -ForegroundColor Green
foreach ($svc in $projects) {
  $fullPath = Join-Path $root $svc.Path
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$fullPath'; dotnet run --no-launch-profile" -WindowStyle Minimized
  Write-Host ("  -> {0,-16} http://localhost:{1}/health/live" -f $svc.Name, $svc.Port)
}

Write-Host ""
Write-Host "All services started in minimized windows." -ForegroundColor Cyan
Write-Host "Gateway Ready URL: http://localhost:5000/health/ready" -ForegroundColor Cyan
Write-Host "To connect Next.js frontend: set NEXT_PUBLIC_API_MODE=gateway in apps/web/.env.local" -ForegroundColor Yellow
