$ErrorActionPreference = "Stop"

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: .NET 9 SDK (dotnet) is not installed on this machine." -ForegroundColor Red
  Write-Host "Install from: https://dotnet.microsoft.com/download/dotnet/9.0" -ForegroundColor Yellow
  exit 1
}

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$sln = Join-Path $root "backend\Eshragh.Enterprise.sln"

Write-Host "Building solution: $sln" -ForegroundColor Cyan
dotnet build $sln --configuration Release
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Running xUnit tests..." -ForegroundColor Cyan
dotnet test $sln --configuration Release --no-build --verbosity normal
exit $LASTEXITCODE
